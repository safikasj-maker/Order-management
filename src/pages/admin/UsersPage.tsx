import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useInviteUser, useUpdateUser, useUsers, type UserProfile } from '../../api/users'
import { errorMessage } from '../../api/errors'
import { useAuth } from '../../auth/AuthProvider'
import { FormDialog } from '../../components/FormDialog'
import { SelectField, TextField } from '../../components/forms'
import { QueryState } from '../../components/QueryState'
import { useToast } from '../../components/Toast'
import { Badge, Button } from '../../components/ui'
import { t } from '../../i18n'

const ROLE_LABEL: Record<UserProfile['role'], string> = { admin: 'Admin', staff: 'Staff', driver: 'Driver' }
const roleOptions = (Object.keys(ROLE_LABEL) as UserProfile['role'][]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)

const inviteSchema = z.object({
  name: z.string().trim().min(1, t('common.required')),
  email: z.string().trim().email('Enter a valid email address'),
  role: z.enum(['admin', 'staff', 'driver']),
})
type InviteValues = z.infer<typeof inviteSchema>

function InviteForm({ onDone }: { onDone: () => void }) {
  const invite = useInviteUser()
  const toast = useToast()
  const [serverError, setServerError] = useState<string | null>(null)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<InviteValues>({
    resolver: zodResolver(inviteSchema), defaultValues: { name: '', email: '', role: 'staff' },
  })
  async function onSubmit(v: InviteValues) {
    setServerError(null)
    try {
      await invite.mutateAsync(v)
      toast.success(`Invite sent to ${v.email}`)
      onDone()
    } catch (e) { setServerError(errorMessage(e)) }
  }
  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <TextField label="Name" error={errors.name?.message} {...register('name')} />
      <TextField label="Email" type="email" error={errors.email?.message} {...register('email')} />
      <SelectField label="Role" error={errors.role?.message} {...register('role')}>{roleOptions}</SelectField>
      {serverError && <p role="alert" className="field__error">{serverError}</p>}
      <div className="dialog__actions">
        <Button type="button" variant="ghost" onClick={onDone}>{t('common.cancel')}</Button>
        <Button type="submit" disabled={isSubmitting}>Send invite</Button>
      </div>
    </form>
  )
}

const editSchema = z.object({
  name: z.string().trim().min(1, t('common.required')),
  role: z.enum(['admin', 'staff', 'driver']),
  active: z.boolean(),
})
type EditValues = z.infer<typeof editSchema>

function EditForm({ user, isSelf, onDone }: { user: UserProfile; isSelf: boolean; onDone: () => void }) {
  const update = useUpdateUser()
  const toast = useToast()
  const [serverError, setServerError] = useState<string | null>(null)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<EditValues>({
    resolver: zodResolver(editSchema), defaultValues: { name: user.name, role: user.role, active: user.active },
  })
  async function onSubmit(v: EditValues) {
    setServerError(null)
    try {
      // Own role/status can't change (database rule); only send what is allowed to change.
      await update.mutateAsync(isSelf ? { id: user.id, name: v.name } : { id: user.id, ...v })
      toast.success('User updated')
      onDone()
    } catch (e) { setServerError(errorMessage(e)) }
  }
  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <p className="muted">{user.email}</p>
      <TextField label="Name" error={errors.name?.message} {...register('name')} />
      <SelectField label="Role" disabled={isSelf} hint={isSelf ? "You can't change your own role." : undefined} {...register('role')}>{roleOptions}</SelectField>
      <label className="check"><input type="checkbox" disabled={isSelf} {...register('active')} /> Active (can sign in)</label>
      {serverError && <p role="alert" className="field__error">{serverError}</p>}
      <div className="dialog__actions">
        <Button type="button" variant="ghost" onClick={onDone}>{t('common.cancel')}</Button>
        <Button type="submit" disabled={isSubmitting}>{t('common.save')}</Button>
      </div>
    </form>
  )
}

export default function UsersPage() {
  const users = useUsers()
  const { profile } = useAuth()
  const [editing, setEditing] = useState<UserProfile | null>(null)
  const [inviting, setInviting] = useState(false)

  return (
    <>
      <div className="page-head">
        <h1>Users</h1>
        <Button onClick={() => setInviting(true)}>Invite user</Button>
      </div>
      <QueryState query={users} isEmpty={(d) => d.length === 0}>
        {(rows) => (
          <div className="fd-card table-wrap">
            <table className="table table--stack">
              <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.id}>
                    <td data-label="Name">{u.name || <span className="muted">(no name)</span>}{u.id === profile?.id && <span className="muted"> (you)</span>}</td>
                    <td data-label="Email">{u.email}</td>
                    <td data-label="Role">{ROLE_LABEL[u.role]}</td>
                    <td data-label="Status">{u.active ? <Badge>ACTIVE</Badge> : <Badge>INACTIVE</Badge>}</td>
                    <td className="row-actions"><Button variant="ghost" small onClick={() => setEditing(u)}>{t('common.edit')}</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </QueryState>

      <FormDialog open={inviting} title="Invite user" onClose={() => setInviting(false)}>
        <InviteForm onDone={() => setInviting(false)} />
      </FormDialog>
      <FormDialog open={editing !== null} title="Edit user" onClose={() => setEditing(null)}>
        {editing && <EditForm user={editing} isSelf={editing.id === profile?.id} onDone={() => setEditing(null)} />}
      </FormDialog>
    </>
  )
}
