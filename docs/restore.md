# Backup and restore

## Back up (weekly)
Admin → **Data** → **Download backup**. You get `order-backup-<date>.json`. Keep it somewhere private (it holds customer names, phones and addresses), and keep the last few. Never put it in this repository, which is public.

"Spreadsheet to read" is for looking things up. It cannot be used to restore.

Not in the backup: sign-in accounts and passwords, and the logo file. Keep a copy of the logo yourself.

## Restore
Restoring adds back rows that are **missing**. It does not undo changes to rows that are still there.

1. On a computer with this project: `node scripts/restore-sql.mjs path/to/order-backup-....json`. It writes a `.restore.sql` file next to the backup.
2. Supabase → SQL editor: paste the file and run it. It runs as one step: if anything fails, nothing changes.
3. Check the newest orders in the app against what you expect.
4. Delete the `.restore.sql` file.

If it fails on a duplicate or a missing reference, the usual cause is that something was entered again by hand after the loss (for example the same customer phone number). Nothing has been changed; ask for help before editing the file.

### Starting over in a new Supabase project
Apply the files in `supabase/migrations/` in order, create the sign-in accounts, then restore. New accounts have new ids, so old records keep their data but no longer say which staff member or driver did them. Set each user's role again, update the app's environment variables, and upload the logo again.

## Rehearsal
`supabase/tests/backup.test.sql` deletes a test order and customer and restores them inside a transaction that is rolled back. Run on 2026-12-14: 19 of 19 passed. A restore from a real downloaded file has not been tried yet; do it once during user testing.
