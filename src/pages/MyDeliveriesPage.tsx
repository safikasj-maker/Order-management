import { useEffect, useRef, useState } from 'react'
import { useChangeStopStatus, useMyStops, type MyStop } from '../api/deliveries'
import { errorMessage } from '../api/errors'
import { useAuth } from '../auth/AuthProvider'
import { FormDialog } from '../components/FormDialog'
import { QueryState } from '../components/QueryState'
import { SelectField, TextField } from '../components/forms'
import { useToast } from '../components/Toast'
import { Badge, Button, Card } from '../components/ui'
import { FAIL_REASONS, mapsUrl, slotLabel, splitDriverStops, startBlockedReason, STOP_STATUS_LABEL, telUrl } from '../lib/deliveries'
import { formatDate, formatPhone } from '../lib/format'

type Tab = 'today' | 'upcoming' | 'history'

function StopCard({ stop, onFail }: { stop: MyStop; onFail: (s: MyStop) => void }) {
  const change = useChangeStopStatus()
  const toast = useToast()
  const [failed, setFailed] = useState<string | null>(null)
  const blocked = startBlockedReason(stop, stop.orders.status)
  const tel = telUrl(stop.contact_phone)

  async function act(status: 'out_for_delivery' | 'delivered') {
    setFailed(null)
    try {
      await change.mutateAsync({ stopId: stop.id, status })
      toast.success(status === 'delivered' ? 'Marked delivered' : 'Started')
    } catch (e) { setFailed(errorMessage(e)) }
  }

  return (
    <Card>
      <div className="stop-card">
        <div className="stop-card__head">
          <strong>Order #{stop.orders.order_no} · stop {stop.seq}</strong>
          <Badge>{STOP_STATUS_LABEL[stop.status]}</Badge>
        </div>
        <p className="stop-card__when">{formatDate(stop.slot_start ?? stop.orders.due_at)} {slotLabel(stop.slot_start, stop.slot_end)}</p>
        <p>{stop.address}</p>
        {stop.contact_name && <p>{stop.contact_name}{stop.contact_phone ? ` · ${formatPhone(stop.contact_phone)}` : ''}</p>}
        <div className="stop-card__links">
          {tel && <a className="fd-btn fd-btn--ghost" href={tel}>Call</a>}
          <a className="fd-btn fd-btn--ghost" href={mapsUrl(stop.address)} target="_blank" rel="noreferrer">Open in maps</a>
        </div>
        {stop.stop_items.length > 0 && (
          <ul className="stop-card__items">
            {stop.stop_items.map((i, n) => <li key={n}>{i.quantity} × {i.order_items?.product_name ?? 'item'}</li>)}
          </ul>
        )}
        {(stop.notes || stop.orders.notes) && <p className="muted">Notes: {[stop.notes, stop.orders.notes].filter(Boolean).join(' · ')}</p>}
        <p className="muted">{stop.orders.payment_status === 'paid' ? 'Already paid' : 'Not paid yet: the shop handles payment, do not collect'}</p>
        {stop.status === 'failed' && <p className="field__error">Could not deliver: {stop.failure_reason}. The shop will reassign it.</p>}
        {stop.status === 'delivered' && stop.delivered_at && <p className="muted">Delivered {formatDate(stop.delivered_at)}</p>}
        {failed && (
          <p role="alert" className="field__error">
            {failed} <Button variant="quiet" small onClick={() => change.reset()}>Dismiss</Button>
          </p>
        )}
        {stop.status === 'assigned' && (
          <>
            <Button disabled={!!blocked || change.isPending} onClick={() => act('out_for_delivery')}>{change.isPending ? 'Starting…' : 'Start'}</Button>
            {blocked && <p className="muted">{blocked}</p>}
          </>
        )}
        {stop.status === 'out_for_delivery' && (
          <div className="stop-card__actions">
            <Button disabled={change.isPending} onClick={() => act('delivered')}>{change.isPending ? 'Saving…' : 'Delivered'}</Button>
            <Button variant="ghost" disabled={change.isPending} onClick={() => onFail(stop)}>Could not deliver</Button>
          </div>
        )}
      </div>
    </Card>
  )
}

export default function MyDeliveriesPage() {
  const { profile } = useAuth()
  const stops = useMyStops(profile?.id)
  const change = useChangeStopStatus()
  const toast = useToast()
  const [tab, setTab] = useState<Tab>('today')
  const [failing, setFailing] = useState<MyStop | null>(null)
  const [reason, setReason] = useState<string>(FAIL_REASONS[0])
  const [other, setOther] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [removed, setRemoved] = useState(false)
  const seen = useRef<Set<string>>(new Set())

  // A stop that was on the list and is gone was reassigned or its order cancelled.
  useEffect(() => {
    if (!stops.data) return
    const now = new Set(stops.data.map((s) => s.id))
    if ([...seen.current].some((id) => !now.has(id))) setRemoved(true)
    seen.current = now
  }, [stops.data])

  const finalReason = reason === 'Other' ? other.trim() : reason

  async function submitFail() {
    if (!failing) return
    setErr(null)
    try {
      await change.mutateAsync({ stopId: failing.id, status: 'failed', reason: finalReason })
      toast.success('Reported to the shop')
      setFailing(null); setOther(''); setReason(FAIL_REASONS[0])
    } catch (e) { setErr(errorMessage(e)) }
  }

  return (
    <>
      <div className="page-head"><h1>My Deliveries</h1></div>
      {removed && (
        <p role="status" className="alert-danger">
          A stop was taken off your list (reassigned or the order was cancelled).{' '}
          <Button variant="quiet" small onClick={() => setRemoved(false)}>OK</Button>
        </p>
      )}
      <QueryState query={stops} isEmpty={() => false} emptyText="">
        {(rows) => {
          const parts = splitDriverStops(rows, new Date())
          const list = parts[tab]
          return (
            <>
              <div className="tabs" role="tablist">
                {(['today', 'upcoming', 'history'] as Tab[]).map((k) => (
                  <Button key={k} role="tab" aria-selected={tab === k} variant={tab === k ? 'primary' : 'ghost'} onClick={() => setTab(k)}>
                    {k === 'today' ? 'Today' : k === 'upcoming' ? 'Upcoming' : 'History'} ({parts[k].length})
                  </Button>
                ))}
              </div>
              {list.length === 0
                ? <p className="muted">{tab === 'today' ? 'Nothing to deliver today.' : tab === 'upcoming' ? 'No upcoming deliveries.' : 'No finished deliveries yet.'}</p>
                : <div className="stack">{list.map((s) => <StopCard key={s.id} stop={s} onFail={(x) => { setErr(null); setFailing(x) }} />)}</div>}
            </>
          )
        }}
      </QueryState>

      <FormDialog open={failing !== null} title="Could not deliver" onClose={() => setFailing(null)}>
        <SelectField label="Reason" value={reason} onChange={(e) => setReason(e.target.value)}>
          {FAIL_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
          <option value="Other">Other…</option>
        </SelectField>
        {reason === 'Other' && <TextField label="Tell the shop what happened" value={other} onChange={(e) => setOther(e.target.value)} />}
        {err && <p role="alert" className="field__error">{err}</p>}
        <div className="dialog__actions">
          <Button variant="ghost" onClick={() => setFailing(null)}>Back</Button>
          <Button disabled={!finalReason || change.isPending} onClick={submitFail}>{change.isPending ? 'Sending…' : 'Report'}</Button>
        </div>
      </FormDialog>
    </>
  )
}
