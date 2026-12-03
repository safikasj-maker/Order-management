-- Phone normalisation vectors; keep identical to src/lib/phone-vectors.ts.
-- Returns one row per FAILED case (empty result = all passed).
with v(input, expected) as (values
  ('012-345 6789', '60123456789'),
  ('0123456789', '60123456789'),
  ('+60 12-345 6789', '60123456789'),
  ('60123456789', '60123456789'),
  ('0060123456789', '60123456789'),
  ('123456789', '60123456789'),
  ('  (012) 345-6789 ', '60123456789'),
  ('+65 9123 4567', '6591234567'),
  ('03-1234 5678', '60312345678'),
  ('0', null),
  ('abc', null),
  ('', null),
  (null, null),
  ('+1234567', null),
  ('+1234567890123456', null)
)
select input, expected, private.normalize_phone(input) as actual
from v
where private.normalize_phone(input) is distinct from expected;
