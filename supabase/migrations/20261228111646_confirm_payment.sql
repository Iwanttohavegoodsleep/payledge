-- Saves a draft with the values that a person checked. The unique index decides which of two payments with the same
-- reference is first, also when both are saved in the same second. The other becomes `duplicate`.
-- Sending the same payment again changes nothing, and gives the status it already has.
create function public.confirm_payment(
  payment_id uuid, new_provider public.provider, new_provider_name text, new_amount bigint, new_reference text
) returns public.pay_status
language plpgsql security definer set search_path = ''
as $$
declare
  payment public.payments;
  zone text;
  -- trim() leaves tabs and line breaks.
  app_name text := nullif(regexp_replace(new_provider_name, '^\s+|\s+$', '', 'g'), '');
  reference text := regexp_replace(new_reference, '^\s+|\s+$', '', 'g');
  receipt_time text;
  receipt_at timestamptz;
  first_payment uuid;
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

  -- The app checks this too, with a message for each field. A cashier can call this function without the app.
  if new_provider is null
    or new_amount is null or new_amount not between 1 and 10000000000
    or reference is null or length(reference) > 120 or reference !~ '[A-Za-z0-9]'
    or length(app_name) > 80
    or (new_provider in ('bank', 'other') and app_name is null)
  then
    raise exception 'A value is missing or wrong' using errcode = 'check_violation';
  end if;

  -- The receipt's own time, as the AI read it. Without a time zone it is the store's.
  receipt_time := payment.ai_result ->> 'paid_at';
  select s.timezone into zone from public.stores s where s.id = payment.store_id;
  begin
    receipt_at := case
      when receipt_time ~ '(Z|[+-]\d\d:\d\d)$' then receipt_time::timestamptz
      else receipt_time::timestamp at time zone zone
    end;
  exception when data_exception then
    -- Nobody can fix this time on the screen, so a strange one must not stop the receipt from being saved.
    receipt_at := null;
  end;

  update public.payments p set
    provider = new_provider,
    provider_name = case when new_provider in ('bank', 'other') then app_name end,
    amount_centavos = new_amount,
    reference_number = reference,
    paid_at = receipt_at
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
    -- The first one was removed just now, which frees the reference. Try again.
  end loop;
end
$$;

revoke execute on function public.confirm_payment(uuid, public.provider, text, bigint, text) from public, anon, service_role;
grant execute on function public.confirm_payment(uuid, public.provider, text, bigint, text) to authenticated;
