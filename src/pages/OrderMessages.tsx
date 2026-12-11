import { useState } from 'react'
import { useBusiness } from '../api/business'
import { useLogMessage, useOrderMessages } from '../api/messages'
import { errorMessage } from '../api/errors'
import { FormDialog } from '../components/FormDialog'
import { TextAreaField } from '../components/forms'
import { useToast } from '../components/Toast'
import { Badge, Button, Card } from '../components/ui'
import { formatDateTime, formatPhone } from '../lib/format'
import { dueTrigger, latestByTrigger, messageText, TRIGGER_LABEL, triggersFor, whatsappUrl, type MessageContext, type Trigger } from '../lib/messages'

type Props = {
  order: { id: string; order_no: number; order_type: 'pickup' | 'delivery'; status: string; due_at: string | null; total: number | string; refund_needed: boolean }
  items: { quantity: number; product_name: string }[]
  stops: { seq: number; address: string; slot_start: string | null; slot_end: string | null }[]
  payments: { amount: number | string }[]
  customer: { name: string; phone: string } | null
  events: { event_type: string; created_at: string }[]
}

function SendDialog({ trigger, orderId, phone, initial, onClose }: { trigger: Trigger | null; orderId: string; phone: string; initial: string; onClose: () => void }) {
  const log = useLogMessage()
  const toast = useToast()
  const [text, setText] = useState(initial)
  const [opened, setOpened] = useState(false)
  const url = whatsappUrl(phone, text)

  async function record(status: 'sent' | 'skipped') {
    if (!trigger) return
    try {
      await log.mutateAsync({ orderId, trigger, status, body: status === 'sent' ? text : undefined })
      toast.success(status === 'sent' ? 'Marked as sent' : 'Skipped')
      onClose()
    } catch (e) { toast.error(errorMessage(e)) }
  }

  return (
    <FormDialog open={trigger !== null} title={trigger ? TRIGGER_LABEL[trigger] : ''} onClose={onClose}>
      <p>To: <strong>{formatPhone(phone) || 'no number'}</strong></p>
      <TextAreaField label="Message (you can edit it)" rows={10} value={text} maxLength={2000} onChange={(e) => { setText(e.target.value); setOpened(false) }} />
      {!url && <p role="alert" className="field__error">This customer's phone number can't be used for WhatsApp. Fix it on the Customers page, or skip this message.</p>}
      <div className="dialog__actions">
        <Button variant="ghost" onClick={onClose}>Close</Button>
        <Button variant="ghost" disabled={log.isPending} onClick={() => record('skipped')}>Skip</Button>
        {url && <Button variant={opened ? 'ghost' : 'primary'} onClick={() => { window.open(url, '_blank', 'noopener,noreferrer'); setOpened(true) }}>Open in WhatsApp</Button>}
        <Button variant={opened ? 'primary' : 'ghost'} disabled={!opened || log.isPending} onClick={() => record('sent')}>Mark as sent</Button>
      </div>
      <p className="muted">WhatsApp opens with this message ready. Press send there, then come back and mark it as sent.</p>
    </FormDialog>
  )
}

export default function OrderMessages({ order, items, stops, payments, customer, events }: Props) {
  const messages = useOrderMessages(order.id)
  const biz = useBusiness()
  const [trigger, setTrigger] = useState<Trigger | null>(null)
  const list = messages.data ?? []
  const latest = latestByTrigger(list)
  const due = dueTrigger(order, list, events)

  const ctx: MessageContext = {
    customerName: customer?.name ?? '',
    business: { name: biz.data?.name ?? '', address: biz.data?.address ?? '', phone: biz.data?.phone ?? '' },
    order: { order_no: order.order_no, order_type: order.order_type, due_at: order.due_at, total: order.total, refund_needed: order.refund_needed },
    items, stops, paid: payments.reduce((s, p) => s + Number(p.amount), 0),
  }

  return (
    <Card>
      <h2>Customer messages</h2>
      {messages.isError && <p role="alert" className="field__error">Could not load the message record.</p>}
      {due && (
        <p className="alert-prompt" role="status">Next to send: <strong>{TRIGGER_LABEL[due].toLowerCase()}</strong>.{' '}
          <Button small onClick={() => setTrigger(due)}>Message customer</Button></p>
      )}
      <ul className="history">
        {triggersFor(order.order_type).map((t) => {
          const m = latest[t]
          return (
            <li key={t}>
              <strong>{TRIGGER_LABEL[t]}</strong>{' '}
              {m ? <><Badge>{m.status === 'sent' ? 'Marked sent' : 'Skipped'}</Badge> <span className="muted">{(m as { profiles?: { name: string } | null }).profiles?.name ?? 'Someone'}, {formatDateTime(m.created_at)}</span></>
                : <span className="muted">Not sent</span>}{' '}
              <Button variant="quiet" small onClick={() => setTrigger(t)}>{m ? 'Send again…' : 'Send…'}</Button>
            </li>
          )
        })}
      </ul>
      <SendDialog key={trigger ?? 'none'} trigger={trigger} orderId={order.id} phone={customer?.phone ?? ''}
        initial={trigger ? messageText(trigger, ctx) : ''} onClose={() => setTrigger(null)} />
    </Card>
  )
}
