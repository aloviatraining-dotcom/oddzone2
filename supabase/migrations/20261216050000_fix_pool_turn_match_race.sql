begin;

create or replace function public.initialize_pool_turn_duel(
  p_challenge_id text,
  p_state jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  challenge public.stake_challenges%rowtype;
  room public.pool_matches%rowtype;
begin
  if me is null then raise exception 'Sign in to open this pool duel.'; end if;
  if p_challenge_id is null then raise exception 'A pool stake challenge is required.'; end if;
  if p_state is null or coalesce(jsonb_typeof(p_state->'balls') <> 'array', true) then
    raise exception 'A valid initial table is required.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('pool-turn:' || p_challenge_id, 0));
  select * into challenge from public.stake_challenges
   where id::text = p_challenge_id and user_id = me and game_id = '8ball'
   for update;
  if not found then raise exception 'Pool stake challenge not found for this player.'; end if;
  if challenge.settled_at is not null or challenge.refund_amount is not null
     or challenge.status in ('cancelled', 'completed') then
    raise exception 'This pool stake challenge is no longer active.';
  end if;

  select * into room from public.pool_matches where challenge_id = p_challenge_id limit 1 for update;
  if found then
    if room.player_a_id is distinct from me then
      raise exception 'This pool duel cannot be initialized by this player.';
    end if;
  else
    insert into public.pool_matches
      (challenge_id, state, status, turn, score, shots, player_a_id, player_a_challenge_id, current_turn, turn_number)
    values
      (p_challenge_id, p_state, 'searching', 0, 0, 0, me, challenge.id, 0, 0)
    returning * into room;
  end if;

  return jsonb_build_object(
    'seat', 0, 'state', room.state, 'current_turn', room.current_turn,
    'turn_number', room.turn_number, 'status', room.status,
    'opponent_joined', room.player_b_id is not null,
    'pending_winner_seat', room.pending_winner_seat,
    'winner_id', room.winner_id,
    'winner_seat', case when room.winner_id = room.player_a_id then 0
                        when room.winner_id = room.player_b_id then 1 else null end
  );
end;
$$;

grant execute on function public.initialize_pool_turn_duel(text, jsonb) to authenticated;

commit;
