-- AI failure tracking, manual-entry marking, retrying a failed reading, and discarding drafts.
alter table public.payments
  add column ai_problem text,
  add column typed_by_hand boolean not null default false;

-- Keeps the first reading of a draft and clears any earlier problem. Returns null if it is no longer a draft.
create or replace function public.save_extraction(payment_id uuid, new_reading jsonb, model text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  update public.payments p set ai_result = new_reading, ai_model = model, ai_problem = null
  where p.id = payment_id and p.status = 'draft' and p.ai_result is null;
  return (select p.ai_result from public.payments p where p.id = payment_id and p.status = 'draft');
end
$$;

-- Records why the last reading failed on a draft that still has no reading.
create function public.record_extraction_problem(payment_id uuid, problem text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.payments p set ai_problem = problem
  where p.id = payment_id and p.status = 'draft' and p.ai_result is null;
end
$$;

-- Checks whether an active member may retry reading their own draft, and counts each retry toward the store's daily limit.
create function public.retry_receipt(payment_id uuid, member_id uuid)
returns table (photo_path text, reading jsonb, is_draft boolean, may_read boolean)
language plpgsql security definer set search_path = ''
as $$
declare
  member_store uuid;
  payment public.payments;
begin
  select m.store_id into member_store from public.store_members m where m.user_id = member_id and m.active;
  if member_store is null then
    raise exception 'Not an active member' using errcode = 'insufficient_privilege';
  end if;

  select * into payment from public.payments p
  where p.id = payment_id and p.store_id = member_store and p.created_by = member_id;
  if not found then
    raise exception 'Not your payment' using errcode = 'insufficient_privilege';
  end if;

  photo_path := payment.image_path;
  reading := payment.ai_result;
  is_draft := payment.status = 'draft';
  may_read := false;
  if is_draft and payment.ai_result is null and payment.image_path is not null then
    update public.stores s
    set ai_day = greatest(s.ai_day, today.day), ai_reads = case when s.ai_day >= today.day then s.ai_reads + 1 else 1 end
    from (select (now() at time zone z.timezone)::date as day from public.stores z where z.id = member_store) today
    where s.id = member_store and (s.ai_day is null or s.ai_day < today.day or s.ai_reads < 200);
    may_read := found;
  end if;
  return next;
end
$$;

-- Saves a draft with the values that a person checked, and marks entries typed without a usable AI reading.
create or replace function public.confirm_payment(
  payment_id uuid, new_provider public.provider, new_provider_name text, new_amount bigint, new_reference text
) returns public.pay_status
language plpgsql security definer set search_path = ''
as $$
declare
  payment public.payments;
  zone text;
  app_name text := nullif(regexp_replace(new_provider_name, '^\s+|\s+$', '', 'g'), '');
  reference text := regexp_replace(new_reference, '^\s+|\s+$', '', 'g');
  receipt_time text;
  receipt_at timestamptz;
  first_payment uuid;
  manual boolean;
begin
  select * into payment from public.payments p
  where p.id = payment_id and p.created_by = (select auth.uid()) and p.store_id = (select private.my_store())
  for update;
  if not found then
    raise exception 'Not your payment' using errcode = 'insufficient_privilege';
  end if;
  if payment.status <> 'draft' then
    return payment.status;
  end if;

  if new_provider is null
    or new_amount is null or new_amount not between 1 and 10000000000
    or reference is null or length(reference) > 120 or reference !~ '[A-Za-z0-9]'
    or length(app_name) > 80
    or (new_provider in ('bank', 'other') and app_name is null)
  then
    raise exception 'A value is missing or wrong' using errcode = 'check_violation';
  end if;

  receipt_time := payment.ai_result ->> 'paid_at';
  select s.timezone into zone from public.stores s where s.id = payment.store_id;
  begin
    receipt_at := case
      when receipt_time ~ '(Z|[+-]\d\d:\d\d)$' then receipt_time::timestamptz
      else receipt_time::timestamp at time zone zone
    end;
  exception when data_exception then
    receipt_at := null;
  end;

  manual := payment.ai_result is null
    or coalesce(payment.ai_result ->> 'is_receipt' = 'false', false)
    or (payment.ai_result ->> 'amount_centavos' is null and payment.ai_result ->> 'reference_number' is null);

  update public.payments p set
    provider = new_provider,
    provider_name = case when new_provider in ('bank', 'other') then app_name end,
    amount_centavos = new_amount,
    reference_number = reference,
    paid_at = receipt_at,
    typed_by_hand = manual,
    ai_problem = null
  where p.id = payment_id returning * into payment;

  loop
    begin
      update public.payments p set status = 'saved' where p.id = payment_id;
      return 'saved';
    exception when unique_violation then
      select f.id into first_payment from public.payments f
      where f.store_id = payment.store_id and f.provider = payment.provider
        and f.reference_key = payment.reference_key and f.status = 'saved';
    end;
    if first_payment is not null then
      update public.payments p set status = 'duplicate', duplicate_of = first_payment where p.id = payment_id;
      return 'duplicate';
    end if;
  end loop;
end
$$;

-- Discards a draft by setting its status to `removed` while keeping the row and photo.
create function public.discard_draft(payment_id uuid) returns public.pay_status
language plpgsql security definer set search_path = ''
as $$
declare
  payment public.payments;
begin
  select * into payment from public.payments p
  where p.id = payment_id and p.created_by = (select auth.uid()) and p.store_id = (select private.my_store())
  for update;
  if not found then
    raise exception 'Not your payment' using errcode = 'insufficient_privilege';
  end if;
  if payment.status <> 'draft' then
    return payment.status;
  end if;

  update public.payments p
  set status = 'removed', removed_at = now(), removed_by = (select auth.uid())
  where p.id = payment_id;
  return 'removed';
end
$$;

revoke execute on function public.record_extraction_problem(uuid, text), public.retry_receipt(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.record_extraction_problem(uuid, text), public.retry_receipt(uuid, uuid) to service_role;

revoke execute on function public.discard_draft(uuid) from public, anon, service_role;
grant execute on function public.discard_draft(uuid) to authenticated;
