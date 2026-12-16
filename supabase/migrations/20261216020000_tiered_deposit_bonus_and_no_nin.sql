begin;

alter table public.profiles
  add column if not exists cash_balance bigint not null default 0,
  add column if not exists bonus_balance bigint not null default 0,
  add column if not exists bonus_wager_progress bigint not null default 0,
  add column if not exists bonus_wager_target bigint not null default 0,
  add column if not exists bonus_campaign_id uuid,
  add column if not exists verified_account_name text;

update public.profiles
   set cash_balance = wallet_balance - bonus_balance;

with duplicate_accounts as (
  select id,
         row_number() over (
           partition by bank_code, account_number
           order by created_at, id
         ) as account_rank
    from public.profiles
   where nullif(btrim(bank_code), '') is not null
     and account_number ~ '^\d{10}$'
)
update public.profiles profile
   set bank_code = null,
       bank_name = null,
       account_number = null,
       verified_account_name = null
  from duplicate_accounts duplicate
 where profile.id = duplicate.id
   and duplicate.account_rank > 1;

alter table public.profiles
  add constraint profiles_cash_balance_nonnegative
    check (cash_balance >= 0),
  add constraint profiles_bonus_balance_nonnegative
    check (bonus_balance >= 0),
  add constraint profiles_bonus_wager_progress_nonnegative
    check (bonus_wager_progress >= 0),
  add constraint profiles_bonus_wager_target_nonnegative
    check (bonus_wager_target >= 0),
  add constraint profiles_wallet_buckets_match
    check (wallet_balance = cash_balance + bonus_balance);

create unique index if not exists profiles_bank_account_unique
  on public.profiles (bank_code, account_number)
  where nullif(btrim(bank_code), '') is not null
    and account_number ~ '^\d{10}$';

create or replace function public.normalize_verified_account_name(value text)
returns text
language sql
immutable
strict
parallel safe
set search_path = pg_catalog
as $$
  select lower(regexp_replace(normalize(btrim(value), NFKC), '\s+', ' ', 'g'));
$$;

create unique index if not exists profiles_verified_account_name_unique
  on public.profiles (public.normalize_verified_account_name(verified_account_name))
  where nullif(btrim(verified_account_name), '') is not null;

alter table public.stake_challenges
  add column if not exists bonus_stake_amount bigint not null default 0,
  add column if not exists bonus_campaign_id uuid,
  add constraint stake_challenges_bonus_stake_amount_valid
    check (bonus_stake_amount >= 0 and bonus_stake_amount <= stake);

alter table public.transactions
  add column if not exists bonus_tier text not null default 'standard',
  add column if not exists bonus_amount bigint not null default 0;

alter table public.transactions
  add constraint transactions_bonus_amount_nonnegative
    check (bonus_amount >= 0);

create table if not exists public.deposit_offers (
  bonus_tier text primary key,
  deposit_amount bigint not null,
  bonus_amount bigint not null default 0,
  playthrough_multiplier integer not null default 0,
  enabled boolean not null default true,
  check (deposit_amount >= 0),
  check (bonus_amount >= 0),
  check (playthrough_multiplier >= 0)
);

insert into public.deposit_offers
  (bonus_tier, deposit_amount, bonus_amount, playthrough_multiplier, enabled)
values
  ('standard', 0, 0, 0, true),
  ('starter', 2000, 1000, 6, true),
  ('pro', 5000, 2500, 6, true),
  ('vip', 10000, 5000, 6, true)
on conflict (bonus_tier) do update
  set deposit_amount = excluded.deposit_amount,
      bonus_amount = excluded.bonus_amount,
      playthrough_multiplier = excluded.playthrough_multiplier,
      enabled = excluded.enabled;

revoke all on public.deposit_offers from public, anon, authenticated;
grant select on public.deposit_offers to service_role;

create table if not exists public.bonus_wager_matches (
  user_id uuid not null references auth.users(id) on delete cascade,
  bonus_campaign_id uuid not null,
  opponent_id uuid not null references auth.users(id) on delete cascade,
  challenge_id text not null,
  stake bigint not null check (stake > 0),
  counted_at timestamptz not null default now(),
  primary key (user_id, bonus_campaign_id, opponent_id)
);

alter table public.bonus_wager_matches enable row level security;
revoke all on public.bonus_wager_matches from public, anon, authenticated;
grant all on public.bonus_wager_matches to service_role;

create table if not exists public.wallet_bonus_debit_marks (
  transaction_id bigint not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  stake bigint not null,
  bonus_amount bigint not null,
  bonus_campaign_id uuid,
  created_at timestamptz not null default now(),
  primary key (transaction_id, user_id, stake),
  check (stake > 0),
  check (bonus_amount >= 0 and bonus_amount <= stake)
);

create table if not exists public.wallet_bonus_refund_marks (
  transaction_id bigint not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  challenge_id text not null,
  refund_amount bigint not null,
  bonus_amount bigint not null,
  bonus_campaign_id uuid,
  created_at timestamptz not null default now(),
  primary key (transaction_id, user_id, challenge_id),
  check (refund_amount > 0),
  check (bonus_amount >= 0 and bonus_amount <= refund_amount)
);

alter table public.wallet_bonus_debit_marks enable row level security;
alter table public.wallet_bonus_refund_marks enable row level security;
revoke all on public.wallet_bonus_debit_marks, public.wallet_bonus_refund_marks
  from public, anon, authenticated;
grant all on public.wallet_bonus_debit_marks, public.wallet_bonus_refund_marks
  to service_role;

create or replace function public.sync_wallet_balance_buckets()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  balance_delta bigint;
  bonus_spent bigint;
begin
  if tg_op = 'INSERT' then
    if new.cash_balance = 0 and new.bonus_balance = 0 and new.wallet_balance > 0 then
      new.cash_balance := new.wallet_balance;
    end if;
    if new.cash_balance < 0 or new.bonus_balance < 0
       or new.wallet_balance <> new.cash_balance + new.bonus_balance then
      raise exception 'Wallet cash and bonus buckets must be nonnegative and equal the total balance.';
    end if;
    return new;
  end if;

  balance_delta := new.wallet_balance - old.wallet_balance;
  if balance_delta <> 0
     and new.cash_balance = old.cash_balance
     and new.bonus_balance = old.bonus_balance then
    if balance_delta > 0 then
      new.cash_balance := old.cash_balance + balance_delta;
    else
      bonus_spent := least(old.bonus_balance, -balance_delta);
      new.bonus_balance := old.bonus_balance - bonus_spent;
      new.cash_balance := old.cash_balance - (-balance_delta - bonus_spent);
      if bonus_spent > 0 then
        delete from public.wallet_bonus_debit_marks
         where created_at < now() - interval '1 day';
        insert into public.wallet_bonus_debit_marks
          (transaction_id, user_id, stake, bonus_amount, bonus_campaign_id)
        values
          (txid_current(), new.id, -balance_delta, bonus_spent, old.bonus_campaign_id)
        on conflict (transaction_id, user_id, stake) do update
          set bonus_amount = excluded.bonus_amount,
              bonus_campaign_id = excluded.bonus_campaign_id,
              created_at = now();
      end if;
    end if;
  end if;

  if new.cash_balance < 0 or new.bonus_balance < 0
     or new.wallet_balance <> new.cash_balance + new.bonus_balance then
    raise exception 'Wallet cash and bonus buckets must be nonnegative and equal the total balance.';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_sync_wallet_balance_buckets on public.profiles;
create trigger profiles_sync_wallet_balance_buckets
  before insert or update on public.profiles
  for each row execute function public.sync_wallet_balance_buckets();

create or replace function public.attach_bonus_stake_debit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  debit public.wallet_bonus_debit_marks%rowtype;
begin
  select * into debit
    from public.wallet_bonus_debit_marks
   where transaction_id = txid_current()
     and user_id = new.user_id
     and stake = new.stake
   for update;
  if found then
    update public.stake_challenges
       set bonus_stake_amount = debit.bonus_amount,
           bonus_campaign_id = debit.bonus_campaign_id
     where id = new.id;
    delete from public.wallet_bonus_debit_marks
     where transaction_id = debit.transaction_id
       and user_id = debit.user_id
       and stake = debit.stake;
  end if;
  return new;
end;
$$;

drop trigger if exists stake_challenges_attach_bonus_debit on public.stake_challenges;
create trigger stake_challenges_attach_bonus_debit
  after insert on public.stake_challenges
  for each row execute function public.attach_bonus_stake_debit();

create or replace function public.relock_refund_during_bonus_playthrough()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  challenge_id text;
  refund_mark public.wallet_bonus_refund_marks%rowtype;
begin
  if new.type = 'refund' and new.amount > 0 then
    challenge_id := substring(new.detail from 'Reference: ([0-9a-fA-F-]{36})');
    select * into refund_mark
      from public.wallet_bonus_refund_marks
     where transaction_id = txid_current()
       and user_id = new.user_id
       and refund_amount = new.amount
       and (challenge_id is null or wallet_bonus_refund_marks.challenge_id = challenge_id)
     order by created_at
     limit 1
     for update;

    if found then
      if refund_mark.bonus_amount > 0 and refund_mark.bonus_campaign_id is not null then
        update public.profiles
           set cash_balance = cash_balance - refund_mark.bonus_amount,
               bonus_balance = bonus_balance + refund_mark.bonus_amount,
               updated_at = now()
         where id = new.user_id
           and bonus_campaign_id = refund_mark.bonus_campaign_id
           and bonus_wager_target > 0
           and cash_balance >= refund_mark.bonus_amount;
      end if;
      delete from public.wallet_bonus_refund_marks
       where transaction_id = refund_mark.transaction_id
         and user_id = refund_mark.user_id
         and challenge_id = refund_mark.challenge_id;
    elsif exists (
      select 1
        from public.wallet_bonus_refund_marks
       where transaction_id = txid_current()
         and user_id = new.user_id
    ) then
      raise exception 'Could not match this stake refund to its original bonus debit.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists transactions_relock_bonus_refunds on public.transactions;
create trigger transactions_relock_bonus_refunds
  after insert on public.transactions
  for each row execute function public.relock_refund_during_bonus_playthrough();

create or replace function public.mark_bonus_stake_refund()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  refund_value bigint;
  bonus_refund bigint;
begin
  if old.settled_at is null
     and new.settled_at is not null
     and new.winner_id is null then
    refund_value := new.stake;
    bonus_refund := new.bonus_stake_amount;
  elsif old.refund_amount is null
     and new.refund_amount is not null
     and new.refund_amount > 0
     and new.status = 'cancelled' then
    refund_value := new.refund_amount;
    bonus_refund := floor(new.bonus_stake_amount * new.refund_amount::numeric / new.stake)::bigint;
  else
    return new;
  end if;

  if refund_value > 0 and bonus_refund > 0 then
    insert into public.wallet_bonus_refund_marks
      (transaction_id, user_id, challenge_id, refund_amount, bonus_amount, bonus_campaign_id)
    values
      (txid_current(), new.user_id, new.id::text, refund_value, bonus_refund, new.bonus_campaign_id)
    on conflict (transaction_id, user_id, challenge_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists stake_challenges_mark_bonus_refund on public.stake_challenges;
create trigger stake_challenges_mark_bonus_refund
  after update of settled_at, refund_amount on public.stake_challenges
  for each row execute function public.mark_bonus_stake_refund();

create or replace function public.count_unique_bonus_opponent_playthrough()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  campaign_id uuid;
  wager_progress bigint;
  wager_target bigint;
  remaining_bonus bigint;
  inserted_rows integer;
begin
  if old.settled_at is not null
     or new.settled_at is null
     or new.user_id is null
     or new.opponent_id is null
     or new.user_id = new.opponent_id
     or new.stake <= 0 then
    return new;
  end if;

  select bonus_campaign_id, bonus_wager_progress, bonus_wager_target, bonus_balance
    into campaign_id, wager_progress, wager_target, remaining_bonus
    from public.profiles
   where id = new.user_id
     for update;

  if not found or campaign_id is null or wager_target <= 0 or remaining_bonus <= 0 then
    return new;
  end if;

  insert into public.bonus_wager_matches
    (user_id, bonus_campaign_id, opponent_id, challenge_id, stake)
  values
    (new.user_id, campaign_id, new.opponent_id, new.id, new.stake)
  on conflict (user_id, bonus_campaign_id, opponent_id) do nothing;

  get diagnostics inserted_rows = row_count;
  if inserted_rows = 0 then
    return new;
  end if;

  wager_progress := wager_progress + new.stake;
  if wager_progress >= wager_target then
    update public.profiles
       set cash_balance = cash_balance + bonus_balance,
           bonus_balance = 0,
           bonus_wager_progress = 0,
           bonus_wager_target = 0,
           bonus_campaign_id = null,
           updated_at = now()
     where id = new.user_id;
  else
    update public.profiles
       set bonus_wager_progress = wager_progress,
           updated_at = now()
     where id = new.user_id;
  end if;
  return new;
end;
$$;

drop trigger if exists stake_challenges_bonus_playthrough on public.stake_challenges;
create trigger stake_challenges_bonus_playthrough
  after update of settled_at on public.stake_challenges
  for each row execute function public.count_unique_bonus_opponent_playthrough();

drop function if exists public.record_deposit(bigint, text);
drop function if exists public.record_deposit(uuid, bigint, text);

create or replace function public.record_deposit(
  p_user_id uuid,
  p_amount bigint,
  p_reference text,
  p_bonus_tier text default 'standard'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  inserted_id uuid;
  existing_user_id uuid;
  existing_type text;
  existing_amount bigint;
  existing_bonus_tier text;
  existing_bonus_amount bigint;
  offer public.deposit_offers%rowtype;
  profile_row public.profiles%rowtype;
  target_increment bigint := 0;
  next_campaign_id uuid;
begin
  if p_user_id is null then
    raise exception 'A verified user is required for a deposit.';
  end if;
  if p_amount is null or p_amount < 500 or p_amount > 10000000 then
    raise exception 'Deposit amount must be between 500 and 10000000 naira.';
  end if;
  if nullif(btrim(p_reference), '') is null then
    raise exception 'A payment reference is required.';
  end if;

  select * into offer
    from public.deposit_offers
   where bonus_tier = coalesce(nullif(btrim(p_bonus_tier), ''), 'standard')
     and enabled;
  if not found then
    raise exception 'The selected deposit offer is unavailable.';
  end if;
  if offer.bonus_tier <> 'standard' and offer.deposit_amount <> p_amount then
    raise exception 'The deposit amount does not match the selected bonus offer.';
  end if;
  if offer.bonus_tier = 'standard' and offer.bonus_amount <> 0 then
    raise exception 'The standard deposit offer cannot include bonus credit.';
  end if;
  target_increment := offer.bonus_amount * offer.playthrough_multiplier;

  insert into public.transactions
    (user_id, title, type, amount, detail, reference, status, bonus_tier, bonus_amount)
  values (
    p_user_id,
    case when offer.bonus_amount > 0 then 'Deposit with ' || initcap(offer.bonus_tier) || ' Boost'
         else 'Wallet Deposit' end,
    'deposit',
    p_amount,
    jsonb_build_object(
      'reference', p_reference,
      'bonus_tier', offer.bonus_tier,
      'bonus_amount', offer.bonus_amount,
      'playthrough_target', target_increment
    )::text,
    p_reference,
    'verified',
    offer.bonus_tier,
    offer.bonus_amount
  )
  on conflict (reference) where reference is not null do nothing
  returning id into inserted_id;

  if inserted_id is null then
    select user_id, type, amount, bonus_tier, bonus_amount
      into existing_user_id, existing_type, existing_amount, existing_bonus_tier, existing_bonus_amount
      from public.transactions
     where reference = p_reference
     for update;
    if not found
       or existing_user_id is distinct from p_user_id
       or existing_type <> 'deposit'
       or existing_amount <> p_amount
       or existing_bonus_tier <> offer.bonus_tier
       or existing_bonus_amount <> offer.bonus_amount then
      raise exception 'This payment reference is already in use.';
    end if;
    return jsonb_build_object(
      'credited', existing_amount,
      'bonus_credited', existing_bonus_amount,
      'bonus_tier', existing_bonus_tier,
      'already_credited', true
    );
  end if;

  insert into public.profiles (id, wallet_balance, cash_balance, bonus_balance)
  values (p_user_id, 0, 0, 0)
  on conflict (id) do nothing;

  select * into profile_row
    from public.profiles
   where id = p_user_id
     for update;
  if not found then
    raise exception 'Could not load the wallet for this deposit.';
  end if;

  next_campaign_id := profile_row.bonus_campaign_id;
  if offer.bonus_amount > 0 and profile_row.bonus_wager_target = 0 then
    next_campaign_id := gen_random_uuid();
  end if;

  update public.profiles
     set wallet_balance = wallet_balance + p_amount + offer.bonus_amount,
         cash_balance = cash_balance + p_amount,
         bonus_balance = bonus_balance + offer.bonus_amount,
         bonus_wager_target = bonus_wager_target + target_increment,
         bonus_campaign_id = next_campaign_id,
         updated_at = now()
   where id = p_user_id;

  return jsonb_build_object(
    'credited', p_amount,
    'bonus_credited', offer.bonus_amount,
    'bonus_tier', offer.bonus_tier,
    'playthrough_target_added', target_increment
  );
end;
$$;

revoke all on function public.record_deposit(uuid, bigint, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.record_deposit(uuid, bigint, text, text)
  to service_role;

drop function if exists public.request_withdrawal(uuid, uuid, bigint, text);

create or replace function public.request_withdrawal(
  p_user_id uuid,
  p_request_id uuid,
  p_amount bigint,
  p_bank_code text,
  p_bank_name text,
  p_account_number text,
  p_account_name text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  profile_row public.profiles%rowtype;
  existing public.transactions%rowtype;
  withdrawal_id uuid;
begin
  if p_user_id is null or p_request_id is null then
    raise exception 'A signed-in user and withdrawal request reference are required.';
  end if;
  if p_amount is null or p_amount < 1000 then
    raise exception 'Minimum withdrawal is 1000 naira.';
  end if;
  if p_bank_code !~ '^\d{2,8}$'
     or nullif(btrim(p_bank_name), '') is null
     or p_account_number !~ '^\d{10}$'
     or nullif(btrim(p_account_name), '') is null then
    raise exception 'A bank, 10-digit account number, and Paystack-resolved account name are required.';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('withdrawal:' || p_user_id::text || ':' || p_request_id::text, 0)
  );

  select * into existing
    from public.transactions
   where user_id = p_user_id
     and reference = p_request_id::text
     and type = 'withdrawal'
   for update;
  if found then
    if existing.amount <> p_amount
       or existing.detail is distinct from jsonb_build_object(
         'bank_code', btrim(p_bank_code),
         'bank_name', btrim(p_bank_name),
         'account_number', p_account_number,
         'account_name', btrim(p_account_name)
       )::text then
      raise exception 'This withdrawal reference was already used for different withdrawal details.';
    end if;
    select * into profile_row
      from public.profiles
     where id = p_user_id;
    return jsonb_build_object(
      'id', existing.id,
      'reference', existing.reference,
      'amount', existing.amount,
      'status', existing.status,
      'cash_balance', profile_row.cash_balance,
      'balance', profile_row.wallet_balance,
      'replayed', true
    );
  end if;

  select * into profile_row
    from public.profiles
   where id = p_user_id
     for update;
  if not found then
    raise exception 'Could not load the account profile.';
  end if;
  if profile_row.cash_balance < p_amount then
    raise exception 'Withdrawal amount exceeds your withdrawable cash balance.';
  end if;

  update public.profiles
     set bank_code = btrim(p_bank_code),
         bank_name = btrim(p_bank_name),
         account_number = p_account_number,
         verified_account_name = btrim(p_account_name),
         cash_balance = cash_balance - p_amount,
         wallet_balance = wallet_balance - p_amount,
         updated_at = now()
   where id = p_user_id
  returning * into profile_row;

  insert into public.transactions
    (user_id, title, type, amount, detail, reference, status)
  values (
    p_user_id,
    'Withdrawal — ' || btrim(p_bank_name),
    'withdrawal',
    p_amount,
    jsonb_build_object(
      'bank_code', btrim(p_bank_code),
      'bank_name', btrim(p_bank_name),
      'account_number', p_account_number,
      'account_name', btrim(p_account_name)
    )::text,
    p_request_id::text,
    'pending'
  )
  returning id into withdrawal_id;

  return jsonb_build_object(
    'id', withdrawal_id,
    'reference', p_request_id::text,
    'amount', p_amount,
    'status', 'pending',
    'cash_balance', profile_row.cash_balance,
    'balance', profile_row.wallet_balance,
    'replayed', false
  );
end;
$$;

revoke all on function public.request_withdrawal(uuid, uuid, bigint, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.request_withdrawal(uuid, uuid, bigint, text, text, text, text)
  to service_role;

drop policy if exists profiles_update_safe on public.profiles;
drop policy if exists profiles_update_own on public.profiles;
drop policy if exists "profiles_update" on public.profiles;

alter table public.profiles enable row level security;
revoke update on public.profiles from public, anon, authenticated;
grant update (username, email, avatar_url) on public.profiles to authenticated;

drop table if exists public.oddzone_kyc_verifications;
drop table if exists public.oddzone_face_challenges;

alter table public.profiles
  drop column if exists is_verified,
  drop column if exists verified_at,
  drop column if exists kyc_type,
  drop column if exists kyc_id_masked,
  drop column if exists legal_name,
  drop column if exists verified_legal_name,
  drop column if exists legal_name_verified_at;

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

commit;
