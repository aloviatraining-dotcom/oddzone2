-- Enforce a server-persisted 30-minute deadline on all matched 1v1 duels,
-- auto-settle expired unplayed non-pool duels (forfeit or mutual refund),
-- credit payouts directly into cash_balance + wallet_balance (safe under pg_cron
-- where auth.uid() is null), and expose reconcile_duel_status() for clients.
begin;

alter table public.stake_challenges
  add column if not exists paired_at timestamptz,
  add column if not exists expires_at timestamptz,
  add column if not exists turn_expires_at timestamptz;

create index if not exists stake_challenges_active_expires_idx
  on public.stake_challenges (expires_at)
  where opponent_id is not null
    and settled_at is null
    and refund_amount is null
    and status not in ('cancelled', 'matched', 'completed', 'settled', 'expired', 'tied');

-- Backfill deadlines for any already-paired, unsettled non-pool duels.
update public.stake_challenges
   set paired_at = coalesce(paired_at, score_submitted_at, created_at),
       expires_at = coalesce(expires_at, coalesce(score_submitted_at, created_at) + interval '30 minutes'),
       turn_expires_at = coalesce(turn_expires_at, coalesce(expires_at, coalesce(score_submitted_at, created_at) + interval '30 minutes'))
 where game_id <> '8ball'
   and opponent_id is not null
   and settled_at is null
   and refund_amount is null
   and status not in ('cancelled', 'matched', 'completed', 'settled', 'expired', 'tied')
   and expires_at is null;

-- Stamp a server-authoritative 30-minute deadline the moment a non-pool duel is paired.
-- Uses a trigger so custom stakes, open_duel_once, accept_duel_challenge, and
-- claim_duel_opponent stay untouched.
create or replace function public.set_duel_30m_deadline()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  deadline timestamptz;
begin
  if new.game_id = '8ball' then
    return new;
  end if;

  if new.settled_at is not null
     or new.refund_amount is not null
     or lower(coalesce(new.status, '')) in ('cancelled', 'matched', 'completed', 'settled', 'expired', 'tied') then
    return new;
  end if;

  if tg_op = 'INSERT' and new.opponent_id is not null then
    deadline := now() + interval '30 minutes';
    new.paired_at := coalesce(new.paired_at, now());
    new.expires_at := coalesce(new.expires_at, deadline);
    new.turn_expires_at := coalesce(new.turn_expires_at, new.expires_at);
  elsif tg_op = 'UPDATE' then
    if old.opponent_id is null and new.opponent_id is not null then
      deadline := now() + interval '30 minutes';
      new.paired_at := coalesce(new.paired_at, now());
      new.expires_at := coalesce(new.expires_at, deadline);
      new.turn_expires_at := coalesce(new.turn_expires_at, new.expires_at);
    elsif old.score_submitted_at is null and new.score_submitted_at is not null
          and new.opponent_id is not null and new.expires_at is null then
      deadline := now() + interval '30 minutes';
      new.paired_at := coalesce(new.paired_at, now());
      new.expires_at := deadline;
      new.turn_expires_at := deadline;
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.set_duel_30m_deadline() from public, anon, authenticated;

drop trigger if exists stake_challenges_set_30m_deadline on public.stake_challenges;
create trigger stake_challenges_set_30m_deadline
  before insert or update of opponent_id, score_submitted_at on public.stake_challenges
  for each row
  execute function public.set_duel_30m_deadline();

-- Align the opponent-played notification wording with the 30-minute deadline.
create or replace function public.notify_duel_lifecycle()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  waiting_challenge_id uuid;
begin
  if old.opponent_id is null and new.opponent_id is not null then
    insert into public.player_notifications
      (user_id, challenge_id, source_challenge_id, kind, title, body)
    values
      (new.user_id, new.id, new.id, 'duel_accepted', 'Your challenge was accepted',
       'Your opponent accepted your challenge. Play within 30 minutes to record your score.')
    on conflict (user_id, source_challenge_id, kind) do nothing;
  end if;

  if old.score_submitted_at is null
     and new.score_submitted_at is not null
     and new.opponent_id is not null
     and new.settled_at is null then
    select waiting.id
      into waiting_challenge_id
      from public.stake_challenges waiting
     where waiting.user_id = new.opponent_id
       and waiting.opponent_id = new.user_id
       and waiting.game_id = new.game_id
       and waiting.stake = new.stake
       and waiting.score_submitted_at is null
       and waiting.settled_at is null
       and waiting.refund_amount is null
     order by waiting.created_at, waiting.id
     limit 1;

    if waiting_challenge_id is not null then
      insert into public.player_notifications
        (user_id, challenge_id, source_challenge_id, kind, title, body)
      values
        (new.opponent_id, waiting_challenge_id, new.id, 'opponent_played', 'Your opponent has played',
         'Your opponent submitted a score. Play within 30 minutes or you will forfeit the challenge.')
      on conflict (user_id, source_challenge_id, kind) do nothing;
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.notify_duel_lifecycle() from public, anon, authenticated;

-- Fix Pool 30-minute turn forfeit payout so it works reliably under pg_cron and
-- participant reconciliation (where auth.uid() is not necessarily the winner).
create or replace function public.forfeit_pool_turn_duel(
  p_challenge_id text,
  p_reason text default 'Turn timer expired'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  room public.pool_matches%rowtype;
  started timestamptz;
  waiting_seat smallint;
  waiting_player uuid;
  waiting_challenge uuid;
  opponent_player uuid;
  opponent_challenge uuid;
  waiting_row public.stake_challenges%rowtype;
  opponent_row public.stake_challenges%rowtype;
  next_state jsonb;
  settled_time timestamptz;
  payout_amount bigint;
  profile_count integer;
begin
  if p_challenge_id is null then raise exception 'A pool challenge id is required.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('pool-turn:' || p_challenge_id, 0));

  select * into room from public.pool_matches
   where challenge_id = p_challenge_id limit 1 for update;
  if not found then return jsonb_build_object('forfeited', false, 'reason', 'not_found'); end if;

  if room.status not in ('active', 'ACTIVE') or room.player_b_id is null then
    return jsonb_build_object('forfeited', false, 'reason', 'not_active');
  end if;

  started := public.pool_turn_started_at(room);
  if started > now() - interval '30 minutes' then
    return jsonb_build_object('forfeited', false, 'reason', 'not_expired');
  end if;

  waiting_seat := case when room.current_turn in (0, 1) then room.current_turn::smallint else 0 end;
  waiting_player := case when waiting_seat = 0 then room.player_a_id else room.player_b_id end;
  waiting_challenge := case when waiting_seat = 0 then room.player_a_challenge_id else room.player_b_challenge_id end;
  opponent_player := case when waiting_seat = 0 then room.player_b_id else room.player_a_id end;
  opponent_challenge := case when waiting_seat = 0 then room.player_b_challenge_id else room.player_a_challenge_id end;

  if waiting_player is null or opponent_player is null
     or waiting_challenge is null or opponent_challenge is null then
    return jsonb_build_object('forfeited', false, 'reason', 'incomplete');
  end if;

  select * into waiting_row from public.stake_challenges where id = waiting_challenge for update;
  select * into opponent_row from public.stake_challenges where id = opponent_challenge for update;

  settled_time := now();
  next_state := coalesce(room.state, '{}'::jsonb) || jsonb_build_object(
    'currentTurn', waiting_seat,
    'turnNumber', room.turn_number,
    'finalReason', coalesce(p_reason, 'Turn timer expired'),
    'over', jsonb_build_array(1 - waiting_seat, coalesce(p_reason, 'Turn timer expired')),
    'forfeitSeat', waiting_seat
  );

  update public.pool_matches
     set state = next_state,
         status = 'completed',
         winner_id = opponent_player,
         score = 0,
         turn_history = coalesce(room.turn_history, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
           'turn_number', room.turn_number,
           'seat', waiting_seat,
           'reason', coalesce(p_reason, 'Turn timer expired'),
           'at', settled_time
         ))
   where challenge_id = p_challenge_id;

  if waiting_row.id is not null and opponent_row.id is not null
     and waiting_row.settled_at is null and opponent_row.settled_at is null then
    select count(*) into profile_count
      from public.profiles
     where id in (waiting_player, opponent_player);

    if profile_count = 2 then
      perform p.id
        from public.profiles p
       where p.id in (waiting_player, opponent_player)
       order by p.id
         for update;

      payout_amount := case
        when coalesce(opponent_row.payout, 0) > 0 then opponent_row.payout
        else floor(coalesce(opponent_row.stake, 0) * 2 * 0.90)::bigint
      end;

      update public.stake_challenges
         set status = 'matched',
             settled_at = settled_time,
             winner_id = opponent_player,
             score = case when id = waiting_challenge then 0 else 1 end,
             score_submitted_at = coalesce(score_submitted_at, settled_time),
             is_solo = false
       where id in (waiting_challenge, opponent_challenge);

      update public.profiles
         set wallet_balance = wallet_balance + payout_amount,
             cash_balance = cash_balance + payout_amount
       where id = opponent_player;

      insert into public.bets
        (user_id, game_id, game, game_title, score, stake, payout, status,
         creator_score, opponent_score, opponent_id, winner_id)
      values (
        room.player_a_id,
        '8ball', '8ball', '8-Ball Pool',
        1, opponent_row.stake, payout_amount, 'matched',
        case when waiting_seat = 0 then 0 else 1 end,
        case when waiting_seat = 0 then 1 else 0 end,
        room.player_b_id,
        opponent_player
      )
      on conflict do nothing;

      insert into public.transactions (user_id, title, type, amount, detail)
      values
        (opponent_player, '8-Ball Win (Time Forfeit)', 'payout', payout_amount,
         'Your opponent did not take their turn within 30 minutes.'),
        (waiting_player, '8-Ball Loss (Time Forfeit)', 'stake', waiting_row.stake,
         'You did not take your turn within 30 minutes.');
    end if;
  end if;

  insert into public.player_notifications
    (user_id, challenge_id, source_challenge_id, kind, title, body)
  values
    (waiting_player, waiting_challenge, waiting_challenge, 'pool_turn_timeout_loss',
     '8-Ball match lost on time',
     'You did not take your turn within 30 minutes. The match was awarded to your opponent.'),
    (opponent_player, opponent_challenge, waiting_challenge, 'pool_turn_timeout_win',
     '8-Ball match won on time',
     'Your opponent did not take their turn within 30 minutes. The match was awarded to you.')
  on conflict (user_id, source_challenge_id, kind) do update
    set title = excluded.title,
        body = excluded.body,
        created_at = now(),
        read_at = null;

  return jsonb_build_object(
    'forfeited', true,
    'waiting_seat', waiting_seat,
    'winner_seat', 1 - waiting_seat,
    'winner_id', opponent_player
  );
end;
$$;

revoke all on function public.forfeit_pool_turn_duel(text, text) from public, anon, authenticated;

-- Expire unplayed non-pool duels after 30 minutes:
--   1) One side submitted, opponent unplayed -> opponent score = 0, submitter wins payout to cash_balance.
--   2) Neither side submitted (mutual no-show) -> refund both stakes to cash_balance.
create or replace function public.expire_unplayed_duels_for_user(p_user_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  candidate record;
  submitted public.stake_challenges%rowtype;
  inactive public.stake_challenges%rowtype;
  row_a public.stake_challenges%rowtype;
  row_b public.stake_challenges%rowtype;
  profile_count integer;
  creator_is_submitted boolean;
  payout_amount bigint;
  expired_count integer := 0;
  settled_time timestamptz;
begin
  -- Case 1: One player submitted a score; opponent never submitted within 30 minutes.
  for candidate in
    select played.id as played_id, waiting.id as waiting_id
      from public.stake_challenges played
      join public.stake_challenges waiting
        on waiting.user_id = played.opponent_id
       and waiting.opponent_id = played.user_id
       and waiting.game_id = played.game_id
       and waiting.stake = played.stake
     where played.game_id <> '8ball'
       and played.opponent_id is not null
       and played.score_submitted_at is not null
       and waiting.score_submitted_at is null
       and played.settled_at is null
       and waiting.settled_at is null
       and played.refund_amount is null
       and waiting.refund_amount is null
       and lower(coalesce(played.status, '')) not in ('cancelled', 'matched', 'completed', 'settled', 'expired', 'tied')
       and lower(coalesce(waiting.status, '')) not in ('cancelled', 'matched', 'completed', 'settled', 'expired', 'tied')
       and coalesce(waiting.expires_at, played.expires_at, played.score_submitted_at + interval '30 minutes') <= now()
       and (p_user_id is null or played.user_id = p_user_id or waiting.user_id = p_user_id)
     order by coalesce(waiting.expires_at, played.expires_at, played.score_submitted_at + interval '30 minutes'), played.id
     limit 200
  loop
    select * into submitted from public.stake_challenges where id = candidate.played_id;
    if not found then continue; end if;

    perform pg_advisory_xact_lock(
      hashtextextended('duel-match:' || submitted.game_id || ':' || submitted.stake::text, 0)
    );

    select * into submitted
      from public.stake_challenges
     where id = candidate.played_id
       and score_submitted_at is not null
       and settled_at is null
       and refund_amount is null
     for update skip locked;
    if not found then continue; end if;

    select * into inactive
      from public.stake_challenges
     where id = candidate.waiting_id
       and score_submitted_at is null
       and settled_at is null
       and refund_amount is null
       and lower(coalesce(status, '')) not in ('cancelled', 'matched', 'completed', 'settled', 'expired', 'tied')
     for update skip locked;
    if not found then continue; end if;

    if coalesce(inactive.expires_at, submitted.expires_at, submitted.score_submitted_at + interval '30 minutes') > now() then
      continue;
    end if;

    select count(*) into profile_count
      from public.profiles
     where id in (submitted.user_id, inactive.user_id);
    if profile_count <> 2 then continue; end if;

    perform profile.id
      from public.profiles profile
     where profile.id in (submitted.user_id, inactive.user_id)
     order by profile.id
     for update;

    settled_time := now();
    creator_is_submitted := (submitted.created_at, submitted.id) < (inactive.created_at, inactive.id);
    payout_amount := case
      when coalesce(submitted.payout, 0) > 0 then submitted.payout
      else floor(coalesce(submitted.stake, 0) * 2 * 0.90)::bigint
    end;

    update public.stake_challenges
       set status = 'matched',
           settled_at = settled_time,
           winner_id = submitted.user_id,
           score = case when id = submitted.id then greatest(coalesce(submitted.score, 0), 0) else 0 end,
           score_submitted_at = coalesce(score_submitted_at, settled_time),
           is_solo = false
     where id in (submitted.id, inactive.id);

    update public.profiles
       set wallet_balance = wallet_balance + payout_amount,
           cash_balance = cash_balance + payout_amount
     where id = submitted.user_id;

    insert into public.bets
      (user_id, game_id, game, game_title, score, stake, payout, status,
       creator_score, opponent_score, opponent_id, winner_id)
    values (
      case when creator_is_submitted then submitted.user_id else inactive.user_id end,
      submitted.game_id, submitted.game_id, submitted.game_id,
      greatest(coalesce(submitted.score, 0), 0), submitted.stake, payout_amount, 'matched',
      case when creator_is_submitted then greatest(coalesce(submitted.score, 0), 0) else 0 end,
      case when creator_is_submitted then 0 else greatest(coalesce(submitted.score, 0), 0) end,
      case when creator_is_submitted then inactive.user_id else submitted.user_id end,
      submitted.user_id
    )
    on conflict do nothing;

    insert into public.transactions (user_id, title, type, amount, detail)
    values
      (submitted.user_id, '1v1 Win (Timeout Forfeit)', 'payout', payout_amount,
       'Your opponent did not submit a score within 30 minutes. Their score was recorded as 0.'),
      (inactive.user_id, '1v1 Loss (Timeout Forfeit)', 'stake', inactive.stake,
       'You did not submit a score within 30 minutes. Your score was recorded as 0.');

    update public.feed_posts
       set is_public = false,
           challenge_status = case
             when user_id = submitted.user_id then 'won_by_forfeit'
             else 'lost_by_forfeit'
           end
     where (challenge_id in (submitted.id::text, inactive.id::text)
            or id in ('duel-' || submitted.id::text, 'duel-' || inactive.id::text))
       and type = 'duel';

    insert into public.player_notifications
      (user_id, challenge_id, source_challenge_id, kind, title, body)
    values
      (inactive.user_id, inactive.id, inactive.id, 'duel_timeout_loss', 'Challenge lost on time',
       'You did not submit a score within 30 minutes. Your score was recorded as 0.'),
      (submitted.user_id, submitted.id, inactive.id, 'duel_timeout_win', 'Challenge won by forfeit',
       'Your opponent did not submit a score within 30 minutes. Their score was recorded as 0 and your payout has been credited.')
    on conflict (user_id, source_challenge_id, kind) do nothing;

    expired_count := expired_count + 1;
  end loop;

  -- Case 2: Mutual no-show (neither side submitted within 30 minutes of pairing) -> refund both.
  for candidate in
    select a.id as id_a, b.id as id_b
      from public.stake_challenges a
      join public.stake_challenges b
        on b.user_id = a.opponent_id
       and b.opponent_id = a.user_id
       and b.game_id = a.game_id
       and b.stake = a.stake
       and (a.created_at, a.id) < (b.created_at, b.id)
     where a.game_id <> '8ball'
       and a.opponent_id is not null
       and a.score_submitted_at is null
       and b.score_submitted_at is null
       and a.settled_at is null
       and b.settled_at is null
       and a.refund_amount is null
       and b.refund_amount is null
       and lower(coalesce(a.status, '')) not in ('cancelled', 'matched', 'completed', 'settled', 'expired', 'tied')
       and lower(coalesce(b.status, '')) not in ('cancelled', 'matched', 'completed', 'settled', 'expired', 'tied')
       and least(coalesce(a.expires_at, a.created_at + interval '30 minutes'),
                 coalesce(b.expires_at, b.created_at + interval '30 minutes')) <= now()
       and (p_user_id is null or a.user_id = p_user_id or b.user_id = p_user_id)
     order by coalesce(a.expires_at, a.created_at + interval '30 minutes'), a.id
     limit 200
  loop
    select * into row_a from public.stake_challenges where id = candidate.id_a;
    if not found then continue; end if;

    perform pg_advisory_xact_lock(
      hashtextextended('duel-match:' || row_a.game_id || ':' || row_a.stake::text, 0)
    );

    select * into row_a
      from public.stake_challenges
     where id = candidate.id_a
       and score_submitted_at is null
       and settled_at is null
       and refund_amount is null
     for update skip locked;
    if not found then continue; end if;

    select * into row_b
      from public.stake_challenges
     where id = candidate.id_b
       and score_submitted_at is null
       and settled_at is null
       and refund_amount is null
     for update skip locked;
    if not found then continue; end if;

    select count(*) into profile_count
      from public.profiles
     where id in (row_a.user_id, row_b.user_id);
    if profile_count <> 2 then continue; end if;

    perform profile.id
      from public.profiles profile
     where profile.id in (row_a.user_id, row_b.user_id)
     order by profile.id
     for update;

    settled_time := now();

    update public.stake_challenges
       set status = 'matched',
           settled_at = settled_time,
           winner_id = null,
           score = 0,
           refund_amount = stake,
           score_submitted_at = settled_time,
           is_solo = false
     where id in (row_a.id, row_b.id);

    update public.profiles
       set wallet_balance = wallet_balance + row_a.stake,
           cash_balance = cash_balance + row_a.stake
     where id = row_a.user_id;

    update public.profiles
       set wallet_balance = wallet_balance + row_b.stake,
           cash_balance = cash_balance + row_b.stake
     where id = row_b.user_id;

    insert into public.bets
      (user_id, game_id, game, game_title, score, stake, payout, status,
       creator_score, opponent_score, opponent_id, winner_id)
    values
      (row_a.user_id, row_a.game_id, row_a.game_id, row_a.game_id,
       0, row_a.stake, 0, 'matched', 0, 0, row_b.user_id, null)
    on conflict do nothing;

    insert into public.transactions (user_id, title, type, amount, detail)
    values
      (row_a.user_id, '1v1 Expired - Stake Refunded', 'refund', row_a.stake,
       'Neither player submitted a score within 30 minutes.'),
      (row_b.user_id, '1v1 Expired - Stake Refunded', 'refund', row_b.stake,
       'Neither player submitted a score within 30 minutes.');

    insert into public.player_notifications
      (user_id, challenge_id, source_challenge_id, kind, title, body)
    values
      (row_a.user_id, row_a.id, row_a.id, 'duel_timeout_refund', 'Match expired — refunded',
       'Neither player played within 30 minutes. Your stake has been refunded.'),
      (row_b.user_id, row_b.id, row_b.id, 'duel_timeout_refund', 'Match expired — refunded',
       'Neither player played within 30 minutes. Your stake has been refunded.')
    on conflict (user_id, source_challenge_id, kind) do nothing;

    expired_count := expired_count + 1;
  end loop;

  return expired_count;
end;
$$;

revoke all on function public.expire_unplayed_duels_for_user(uuid) from public, anon, authenticated;

create or replace function public.expire_unplayed_duels()
returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  return public.expire_unplayed_duels_for_user(null);
end;
$$;

revoke all on function public.expire_unplayed_duels() from public, anon, authenticated;

-- Authenticated reconciliation entry point called on lobby load and before
-- opening a challenge card so expired duels settle immediately instead of
-- leaving stale "result pending" or "Match unavailable" states.
create or replace function public.reconcile_duel_status(p_challenge_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  expired_non_pool integer := 0;
  expired_pool integer := 0;
  ch public.stake_challenges%rowtype;
  opp public.stake_challenges%rowtype;
  room public.pool_matches%rowtype;
  pool_cid text;
begin
  if me is null then
    raise exception 'Sign in to reconcile duel status.';
  end if;

  expired_non_pool := public.expire_unplayed_duels_for_user(me);

  -- Also reconcile any expired 8-Ball Pool turn involving this player.
  for pool_cid in
    select pm.challenge_id
      from public.pool_matches pm
     where (pm.player_a_id = me or pm.player_b_id = me)
       and pm.status in ('active', 'ACTIVE')
       and pm.player_b_id is not null
       and coalesce(pm.turn_started_at, pm.created_at) <= now() - interval '30 minutes'
     limit 20
  loop
    begin
      if (public.forfeit_pool_turn_duel(pool_cid, 'Turn timer expired') ->> 'forfeited')::boolean then
        expired_pool := expired_pool + 1;
      end if;
    exception when others then
      raise warning 'reconcile_duel_status pool % failed: %', pool_cid, sqlerrm;
    end;
  end loop;

  if p_challenge_id is null or btrim(p_challenge_id) = '' then
    return jsonb_build_object(
      'reconciled', true,
      'expired_non_pool', expired_non_pool,
      'expired_pool', expired_pool
    );
  end if;

  select * into ch
    from public.stake_challenges
   where id::text = p_challenge_id
     and user_id = me
   limit 1;

  if not found then
    return jsonb_build_object(
      'reconciled', true,
      'found', false,
      'expired_non_pool', expired_non_pool,
      'expired_pool', expired_pool
    );
  end if;

  if ch.opponent_id is not null and ch.settled_at is not null then
    select * into opp
      from public.stake_challenges
     where user_id = ch.opponent_id
       and opponent_id = me
       and game_id = ch.game_id
       and stake = ch.stake
       and settled_at = ch.settled_at
     order by created_at desc, id desc
     limit 1;
  end if;

  if ch.game_id = '8ball' then
    select * into room
      from public.pool_matches
     where player_a_challenge_id = ch.id or player_b_challenge_id = ch.id
     order by created_at desc
     limit 1;
  end if;

  return jsonb_build_object(
    'reconciled', true,
    'found', true,
    'challenge', to_jsonb(ch) || jsonb_build_object('opponent_score', opp.score),
    'pool_status', room.status,
    'pool_winner_id', room.winner_id,
    'expired_non_pool', expired_non_pool,
    'expired_pool', expired_pool
  );
end;
$$;

revoke all on function public.reconcile_duel_status(text) from public, anon;
grant execute on function public.reconcile_duel_status(text) to authenticated;

notify pgrst, 'reload schema';

commit;
