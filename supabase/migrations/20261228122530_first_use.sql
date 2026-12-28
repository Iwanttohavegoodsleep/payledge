-- When a receipt was first used, and by whom: for a duplicate the payment it repeats, and for a draft the saved payment
-- with the reference that the AI read. A cashier can't read a colleague's payments, so this gives the time and the name,
-- and nothing more. It takes a payment and not a reference, so nobody can try out numbers with it.
create function public.first_use(payment_id uuid) returns table (used_at timestamptz, used_by text)
language sql stable security definer set search_path = ''
as $$
  select f.captured_at, m.display_name
  from public.payments p
  join public.payments f on f.store_id = p.store_id and (
    (p.status = 'duplicate' and f.id = p.duplicate_of)
    or (
      p.status = 'draft' and f.status = 'saved'
      and f.provider::text = p.ai_result ->> 'provider'
      -- The same rule as the column reference_key.
      and f.reference_key = nullif(upper(regexp_replace(p.ai_result ->> 'reference_number', '[^A-Za-z0-9]', '', 'g')), '')
    )
  )
  join public.store_members m on m.user_id = f.created_by and m.store_id = f.store_id
  -- The same people as in the policy read_payments.
  where p.id = payment_id
    and p.store_id = (select private.my_store())
    and (p.created_by = (select auth.uid()) or (select private.is_owner()))
$$;

revoke execute on function public.first_use(uuid) from public, anon, service_role;
grant execute on function public.first_use(uuid) to authenticated;
