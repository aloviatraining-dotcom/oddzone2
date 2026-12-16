-- Align the Pool turn deadline, warnings, server forfeit, and client RPC at 30 minutes.
-- The 50-second shot clock remains unchanged; this deadline covers a whole turn.
begin;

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
  next_state jsonb;
  settlement jsonb;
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
           'at', now()
         ))
   where challenge_id = p_challenge_id;

  update public.stake_challenges
     set score = 0, score_submitted_at = coalesce(score_submitted_at, now()), status = 'queued'
   where id = waiting_challenge;
  update public.stake_challenges
     set score = 1, score_submitted_at = coalesce(score_submitted_at, now()), status = 'queued'
   where id = opponent_challenge;

  settlement := null;
  begin
    select public.settle_duel(opponent_challenge::text, 1) into settlement;
  exception when others then
    raise warning 'forfeit_pool_turn_duel: settle_duel failed for %: %', opponent_challenge, sqlerrm;
    settlement := null;
  end;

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
    'winner_id', opponent_player,
    'settlement', settlement
  );
end;
$$;

revoke all on function public.forfeit_pool_turn_duel(text, text) from public, anon, authenticated;

create or replace function public.warn_stalled_pool_turns()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  candidate record;
  started timestamptz;
  waiting_player uuid;
  waiting_challenge uuid;
  notified integer := 0;
begin
  for candidate in
    select * from public.pool_matches room
     where room.status in ('active', 'ACTIVE')
       and room.player_b_id is not null
       and room.warned_at is null
       and coalesce(room.turn_started_at, room.created_at) <= now() - interval '29 minutes'
     order by coalesce(room.turn_started_at, room.created_at)
     limit 500
  loop
    started := public.pool_turn_started_at(candidate);
    if started > now() - interval '29 minutes' then
      continue;
    end if;
    if candidate.current_turn = 0 then
      waiting_player := candidate.player_a_id;
      waiting_challenge := candidate.player_a_challenge_id;
    else
      waiting_player := candidate.player_b_id;
      waiting_challenge := candidate.player_b_challenge_id;
    end if;
    if waiting_player is null or waiting_challenge is null then
      continue;
    end if;

    insert into public.player_notifications
      (user_id, challenge_id, source_challenge_id, kind, title, body)
    values
      (waiting_player, waiting_challenge, waiting_challenge, 'pool_turn_deadline_warning',
       'Your 8-Ball turn is about to expire',
       'You have about 1 minute left to take your turn. If you do not play within 30 minutes, the match is awarded to your opponent.')
    on conflict (user_id, source_challenge_id, kind) do update
      set title = excluded.title,
          body = excluded.body,
          created_at = now(),
          read_at = null;

    update public.pool_matches
       set warned_at = now()
     where challenge_id = candidate.challenge_id
       and warned_at is null;

    notified := notified + 1;
  end loop;
  return notified;
end;
$$;

revoke all on function public.warn_stalled_pool_turns() from public, anon, authenticated;

create or replace function public.expire_pool_turn_duels()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  candidate text;
  expired integer := 0;
begin
  perform public.warn_stalled_pool_turns();
  for candidate in
    select challenge_id
      from public.pool_matches
     where status in ('active', 'ACTIVE')
       and player_b_id is not null
       and coalesce(turn_started_at, created_at) <= now() - interval '30 minutes'
     order by coalesce(turn_started_at, created_at)
     limit 200
  loop
    begin
      if (public.forfeit_pool_turn_duel(candidate, 'Turn timer expired') ->> 'forfeited')::boolean then
        expired := expired + 1;
      end if;
    exception when others then
      raise warning 'expire_pool_turn_duels: % failed: %', candidate, sqlerrm;
    end;
  end loop;
  return expired;
end;
$$;

revoke all on function public.expire_pool_turn_duels() from public, anon, authenticated;

create or replace function public.pool_turn_deadline(p_challenge_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  room public.pool_matches%rowtype;
  started timestamptz;
begin
  select * into room from public.pool_matches
   where challenge_id = p_challenge_id limit 1;
  if not found then return null; end if;
  started := public.pool_turn_started_at(room);
  return jsonb_build_object(
    'started_at', started,
    'deadline_at', started + interval '30 minutes',
    'seconds_left', greatest(0, floor(extract(epoch from (started + interval '30 minutes' - now())))::integer),
    'current_turn', room.current_turn,
    'status', room.status
  );
end;
$$;

revoke all on function public.pool_turn_deadline(text) from public, anon;
grant execute on function public.pool_turn_deadline(text) to authenticated;

notify pgrst, 'reload schema';
commit;
