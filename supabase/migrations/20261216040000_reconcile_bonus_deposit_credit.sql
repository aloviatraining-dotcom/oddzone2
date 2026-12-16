begin;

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
  existing_id uuid;
  existing_user_id uuid;
  existing_type text;
  existing_amount bigint;
  existing_status text;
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
    select id, user_id, type, amount, status, bonus_tier, bonus_amount
      into existing_id, existing_user_id, existing_type, existing_amount,
           existing_status, existing_bonus_tier, existing_bonus_amount
      from public.transactions
     where reference = p_reference
     for update;

    if not found
       or existing_user_id is distinct from p_user_id
       or existing_type <> 'deposit'
       or existing_amount <> p_amount then
      raise exception 'This payment reference is already in use.';
    end if;

    if existing_bonus_tier = offer.bonus_tier
       and existing_bonus_amount = offer.bonus_amount then
      return jsonb_build_object(
        'credited', existing_amount,
        'bonus_credited', existing_bonus_amount,
        'bonus_tier', existing_bonus_tier,
        'already_credited', true
      );
    end if;

    if existing_status is distinct from 'verified'
       or existing_bonus_tier <> 'standard'
       or existing_bonus_amount <> 0
       or offer.bonus_amount <= 0 then
      raise exception 'This payment reference was already credited with different payment details.';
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
    if profile_row.bonus_wager_target = 0 then
      next_campaign_id := gen_random_uuid();
    end if;

    update public.transactions
       set title = 'Deposit with ' || initcap(offer.bonus_tier) || ' Boost',
           detail = jsonb_build_object(
             'reference', p_reference,
             'bonus_tier', offer.bonus_tier,
             'bonus_amount', offer.bonus_amount,
             'playthrough_target', target_increment
           )::text,
           bonus_tier = offer.bonus_tier,
           bonus_amount = offer.bonus_amount
     where id = existing_id;

    update public.profiles
       set wallet_balance = wallet_balance + offer.bonus_amount,
           bonus_balance = bonus_balance + offer.bonus_amount,
           bonus_wager_target = bonus_wager_target + target_increment,
           bonus_campaign_id = next_campaign_id,
           updated_at = now()
     where id = p_user_id;

    return jsonb_build_object(
      'credited', existing_amount,
      'bonus_credited', offer.bonus_amount,
      'bonus_tier', offer.bonus_tier,
      'playthrough_target_added', target_increment,
      'already_credited', true,
      'bonus_reconciled', true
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
    'playthrough_target_added', target_increment,
    'already_credited', false
  );
end;
$$;

revoke all on function public.record_deposit(uuid, bigint, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.record_deposit(uuid, bigint, text, text)
  to service_role;

commit;
