-- The original unblock migration was timestamped after the functions it meant
-- to drop, so it ran too late and removed working functions from the schema.
-- Return-type conflicts are now handled immediately before each replacement
-- in 20261001000000_reconcile_live_schema.sql. Keep this migration version as
-- a no-op so existing migration ordering remains stable.
do $$
begin
  raise notice 'Return-type conflicts are handled in 20261001000000; no late function drops required.';
end;
$$;
