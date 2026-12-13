import { useState } from 'react'
import { Link } from 'react-router'
import { useCustomerOrders } from '../../api/orders'
import { STATUS_LABEL } from '../../lib/orderStatus'
import { useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useCustomers, useMergeCustomers, useSaveCustomer, type Customer } from '../../api/customers'
import { errorMessage } from '../../api/errors'
import { useAuth } from '../../auth/AuthProvider'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { FormDialog } from '../../components/FormDialog'
import { SelectField, TextAreaField, TextField } from '../../components/forms'
import { QueryState } from '../../components/QueryState'
import { useToast } from '../../components/Toast'
import { Button } from '../../components/ui'
import { formatDate, formatMoney, formatPhone, normalizePhone } from '../../lib/format'
import { t } from '../../i18n'

const schema = z.object({
  name: z.string().trim().min(1, t('common.required')).max(120),
  phone: z.string().refine((v) => normalizePhone(v) !== null, t('phone.invalid')),
  address: z.string(),
  notes: z.string(),
})
type FormValues = z.infer<typeof schema>

function CustomerForm({ customer, onDone }: { customer: Customer | null; onDone: () => void }) {
  const save = useSaveCustomer()
  const toast = useToast()
  const [serverError, setServerError] = useState<string | null>(null)
  const { register, control, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: customer?.name ?? '', phone: customer ? formatPhone(customer.phone) : '', address: customer?.address ?? '', notes: customer?.notes ?? '' },
  })
  const phoneTyped = useWatch({ control, name: 'phone' })
  const canonical = normalizePhone(phoneTyped)

  async function onSubmit(v: FormValues) {
    setServerError(null)
    try {
      await save.mutateAsync({ id: customer?.id, ...v, phone: normalizePhone(v.phone)! })
      toast.success(customer ? 'Customer updated' : 'Customer added')
      onDone()
    } catch (e) {
      const msg = errorMessage(e)
      setServerError(msg === t('error.duplicate') ? 'A customer with this phone number already exists.' : msg)
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <TextField label="Name" error={errors.name?.message} {...register('name')} />
      <TextField label="Phone" inputMode="tel" error={errors.phone?.message}
        hint={canonical ? `Saved as ${formatPhone(canonical)}` : 'e.g. 012-345 6789'} {...register('phone')} />
      <TextField label="Address" {...register('address')} />
      <TextAreaField label="Notes" {...register('notes')} />
      {serverError && <p role="alert" className="field__error">{serverError}</p>}
      <div className="dialog__actions">
        <Button type="button" variant="ghost" onClick={onDone}>{t('common.cancel')}</Button>
        <Button type="submit" disabled={isSubmitting}>{t('common.save')}</Button>
      </div>
    </form>
  )
}

function HistoryDialog({ customer, onClose }: { customer: Customer | null; onClose: () => void }) {
  const orders = useCustomerOrders(customer?.id)
  const list = orders.data ?? []
  const spent = list.filter((o) => o.status !== 'cancelled').reduce((s, o) => s + Number(o.total), 0)
  return (
    <FormDialog open={customer !== null} title={`Orders for ${customer?.name ?? ''}`} onClose={onClose}>
      {orders.isLoading ? <p className="muted">Loading…</p> : list.length === 0 ? <p className="muted">No orders yet.</p> : (
        <>
          <p className="muted">{list.length} order{list.length === 1 ? '' : 's'} · {formatMoney(spent)} (cancelled orders not counted)</p>
          <ul className="history">
            {list.map((o) => (
              <li key={o.id}><Link to={`/orders/${o.id}`}>#{o.order_no}</Link> · {formatDate(o.due_at)} · {STATUS_LABEL[o.status]} · {formatMoney(o.total)}</li>
            ))}
          </ul>
        </>
      )}
      <div className="dialog__actions"><Button variant="ghost" onClick={onClose}>Close</Button></div>
    </FormDialog>
  )
}

function MergeDialog({ duplicate, onClose }: { duplicate: Customer | null; onClose: () => void }) {
  const [search, setSearch] = useState('')
  const [keepId, setKeepId] = useState('')
  const [confirming, setConfirming] = useState(false)
  const candidates = useCustomers(search)
  const merge = useMergeCustomers()
  const toast = useToast()
  const options = (candidates.data ?? []).filter((c) => c.id !== duplicate?.id)
  const keep = options.find((c) => c.id === keepId)

  async function doMerge() {
    if (!duplicate || !keep) return
    try {
      await merge.mutateAsync({ keepId: keep.id, mergeId: duplicate.id })
      toast.success(`${duplicate.name} merged into ${keep.name}`)
      setConfirming(false)
      onClose()
    } catch (e) { setConfirming(false); toast.error(errorMessage(e)) }
  }

  return (
    <>
      <FormDialog open={duplicate !== null && !confirming} title="Merge duplicate customer" onClose={onClose}>
        {duplicate && (
          <>
            <p><strong>{duplicate.name}</strong> ({formatPhone(duplicate.phone)}) will be merged into the customer you keep. Their orders move to that customer.</p>
            <TextField label="Find the customer to keep" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or phone" />
            <SelectField label="Keep this customer" value={keepId} onChange={(e) => setKeepId(e.target.value)}>
              <option value="">Select…</option>
              {options.map((c) => <option key={c.id} value={c.id}>{c.name} — {formatPhone(c.phone)}</option>)}
            </SelectField>
            <div className="dialog__actions">
              <Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
              <Button disabled={!keep} onClick={() => setConfirming(true)}>Continue</Button>
            </div>
          </>
        )}
      </FormDialog>
      <ConfirmDialog open={confirming} title="Merge these customers?" confirmLabel="Merge" danger busy={merge.isPending}
        onConfirm={doMerge} onCancel={() => setConfirming(false)}>
        <p>{duplicate?.name} will be merged into {keep?.name}. This can't be undone.</p>
      </ConfirmDialog>
    </>
  )
}

export default function CustomersPage() {
  const { profile } = useAuth()
  const [search, setSearch] = useState('')
  const customers = useCustomers(search)
  const [editing, setEditing] = useState<Customer | 'new' | null>(null)
  const [merging, setMerging] = useState<Customer | null>(null)
  const [history, setHistory] = useState<Customer | null>(null)

  return (
    <>
      <div className="page-head">
        <h1>Customers</h1>
        <Button onClick={() => setEditing('new')}>Add customer</Button>
      </div>
      <div className="fd-input" style={{ maxWidth: 360, marginBottom: 16 }}>
        <input type="search" aria-label="Search customers" placeholder="Search name or phone" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <QueryState query={customers} isEmpty={(d) => d.length === 0} emptyText={search ? 'No customers match your search.' : 'No customers yet.'}>
        {(rows) => (
          <div className="fd-card table-wrap">
            <table className="table table--stack">
              <thead><tr><th>Name</th><th>Phone</th><th>Address</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id}>
                    <td data-label="Name">{c.name}</td>
                    <td data-label="Phone">{formatPhone(c.phone)}</td>
                    <td data-label="Address">{c.address}</td>
                    <td className="row-actions">
                      <Button variant="ghost" small onClick={() => setHistory(c)}>Orders</Button>
                      <Button variant="ghost" small onClick={() => setEditing(c)}>{t('common.edit')}</Button>
                      {profile?.role === 'admin' && <Button variant="quiet" small onClick={() => setMerging(c)}>Merge…</Button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </QueryState>

      <FormDialog open={editing !== null} title={editing === 'new' ? 'Add customer' : 'Edit customer'} onClose={() => setEditing(null)}>
        <CustomerForm customer={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />
      </FormDialog>
      <HistoryDialog customer={history} onClose={() => setHistory(null)} />
      <MergeDialog duplicate={merging} onClose={() => setMerging(null)} />
    </>
  )
}
