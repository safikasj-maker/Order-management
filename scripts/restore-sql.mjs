// Turns a backup file into SQL that puts missing rows back. See docs/restore.md.
//   node scripts/restore-sql.mjs order-backup-YYYY-MM-DD-HHMM.json
import { readFileSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'

const file = process.argv[2]
if (!file) throw new Error('Usage: node scripts/restore-sql.mjs <backup.json>')
const backup = JSON.parse(readFileSync(file, 'utf8'))
if (backup.format !== 'order-backup' || backup.version !== 1) throw new Error('This is not a version 1 order backup.')

const doc = JSON.stringify(backup.tables)
const tag = `$b${randomBytes(6).toString('hex')}$`
if (doc.includes(tag)) throw new Error('Unlucky tag, run again.')

const block = readFileSync(new URL('./restore-block.sql', import.meta.url), 'utf8')
const out = file.replace(/\.json$/i, '') + '.restore.sql'
writeFileSync(out, `begin;
create temp table _restore (doc jsonb) on commit drop;
insert into _restore values (${tag}${doc}${tag});
${block}
select t as table_name, jsonb_array_length(doc -> t) as rows_in_backup from _restore, jsonb_object_keys(doc) t order by 1;
commit;
`)
console.log(`Wrote ${out}`)
for (const [t, rows] of Object.entries(backup.tables)) console.log(`  ${t}: ${rows.length}`)
