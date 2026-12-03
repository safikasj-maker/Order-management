-- Orders cannot be due in the past (5 minutes of tolerance for slow typing).
do $$
declare d text;
begin
  d := pg_get_functiondef('public.create_order(jsonb)'::regprocedure);
  d := replace(d,
    E'  v_fee := coalesce(nullif(p_payload ->> ''delivery_fee''',
    E'  if v_due < now() - interval ''5 minutes'' then\n    raise exception ''The due date and time is in the past'' using errcode = ''P0001'';\n  end if;\n  v_fee := coalesce(nullif(p_payload ->> ''delivery_fee''');
  if position('is in the past' in d) = 0 then raise exception 'patch did not apply'; end if;
  execute d;
end $$;
