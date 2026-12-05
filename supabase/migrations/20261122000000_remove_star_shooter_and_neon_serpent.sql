begin;

-- Keep old challenge and score records for audit/history, but stop creating
-- new stakes or pairings for games that are no longer in the app catalog.
create or replace function public.reject_removed_game_stake()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.game_id in ('star-shooter-3d', 'neon-serpent') then
    if tg_op = 'INSERT' then
      raise exception 'This game is no longer available for new stake matches.';
    elsif old.opponent_id is null and new.opponent_id is not null then
      raise exception 'This game is no longer available for new stake matches.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists reject_removed_game_stake on public.stake_challenges;
create trigger reject_removed_game_stake
before insert or update of opponent_id on public.stake_challenges
for each row execute function public.reject_removed_game_stake();

-- The score history remains readable, but even direct authenticated RPC calls
-- can no longer add practice scores for either removed game.
create or replace function public.reject_removed_game_practice_score()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.game_id in ('star-shooter-3d', 'neon-serpent') then
    raise exception 'This game is no longer available for practice scores.';
  end if;
  return new;
end;
$$;

drop trigger if exists reject_removed_game_practice_score on public.practice_scores;
create trigger reject_removed_game_practice_score
before insert on public.practice_scores
for each row execute function public.reject_removed_game_practice_score();

commit;
