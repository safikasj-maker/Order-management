import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAssignStop, useDrivers, useStops, useUnassignStop, type Conflict, type StopFilters } from '../api/deliveries'
import { todayLocal } from '../api/orders'
import { errorMessage } from '../api/errors'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { QueryState } from '../components/QueryState'
import { SelectField, TextField } from '../components/forms'
import { useToast } from '../components/Toast'
import { Badge, Button, Card } from '../components/ui'
import { attentionOrder, conflictLines, progressLabel, slotLabel, STOP_STATUS_LABEL } from '../lib/deliveries'

type Pending = { stopId: string; driverId: string; driverName: string; conflicts: Conflict[] }

export default function DeliveriesPage() {
  const today = todayLocal()
  // /deliveries?status=failed (from the dashboard) shows failed stops of any day.
  const [params] = useSearchParams()
  const failedOnly = params.get('status') === 'failed'
  const [f, setF] = useState<StopFilters>(failedOnly ? { from: '', to: '', driver: '', status: 'failed' } : { from: today, to: today, driver: '', status: '' })
  const stops = useStops(f)
  const drivers = useDrivers()
  const assign = useAssignStop()
  const unassign = useUnassignStop()
  const toast = useToast()
  const [pending, setPending] = useState<Pending | null>(null)
  const set = (p: Partial<StopFilters>) => setF((x) => ({ ...x, ...p }))
  const isToday = f.from === today && f.to === today
  const driverName = (id: string) => drivers.data?.find((d) => d.id === id)?.name ?? 'the driver'

  async function doAssign(stopId: string, driverId: string, override = false) {
    try {
      const res = await assign.mutateAsync({ stopId, driverId, override })
      if (res.conflict && !res.assigned) {
        setPending({ stopId, driverId, driverName: driverName(driverId), conflicts: res.conflicts ?? [] })
        return
      }
      setPending(null)
      toast.success(`Assigned to ${driverName(driverId)}`)
    } catch (e) { setPending(null); toast.error(errorMessage(e)) }
  }

  async function doUnassign(stopId: string) {
    try { await unassign.mutateAsync(stopId); toast.success('Stop unassigned') } catch (e) { toast.error(errorMessage(e)) }
  }

  return (
    <>
      <div className="page-head"><h1>{isToday ? "Today's deliveries" : 'Deliveries'}</h1></div>

      <div className="filters">
        <TextField label="Due from" type="date" value={f.from} onChange={(e) => set({ from: e.target.value })} />
        <TextField label="Due to" type="date" value={f.to} onChange={(e) => set({ to: e.target.value })} />
        <SelectField label="Driver" value={f.driver} onChange={(e) => set({ driver: e.target.value })}>
          <option value="">All</option>
          <option value="none">Unassigned</option>
          {(drivers.data ?? []).map((d) => <option key={d.id} value={d.id}>{d.name || 'Unnamed driver'}</option>)}
        </SelectField>
        <SelectField label="Stop status" value={f.status} onChange={(e) => set({ status: e.target.value as StopFilters['status'] })}>
          <option value="">All</option>
          {Object.entries(STOP_STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </SelectField>
      </div>
      <div style={{ marginBottom: 12 }}>
        <Button variant="ghost" small onClick={() => set({ from: today, to: today })}>Today</Button>
        <Button variant="ghost" small onClick={() => set({ from: '', to: '' })}>All dates</Button>
      </div>

      <QueryState query={stops} isEmpty={(d) => d.length === 0} emptyText={isToday ? 'No deliveries due today.' : 'No deliveries match.'}>
        {(rows) => {
          const failed = rows.filter((r) => r.status === 'failed')
          return (
            <>
              {failed.length > 0 && (
                <p role="alert" className="alert-danger">
                  {failed.length} failed {failed.length === 1 ? 'delivery needs' : 'deliveries need'} attention. Reassign the stop or cancel the order.
                </p>
              )}
              <Card>
                <div className="table-wrap">
                  <table className="table table--stack">
                    <thead><tr><th>Order</th><th>Stop</th><th>Address</th><th>Window</th><th>Driver</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
                    <tbody>
                      {attentionOrder(rows).map((s) => {
                        const locked = s.status === 'out_for_delivery' || s.status === 'delivered' || s.orders.status === 'completed'
                        return (
                          <tr key={s.id} className={s.status === 'failed' ? 'row-failed' : undefined}>
                            <td data-label="Order"><Link to={`/orders/${s.order_id}`}>#{s.orders.order_no}</Link><br /><span className="muted">{s.orders.customers?.name}</span></td>
                            <td data-label="Stop">{s.seq} of {s.orders.order_stops.length}<br /><span className="muted">{progressLabel(s.orders.order_stops)}</span></td>
                            <td data-label="Address">{s.address}{s.contact_name ? <><br /><span className="muted">{s.contact_name}</span></> : null}</td>
                            <td data-label="Window">{slotLabel(s.slot_start, s.slot_end) || <span className="muted">Any time</span>}</td>
                            <td data-label="Driver">
                              {locked ? (s.profiles?.name || <span className="muted">—</span>) : (
                                <select aria-label={`Driver for order ${s.orders.order_no} stop ${s.seq}`} value={s.driver_id ?? ''} disabled={assign.isPending}
                                  onChange={(e) => e.target.value && doAssign(s.id, e.target.value)}>
                                  <option value="">Choose driver…</option>
                                  {(drivers.data ?? []).map((d) => <option key={d.id} value={d.id}>{d.name || 'Unnamed driver'}</option>)}
                                </select>
                              )}
                            </td>
                            <td data-label="Status">
                              <Badge>{STOP_STATUS_LABEL[s.status]}</Badge>
                              {s.status === 'failed' && s.failure_reason && <><br /><span className="field__error">{s.failure_reason}</span></>}
                            </td>
                            <td className="row-actions">
                              {(s.status === 'assigned' || s.status === 'failed') && s.orders.status !== 'completed' && (
                                <Button variant="ghost" small disabled={unassign.isPending} onClick={() => doUnassign(s.id)}>Unassign</Button>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
              <p className="muted">{rows.length} stop{rows.length === 1 ? '' : 's'}. Cancelled orders are not shown.</p>
            </>
          )
        }}
      </QueryState>

      <ConfirmDialog open={pending !== null} title="This driver is already busy" confirmLabel="Assign anyway" busy={assign.isPending}
        onConfirm={() => pending && doAssign(pending.stopId, pending.driverId, true)} onCancel={() => setPending(null)}>
        <p>{pending?.driverName} already has a delivery that overlaps this window:</p>
        <ul>{conflictLines(pending?.conflicts ?? []).map((l) => <li key={l}>{l}</li>)}</ul>
      </ConfirmDialog>
    </>
  )
}
