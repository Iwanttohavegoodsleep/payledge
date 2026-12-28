-- When a reference was first used in the caller's store, and by whom. A cashier can't read a colleague's payments, so
-- this gives the time and the name, and nothing more. It finds what confirm_payment would call a duplicate.
create function public.first_use(used_provider public.provider, used_reference text)
returns table (used_at timestamptz, used_by text)
language sql stable security definer set search_path = ''
as $$
  select p.captured_at, m.display_name
  from public.payments p
  join public.store_members m on m.user_id = p.created_by and m.store_id = p.store_id
  where p.store_id = (select private.my_store())
    and p.provider = used_provider
    -- The same rule as the column reference_key.
    and p.reference_key = nullif(upper(regexp_replace(used_reference, '[^A-Za-z0-9]', '', 'g')), '')
    and p.status = 'saved'
$$;

revoke execute on function public.first_use(public.provider, text) from public, anon, service_role;
grant execute on function public.first_use(public.provider, text) to authenticated;
