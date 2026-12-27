begin;

alter table public.stake_challenges
  add column if not exists score_submitted_at timestamptz;

do $$
begin
  if to_regprocedure('public.settle_duel_pool_legacy(text,bigint)') is null then
    if to_regprocedure('public.settle_duel(text,bigint)') is null then
      raise exception 'The existing settle_duel(text,bigint) RPC is required.';
    end if;
    alter function public.settle_duel(text, bigint) rename to settle_duel_pool_legacy;
  end if;
end;
$$;

revoke all on function public.settle_duel_pool_legacy(text, bigint)
  from public, anon, authenticated;

create or replace function public.settle_duel(
  p_challenge_id text,
  p_score bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  mine public.stake_challenges%rowtype;
  opp public.stake_challenges%rowtype;
  opp_id uuid;
  opp_name text;
  opp_avatar text;
  winner uuid;
  my_score bigint;
  is_tie boolean := false;
  prior_opp_score bigint;
  profile_count integer;
begin
  if me is null then
    raise exception 'You must be signed in to settle a duel.';
  end if;

  select * into mine
    from public.stake_challenges
   where id::text = p_challenge_id and user_id = me;
  if not found then
    raise exception 'Challenge % not found for this player.', p_challenge_id;
  end if;

  -- Keep Pool's turn-based and legacy settlement behavior unchanged.
  if mine.game_id = '8ball' then
    return public.settle_duel_pool_legacy(p_challenge_id, p_score);
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('duel-match:' || mine.game_id || ':' || mine.stake::text, 0)
  );

  select * into mine
    from public.stake_challenges
   where id::text = p_challenge_id and user_id = me
     for update;
  if not found then
    raise exception 'Challenge % not found for this player.', p_challenge_id;
  end if;

  if mine.settled_at is not null then
    select score into prior_opp_score
      from public.stake_challenges
     where user_id = mine.opponent_id
       and opponent_id = me
       and game_id = mine.game_id
       and stake = mine.stake
       and settled_at = mine.settled_at
     order by created_at, id
     limit 1;
    return jsonb_build_object(
      'matched', true,
      'already_settled', true,
      'is_tie', mine.winner_id is null,
      'won', case when mine.winner_id is null then null else mine.winner_id = me end,
      'your_score', mine.score,
      'opponent_score', prior_opp_score,
      'opponent_id', mine.opponent_id,
      'opponent_name', mine.opponent_name,
      'opponent_avatar', mine.opponent_avatar,
      'payout', case when mine.winner_id = me then mine.payout else 0 end,
      'refunded', case when mine.winner_id is null then mine.stake else 0 end
    );
  end if;
  if mine.status = 'cancelled' or mine.refund_amount is not null then
    raise exception 'This duel was cancelled.';
  end if;

  if mine.score_submitted_at is not null then
    my_score := greatest(coalesce(mine.score, 0), 0);
  else
    if p_score is null or p_score < 0 then
      raise exception 'A non-negative final score is required.';
    end if;
    my_score := greatest(coalesce(mine.score, 0), p_score);
  end if;

  if mine.opponent_id is not null then
    select * into opp
      from public.stake_challenges c
     where c.user_id = mine.opponent_id
       and c.opponent_id = me
       and c.game_id = mine.game_id
       and c.stake = mine.stake
       and c.status = 'queued'
       and c.settled_at is null
       and c.refund_amount is null
       and c.score_submitted_at is not null
     order by c.created_at, c.id
     limit 1
       for update skip locked;
  else
    select * into opp
      from public.stake_challenges c
     where c.game_id = mine.game_id
       and c.stake = mine.stake
       and c.status in ('queued', 'solo')
       and c.user_id <> me
       and c.opponent_id is null
       and c.settled_at is null
       and c.refund_amount is null
       and c.score_submitted_at is not null
     order by c.created_at, c.id
     limit 1
       for update skip locked;
  end if;

  if opp.id is null then
    update public.stake_challenges
       set score = my_score,
           score_submitted_at = coalesce(score_submitted_at, now()),
           status = 'queued',
           is_solo = false
     where id = mine.id
    returning * into mine;

    return jsonb_build_object(
      'matched', false,
      'status', 'queued',
      'stake', mine.stake,
      'opponent_id', mine.opponent_id,
      'your_score', mine.score
    );
  end if;

  opp_id := opp.user_id;
  select coalesce(username, 'Player'), avatar_url
    into opp_name, opp_avatar
    from public.public_profiles
   where user_id = opp_id;
  opp_name := coalesce(opp_name, mine.opponent_name, 'Opponent');
  opp_avatar := coalesce(opp_avatar, mine.opponent_avatar);

  if my_score > opp.score then
    winner := me;
  elsif my_score < opp.score then
    winner := opp_id;
  else
    is_tie := true;
  end if;

  select count(*) into profile_count
    from public.profiles
   where id in (me, opp_id);
  if profile_count <> 2 then
    raise exception 'Both players must have an active wallet profile to settle this duel.';
  end if;

  perform p.id
    from public.profiles p
   where p.id in (me, opp_id)
   order by p.id
     for update;

  update public.stake_challenges
     set status = 'matched',
         settled_at = now(),
         opponent_id = case when id = mine.id then opp_id else me end,
         opponent_name = case when id = mine.id then opp_name
                              else coalesce((select username from public.public_profiles where user_id = me), 'Player') end,
         opponent_avatar = case when id = mine.id then opp_avatar
                                else (select avatar_url from public.public_profiles where user_id = me) end,
         winner_id = winner,
         score = case when id = mine.id then my_score else opp.score end,
         score_submitted_at = coalesce(score_submitted_at, now()),
         is_solo = false
   where id in (mine.id, opp.id);

  insert into public.bets
    (user_id, game_id, game, game_title, score, stake, payout, status,
     creator_score, opponent_score, opponent_id, winner_id)
  values (
    case when mine.created_at <= opp.created_at then me else opp_id end,
    mine.game_id, mine.game_id, mine.game_id,
    greatest(my_score, opp.score), mine.stake, mine.payout, 'matched',
    case when mine.created_at <= opp.created_at then my_score else opp.score end,
    case when mine.created_at <= opp.created_at then opp.score else my_score end,
    case when mine.created_at <= opp.created_at then opp_id else me end,
    winner
  )
  on conflict do nothing;

  if is_tie then
    update public.profiles
       set wallet_balance = wallet_balance + mine.stake
     where id in (me, opp_id);

    insert into public.transactions (user_id, title, type, amount, detail)
    values
      (me, '1v1 Tie - Stake Refunded', 'refund', mine.stake,
       'Both players scored ' || my_score || '.'),
      (opp_id, '1v1 Tie - Stake Refunded', 'refund', opp.stake,
       'Both players scored ' || opp.score || '.');

    return jsonb_build_object(
      'matched', true, 'is_tie', true, 'won', null,
      'your_score', my_score, 'opponent_score', opp.score,
      'opponent_id', opp_id, 'opponent_name', opp_name,
      'opponent_avatar', opp_avatar, 'payout', 0, 'refunded', mine.stake
    );
  end if;

  if winner = me then
    update public.profiles
       set wallet_balance = wallet_balance + mine.payout
     where id = me;
  else
    update public.profiles
       set wallet_balance = wallet_balance + opp.payout
     where id = opp_id;
  end if;

  insert into public.transactions (user_id, title, type, amount, detail)
  values
    (winner, '1v1 Win', 'payout',
     case when winner = me then mine.payout else opp.payout end,
     'Won against ' || case when winner = me then opp_name else coalesce(mine.opponent_name, 'Opponent') end || '.'),
    (case when winner = me then opp_id else me end, '1v1 Loss', 'stake',
     case when winner = me then opp.stake else mine.stake end,
     'Lost against ' || case when winner = me then coalesce(mine.opponent_name, 'Opponent') else opp_name end || '.');

  return jsonb_build_object(
    'matched', true, 'is_tie', false, 'won', winner = me,
    'your_score', my_score, 'opponent_score', opp.score,
    'opponent_id', opp_id, 'opponent_name', opp_name,
    'opponent_avatar', opp_avatar,
    'payout', case when winner = me then mine.payout else 0 end
  );
end;
$$;

revoke all on function public.settle_duel(text, bigint) from public;
grant execute on function public.settle_duel(text, bigint) to authenticated;

notify pgrst, 'reload schema';

commit;
