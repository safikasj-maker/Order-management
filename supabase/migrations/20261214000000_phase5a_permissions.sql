-- Phase 5A: permissions review fixes.

-- 1. Deactivated users could still run the order and delivery functions.
--    current_app_role() is null for them, and "null not in ('admin','staff')" is null, so the guard never fired.
do $$
declare
  r record;
  def text;
  old constant text := '(select private.current_app_role()) not in';
  fixed int := 0;
begin
  for r in
    select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in
      ('assign_stop', 'cancel_order', 'change_order_status', 'create_order', 'record_payment', 'unassign_stop', 'update_order')
  loop
    def := pg_get_functiondef(r.oid);
    if position(old in def) = 0 then
      raise exception 'Guard not found in %', r.proname;
    end if;
    execute replace(def, old, 'coalesce((select private.current_app_role())::text, '''') not in');
    fixed := fixed + 1;
  end loop;
  if fixed <> 7 then
    raise exception 'Expected 7 functions, fixed %', fixed;
  end if;
end $$;

-- 2. Tables written only through functions: remove the unused write grants (row-level security already blocked them).
revoke insert, update, delete on public.orders, public.order_items, public.order_stops, public.stop_items,
  public.payments, public.order_events from anon, authenticated;
revoke insert, delete on public.profiles from anon, authenticated;
-- TRUNCATE is not covered by row-level security, and the app needs none of these.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke truncate, references, trigger on tables from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon;

-- 3. Platform helper flagged by the security advisor; it only runs as an event trigger.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
