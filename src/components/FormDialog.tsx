import { useEffect, useRef, type ReactNode } from 'react'

type Props = { open: boolean; title: string; onClose: () => void; children: ReactNode }

/** Modal shell for forms (native <dialog>: Esc closes, focus is trapped). The form supplies its own buttons. */
export function FormDialog({ open, title, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  return (
    <dialog ref={ref} className="dialog" onCancel={(e) => { e.preventDefault(); onClose() }} aria-label={title}>
      <h2>{title}</h2>
      {open && children}
    </dialog>
  )
}
