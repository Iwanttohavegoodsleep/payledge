-- Puts away a draft that won't be saved, such as a blurry photo. The row and its photo stay, with who did it and when.
-- Gives the status afterwards: a payment that is no longer a draft keeps the one it has.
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
  update public.payments p set status = 'removed', removed_at = now(), removed_by = payment.created_by
  where p.id = payment_id;
  return 'removed';
end
$$;

revoke execute on function public.discard_draft(uuid) from public, anon, service_role;
grant execute on function public.discard_draft(uuid) to authenticated;
