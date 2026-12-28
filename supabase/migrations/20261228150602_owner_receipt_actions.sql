-- Owner-only actions on receipts: mark arrived/unarrived and remove a wrong entry (freeing its reference number).

create function public.set_arrived(payment_id uuid, arrived boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  payment public.payments;
begin
  if not (select private.is_owner()) then
    raise exception 'Only an owner can update arrival' using errcode = 'insufficient_privilege';
  end if;

  select * into payment from public.payments p
  where p.id = payment_id and p.store_id = (select private.my_store())
  for update;
  if not found then
    raise exception 'Payment not found in your store' using errcode = 'insufficient_privilege';
  end if;

  if payment.status <> 'saved' or arrived is null then
    raise exception 'Only saved payments can be marked as arrived' using errcode = 'check_violation';
  end if;

  if arrived then
    update public.payments p
    set arrived_at = coalesce(p.arrived_at, now()), arrived_by = coalesce(p.arrived_by, (select auth.uid()))
    where p.id = payment_id;
  else
    update public.payments p
    set arrived_at = null, arrived_by = null
    where p.id = payment_id;
  end if;
end
$$;

create function public.remove_payment(payment_id uuid) returns public.pay_status
language plpgsql security definer set search_path = ''
as $$
declare
  payment public.payments;
begin
  if not (select private.is_owner()) then
    raise exception 'Only an owner can remove a payment' using errcode = 'insufficient_privilege';
  end if;

  select * into payment from public.payments p
  where p.id = payment_id and p.store_id = (select private.my_store())
  for update;
  if not found then
    raise exception 'Payment not found in your store' using errcode = 'insufficient_privilege';
  end if;

  if payment.status = 'removed' then
    return 'removed';
  end if;
  -- A draft belongs to who took the photo, and a duplicate shows that a receipt was used twice.
  if payment.status <> 'saved' then
    raise exception 'Only saved payments can be removed' using errcode = 'check_violation';
  end if;

  update public.payments p
  set status = 'removed', arrived_at = null, arrived_by = null, removed_at = now(), removed_by = (select auth.uid())
  where p.id = payment_id;
  return 'removed';
end
$$;

revoke execute on function public.set_arrived(uuid, boolean), public.remove_payment(uuid) from public, anon, service_role;
grant execute on function public.set_arrived(uuid, boolean), public.remove_payment(uuid) to authenticated;
