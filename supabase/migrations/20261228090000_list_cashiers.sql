-- The owner's cashiers. Whether someone joined, and their email, are in auth.users, which the app can't read.
create function public.list_cashiers()
returns table (user_id uuid, display_name text, email text, joined boolean)
language sql stable security definer set search_path = ''
as $$
  select m.user_id, m.display_name, u.email::text, u.email_confirmed_at is not null
  from public.store_members m
  join auth.users u on u.id = m.user_id
  where m.role = 'cashier'
    and m.store_id = (select private.my_store())
    and (select private.is_owner())
  order by m.display_name, m.user_id
$$;

revoke execute on function public.list_cashiers() from public, anon, service_role;
grant execute on function public.list_cashiers() to authenticated;
