import { useEffect, useRef, type ReactNode } from 'react'
import { t } from '../i18n'
import { Button } from './ui'

type Props = {
  open: boolean
  title: string
  children?: ReactNode
  confirmLabel?: string
  /** Disable Confirm (e.g. until a required reason has been entered). */
  confirmDisabled?: boolean
  busy?: boolean
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}

/** Modal built on the native <dialog>: focus trapping, Esc to close and backdrop come from the browser. */
export function ConfirmDialog({ open, title, children, confirmLabel, confirmDisabled, busy, danger, onConfirm, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  return (
    <dialog ref={ref} className="dialog" onCancel={(e) => { e.preventDefault(); onCancel() }} aria-labelledby="dlg-title">
      <h2 id="dlg-title">{title}</h2>
      {children}
      <div className="dialog__actions">
        <Button variant="ghost" onClick={onCancel} disabled={busy}>{t('common.cancel')}</Button>
        <Button
          onClick={onConfirm}
          disabled={confirmDisabled || busy}
          style={danger ? { background: 'var(--danger)', color: '#fff' } : undefined}
        >
          {confirmLabel ?? t('common.confirm')}
        </Button>
      </div>
    </dialog>
  )
}
