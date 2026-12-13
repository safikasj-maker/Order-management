import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useProducts, useSaveProduct, type Product } from '../../api/products'
import { errorMessage } from '../../api/errors'
import { FormDialog } from '../../components/FormDialog'
import { MoneyField, TextField } from '../../components/forms'
import { QueryState } from '../../components/QueryState'
import { useToast } from '../../components/Toast'
import { Badge, Button } from '../../components/ui'
import { formatMoney, parseMoney } from '../../lib/format'
import { t } from '../../i18n'

const schema = z.object({
  name: z.string().trim().min(1, t('common.required')).max(120),
  price: z.string().refine((v) => { const n = parseMoney(v); return n !== null && n >= 0 && n < 100000 }, t('money.invalid')),
  active: z.boolean(),
})
type FormValues = z.infer<typeof schema>

function ProductForm({ product, onDone }: { product: Product | null; onDone: () => void }) {
  const save = useSaveProduct()
  const toast = useToast()
  const [serverError, setServerError] = useState<string | null>(null)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: product?.name ?? '', price: product ? String(product.price) : '', active: product?.active ?? true },
  })

  async function onSubmit(v: FormValues) {
    setServerError(null)
    try {
      await save.mutateAsync({ id: product?.id, name: v.name, price: parseMoney(v.price)!, active: v.active })
      toast.success(product ? 'Product updated' : 'Product added')
      onDone()
    } catch (e) {
      const msg = errorMessage(e)
      setServerError(msg === t('error.duplicate') ? 'A product with this name already exists.' : msg)
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <TextField label="Name" error={errors.name?.message} {...register('name')} />
      <MoneyField label="Price" error={errors.price?.message}
        hint={product ? 'Applies to new orders only. Existing orders keep the price they were taken at.' : undefined}
        {...register('price')} />
      <label className="check"><input type="checkbox" {...register('active')} /> Active (shown on the order form)</label>
      {serverError && <p role="alert" className="field__error">{serverError}</p>}
      <div className="dialog__actions">
        <Button type="button" variant="ghost" onClick={onDone}>{t('common.cancel')}</Button>
        <Button type="submit" disabled={isSubmitting}>{t('common.save')}</Button>
      </div>
    </form>
  )
}

export default function ProductsPage() {
  const products = useProducts()
  const save = useSaveProduct()
  const toast = useToast()
  const [editing, setEditing] = useState<Product | 'new' | null>(null)
  const [showInactive, setShowInactive] = useState(false)

  async function toggleActive(p: Product) {
    try {
      await save.mutateAsync({ id: p.id, name: p.name, price: p.price, active: !p.active })
      toast.success(p.active ? `${p.name} deactivated` : `${p.name} reactivated`)
    } catch (e) { toast.error(errorMessage(e)) }
  }

  return (
    <>
      <div className="page-head">
        <h1>Products</h1>
        <Button onClick={() => setEditing('new')}>Add product</Button>
      </div>
      <label className="check muted"><input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> Show inactive</label>

      <QueryState query={products} isEmpty={(d) => d.length === 0} emptyText="No products yet. Add your first product.">
        {(rows) => (
          <div className="fd-card table-wrap">
            <table className="table table--stack">
              <thead><tr><th>Name</th><th>Price</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {rows.filter((p) => showInactive || p.active).map((p) => (
                  <tr key={p.id}>
                    <td data-label="Name">{p.name}</td>
                    <td data-label="Price">{formatMoney(p.price)}</td>
                    <td data-label="Status">{p.active ? <Badge>ACTIVE</Badge> : <Badge>INACTIVE</Badge>}</td>
                    <td className="row-actions">
                      <Button variant="ghost" small onClick={() => setEditing(p)}>{t('common.edit')}</Button>
                      <Button variant="quiet" small onClick={() => toggleActive(p)}>{p.active ? 'Deactivate' : 'Reactivate'}</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </QueryState>

      <FormDialog open={editing !== null} title={editing === 'new' ? 'Add product' : 'Edit product'} onClose={() => setEditing(null)}>
        <ProductForm product={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />
      </FormDialog>
    </>
  )
}
