-- Inserts every backed-up row that is not already there. Existing rows are left as they are.
-- Reads the backup from the temporary table _restore (doc jsonb).
do $$
declare
  t text;
  cols text;
  vals text;
  added int;
begin
  foreach t in array array['profiles', 'customers', 'products', 'orders', 'order_items', 'order_stops', 'stop_items',
                           'payments', 'order_events', 'order_messages', 'business_settings'] loop
    select string_agg(format('%I', column_name), ', ' order by ordinal_position),
           string_agg(case
             -- A staff member whose account no longer exists is left blank rather than blocking the row.
             when column_name in ('created_by', 'received_by', 'actor_id', 'sent_by', 'driver_id', 'updated_by')
               then format('(select p.id from public.profiles p where p.id = r.%I)', column_name)
             else format('r.%I', column_name) end, ', ' order by ordinal_position)
      into cols, vals
      from information_schema.columns
     where table_schema = 'public' and table_name = t and is_generated = 'NEVER';

    execute format(
      'insert into public.%I (%s) overriding system value select %s from jsonb_populate_recordset(null::public.%I, coalesce($1, ''[]'')) r %s on conflict do nothing',
      t, cols, vals, t,
      -- A profile can only be restored if its sign-in account still exists.
      case when t = 'profiles' then 'where exists (select 1 from auth.users u where u.id = r.id)' else '' end)
      using (select doc -> t from _restore);
    get diagnostics added = row_count;
    raise notice '%: % restored', t, added;
  end loop;

  -- Business details come back only if they are still blank (a new project).
  update public.business_settings s set name = b.name, address = b.address, phone = b.phone, footer_note = b.footer_note, logo_path = b.logo_path
    from (select (jsonb_populate_recordset(null::public.business_settings, doc -> 'business_settings')).* from _restore) b
   where s.name = '';

  -- Carry on numbering orders after the highest one.
  perform setval(pg_get_serial_sequence('public.orders', 'order_no'), greatest(coalesce(max(order_no), 0), nextval(pg_get_serial_sequence('public.orders', 'order_no')))) from public.orders;
end $$;
