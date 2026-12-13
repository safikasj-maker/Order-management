import { useClientErrors, useDownloadBackup, useLastBackup } from '../../api/backup'
import { errorMessage } from '../../api/errors'
import { QueryState } from '../../components/QueryState'
import { useToast } from '../../components/Toast'
import { Button, Card } from '../../components/ui'
import { backupDue } from '../../lib/backup'
import { formatDateTime } from '../../lib/format'

export default function DataPage() {
  const last = useLastBackup()
  const errors = useClientErrors()
  const download = useDownloadBackup()
  const toast = useToast()

  async function get(kind: 'restore' | 'spreadsheet') {
    try { await download.mutateAsync(kind); toast.success('Download started. Check your Downloads folder.') }
    catch (e) { toast.error(errorMessage(e)) }
  }

  return (
    <>
      <div className="page-head"><h1>Data</h1></div>

      <Card>
        <h2>Backup</h2>
        <QueryState query={last}>
          {(at) => (
            <p className={backupDue(at) ? 'alert-danger' : 'muted'}>
              {at ? `Last backup: ${formatDateTime(at)}.` : 'No backup has been made yet.'}{backupDue(at) ? ' Download one now.' : ''}
            </p>
          )}
        </QueryState>
        <p>Download a backup every week and keep it somewhere private: it holds customer names, phone numbers and addresses.</p>
        <div className="export">
          <Button variant="ghost" disabled={download.isPending} onClick={() => get('spreadsheet')}>Spreadsheet to read</Button>
          <Button disabled={download.isPending} onClick={() => get('restore')}>{download.isPending ? 'Preparing…' : 'Download backup'}</Button>
        </div>
        <p className="muted">Only "Download backup" can be used to restore. Sign-in accounts and the logo file are not included.</p>
      </Card>

      <Card>
        <h2>App errors</h2>
        <p className="muted">Crashes from the last 30 days, newest first.</p>
        <QueryState query={errors} isEmpty={(d) => d.length === 0} emptyText="No errors recorded.">
          {(rows) => (
            <ul className="history">
              {rows.map((e) => (
                <li key={e.id}>
                  <span className="muted">{formatDateTime(e.created_at)}</span> {e.profiles?.name || 'Someone'} on {e.path}: <strong>{e.message}</strong>
                  <details><summary>Technical details</summary><pre className="pre">{e.user_agent}{'\n'}{e.stack}</pre></details>
                </li>
              ))}
            </ul>
          )}
        </QueryState>
      </Card>
    </>
  )
}
