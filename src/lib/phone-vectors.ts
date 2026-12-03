// Shared test vectors for phone normalisation. The same cases are asserted in the database
// (supabase/tests/phone.test.sql); keep the two lists identical.
export const PHONE_VECTORS: [input: string | null, expected: string | null][] = [
  ['012-345 6789', '60123456789'],
  ['0123456789', '60123456789'],
  ['+60 12-345 6789', '60123456789'],
  ['60123456789', '60123456789'],
  ['0060123456789', '60123456789'],
  ['123456789', '60123456789'],
  ['  (012) 345-6789 ', '60123456789'],
  ['+65 9123 4567', '6591234567'],
  ['03-1234 5678', '60312345678'],
  ['0', null],
  ['abc', null],
  ['', null],
  [null, null],
  ['+1234567', null],
  ['+1234567890123456', null],
]
