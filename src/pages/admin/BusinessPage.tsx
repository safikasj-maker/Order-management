import { useRef, useState } from 'react'
import { useBusiness, useChangeLogo, useSaveBusiness, logoProblem, logoUrl, type Business } from '../../api/business'
import { errorMessage } from '../../api/errors'
import { TextAreaField, TextField } from '../../components/forms'
import { QueryState } from '../../components/QueryState'
import { useToast } from '../../components/Toast'
import { Button, Card } from '../../components/ui'

function Letterhead({ name, address, phone, logo }: { name: string; address: string; phone: string; logo: string | null }) {
  return (
    <div className="letterhead">
      {logo && <img src={logo} alt="" className="letterhead__logo" />}
      <div>
        <strong>{name || 'Your business name'}</strong>
        {address && <div className="muted">{address}</div>}
        {phone && <div className="muted">{phone}</div>}
      </div>
    </div>
  )
}

function Form({ b }: { b: Business }) {
  const save = useSaveBusiness()
  const change = useChangeLogo()
  const toast = useToast()
  const [d, setD] = useState({ name: b.name, address: b.address, phone: b.phone, footer_note: b.footer_note })
  const [err, setErr] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const set = (k: keyof typeof d) => (e: { target: { value: string } }) => setD((x) => ({ ...x, [k]: e.target.value }))
  const logo = logoUrl(b.logo_path)

  async function onSave() {
    setErr(null)
    try { await save.mutateAsync({ ...d, name: d.name.trim() }); toast.success('Business details saved') }
    catch (e) { setErr(errorMessage(e)) }
  }

  async function onPick(f: File | undefined) {
    if (!f) return
    setErr(null)
    const problem = logoProblem(f)
    if (problem) { setErr(problem); return }
    try { await change.mutateAsync({ file: f, oldPath: b.logo_path }); toast.success('Logo updated') }
    catch (e) { setErr(errorMessage(e)) }
    finally { if (file.current) file.current.value = '' }
  }

  async function onRemove() {
    setErr(null)
    try { await change.mutateAsync({ file: null, oldPath: b.logo_path }); toast.success('Logo removed') }
    catch (e) { setErr(errorMessage(e)) }
  }

  return (
    <>
      <Card>
        <h2>Printed header</h2>
        <Letterhead name={d.name} address={d.address} phone={d.phone} logo={logo} />
        <div className="export">
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => onPick(e.target.files?.[0])} aria-label="Logo file" />
          <Button variant="ghost" small disabled={change.isPending} onClick={() => file.current?.click()}>{change.isPending ? 'Saving…' : logo ? 'Replace logo' : 'Upload logo'}</Button>
          {logo && <Button variant="quiet" small disabled={change.isPending} onClick={onRemove}>Remove logo</Button>}
        </div>
        <p className="muted">PNG, JPG or WebP, up to 1 MB. A wide logo with a plain or transparent background prints best.</p>
      </Card>
      <Card>
        <h2>Details</h2>
        <TextField label="Business name" value={d.name} maxLength={120} onChange={set('name')} />
        <TextAreaField label="Address" value={d.address} maxLength={400} onChange={set('address')} />
        <TextField label="Phone" value={d.phone} maxLength={40} onChange={set('phone')} />
        <TextAreaField label="Invoice footer note" value={d.footer_note} maxLength={400} onChange={set('footer_note')}
          hint="Printed at the bottom of every invoice, for example bank details or a thank-you line." />
        {err && <p role="alert" className="field__error">{err}</p>}
        <div className="dialog__actions">
          <Button disabled={save.isPending || !d.name.trim()} onClick={onSave}>{save.isPending ? 'Saving…' : 'Save'}</Button>
        </div>
      </Card>
    </>
  )
}

export default function BusinessPage() {
  const q = useBusiness()
  return (
    <>
      <div className="page-head"><h1>Business</h1></div>
      <p className="muted">These details and the logo appear on printed invoices.</p>
      <QueryState query={q}>{(b) => <div className="stack"><Form key={b.updated_at} b={b} /></div>}</QueryState>
    </>
  )
}
