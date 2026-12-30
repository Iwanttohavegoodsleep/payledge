-- The days of a month that have receipts, on the store's clock, for the calendar. It runs as the person who asks, so
-- the access rules decide what is counted: an owner's whole store, or a cashier's own receipts.
create function public.days_with_receipts(month date)
returns table (day date, receipts bigint)
language sql stable security invoker set search_path = ''
as $$
  select (p.captured_at at time zone s.timezone)::date, count(*)
  from public.payments p
  join public.stores s on s.id = p.store_id
  where p.status in ('saved', 'duplicate')
    and p.captured_at >= date_trunc('month', month::timestamp) at time zone s.timezone
    and p.captured_at < (date_trunc('month', month::timestamp) + interval '1 month') at time zone s.timezone
  group by 1
  order by 1
$$;

revoke execute on function public.days_with_receipts(date) from public, anon, service_role;
grant execute on function public.days_with_receipts(date) to authenticated;
