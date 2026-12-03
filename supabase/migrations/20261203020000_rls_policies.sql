-- RLS policies v1 (Phase 0, task 0.5)
-- Roles: admin (everything), staff (orders/customers/deliveries/payments), driver (only their own stops).
-- private.current_app_role() returns NULL for inactive or unknown users, so they match no role policy below.
-- Policies are written per operation; anything not granted here is denied.

-- Defence in depth: authenticated never needs these (TRUNCATE would bypass RLS).
revoke truncate, references, trigger on all tables in schema public from authenticated;

-- ───────────── profiles ─────────────
-- (profiles_select_own already exists: every signed-in user can read their own row, even if deactivated)
create policy profiles_select_admin on public.profiles for select to authenticated
  using ((select private.current_app_role()) = 'admin');
create policy profiles_select_staff on public.profiles for select to authenticated
  using ((select private.current_app_role()) = 'staff');      -- staff need driver names for dispatch
create policy profiles_update_admin on public.profiles for update to authenticated
  using ((select private.current_app_role()) = 'admin')
  with check ((select private.current_app_role()) = 'admin'); -- only admins change role/active; users cannot escalate themselves
-- No insert/delete policies: rows are created by the auth trigger and removed via auth.users cascade.

-- ───────────── customers ─────────────
create policy customers_select on public.customers for select to authenticated
  using ((select private.current_app_role()) in ('admin', 'staff'));
create policy customers_insert on public.customers for insert to authenticated
  with check ((select private.current_app_role()) in ('admin', 'staff'));
create policy customers_update on public.customers for update to authenticated
  using ((select private.current_app_role()) in ('admin', 'staff'))
  with check ((select private.current_app_role()) in ('admin', 'staff'));
create policy customers_delete on public.customers for delete to authenticated
  using ((select private.current_app_role()) = 'admin');

-- ───────────── products ─────────────
create policy products_select on public.products for select to authenticated
  using ((select private.current_app_role()) in ('admin', 'staff'));
create policy products_insert on public.products for insert to authenticated
  with check ((select private.current_app_role()) = 'admin');
create policy products_update on public.products for update to authenticated
  using ((select private.current_app_role()) = 'admin')
  with check ((select private.current_app_role()) = 'admin');
create policy products_delete on public.products for delete to authenticated
  using ((select private.current_app_role()) = 'admin');

-- ───────────── orders ─────────────
create policy orders_select_staff on public.orders for select to authenticated
  using ((select private.current_app_role()) in ('admin', 'staff'));
create policy orders_select_driver on public.orders for select to authenticated
  using (
    (select private.current_app_role()) = 'driver'
    and exists (select 1 from public.order_stops s where s.order_id = orders.id and s.driver_id = (select auth.uid()))
  );
create policy orders_insert on public.orders for insert to authenticated
  with check ((select private.current_app_role()) in ('admin', 'staff'));
create policy orders_update on public.orders for update to authenticated
  using ((select private.current_app_role()) in ('admin', 'staff'))
  with check ((select private.current_app_role()) in ('admin', 'staff'));
create policy orders_delete on public.orders for delete to authenticated
  using ((select private.current_app_role()) = 'admin');

-- ───────────── order_items ─────────────
create policy order_items_select_staff on public.order_items for select to authenticated
  using ((select private.current_app_role()) in ('admin', 'staff'));
create policy order_items_select_driver on public.order_items for select to authenticated
  using (
    (select private.current_app_role()) = 'driver'
    and exists (select 1 from public.order_stops s where s.order_id = order_items.order_id and s.driver_id = (select auth.uid()))
  );
create policy order_items_insert on public.order_items for insert to authenticated
  with check ((select private.current_app_role()) in ('admin', 'staff'));
create policy order_items_update on public.order_items for update to authenticated
  using ((select private.current_app_role()) in ('admin', 'staff'))
  with check ((select private.current_app_role()) in ('admin', 'staff'));
create policy order_items_delete on public.order_items for delete to authenticated
  using ((select private.current_app_role()) in ('admin', 'staff'));

-- ───────────── order_stops ─────────────
create policy order_stops_select_staff on public.order_stops for select to authenticated
  using ((select private.current_app_role()) in ('admin', 'staff'));
create policy order_stops_select_driver on public.order_stops for select to authenticated
  using ((select private.current_app_role()) = 'driver' and driver_id = (select auth.uid()));
create policy order_stops_insert on public.order_stops for insert to authenticated
  with check ((select private.current_app_role()) in ('admin', 'staff'));
create policy order_stops_update_staff on public.order_stops for update to authenticated
  using ((select private.current_app_role()) in ('admin', 'staff'))
  with check ((select private.current_app_role()) in ('admin', 'staff'));
create policy order_stops_update_driver on public.order_stops for update to authenticated
  using ((select private.current_app_role()) = 'driver' and driver_id = (select auth.uid()))
  with check ((select private.current_app_role()) = 'driver' and driver_id = (select auth.uid()));
create policy order_stops_delete on public.order_stops for delete to authenticated
  using ((select private.current_app_role()) in ('admin', 'staff'));

-- A driver may only change progress fields on their own stops (RLS cannot restrict columns).
create or replace function private.guard_driver_stop_update()
returns trigger language plpgsql set search_path = '' as $$
declare
  skip text[] := array['status', 'failure_reason', 'delivered_at', 'updated_at'];
begin
  if (select private.current_app_role()) = 'driver'
     and (to_jsonb(new) - skip) is distinct from (to_jsonb(old) - skip) then
    raise exception 'Drivers may only update status, failure reason and delivered time on a stop'
      using errcode = '42501';
  end if;
  return new;
end $$;

create trigger guard_driver_stop_update before update on public.order_stops
  for each row execute function private.guard_driver_stop_update();

-- ───────────── stop_items ─────────────
create policy stop_items_select_staff on public.stop_items for select to authenticated
  using ((select private.current_app_role()) in ('admin', 'staff'));
create policy stop_items_select_driver on public.stop_items for select to authenticated
  using (
    (select private.current_app_role()) = 'driver'
    and exists (select 1 from public.order_stops s where s.id = stop_items.stop_id and s.driver_id = (select auth.uid()))
  );
create policy stop_items_insert on public.stop_items for insert to authenticated
  with check ((select private.current_app_role()) in ('admin', 'staff'));
create policy stop_items_update on public.stop_items for update to authenticated
  using ((select private.current_app_role()) in ('admin', 'staff'))
  with check ((select private.current_app_role()) in ('admin', 'staff'));
create policy stop_items_delete on public.stop_items for delete to authenticated
  using ((select private.current_app_role()) in ('admin', 'staff'));

-- ───────────── payments ─────────────
-- Drivers collect payment through a SECURITY DEFINER RPC in Phase 2, not direct table access.
create policy payments_select on public.payments for select to authenticated
  using ((select private.current_app_role()) in ('admin', 'staff'));
create policy payments_insert on public.payments for insert to authenticated
  with check ((select private.current_app_role()) in ('admin', 'staff'));
create policy payments_update on public.payments for update to authenticated
  using ((select private.current_app_role()) in ('admin', 'staff'))
  with check ((select private.current_app_role()) in ('admin', 'staff'));
create policy payments_delete on public.payments for delete to authenticated
  using ((select private.current_app_role()) = 'admin');

-- ───────────── order_events (append-only audit log) ─────────────
create policy order_events_select on public.order_events for select to authenticated
  using ((select private.current_app_role()) in ('admin', 'staff'));
create policy order_events_insert on public.order_events for insert to authenticated
  with check ((select private.current_app_role()) in ('admin', 'staff') and actor_id = (select auth.uid()));
-- No update/delete policies: the audit trail cannot be edited or removed through the API.
