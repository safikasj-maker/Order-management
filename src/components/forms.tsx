import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'
import { useId } from 'react'

type FieldShellProps = { label: string; error?: string; hint?: string; children: (id: string, describedBy?: string) => ReactNode }

/** Label + control + hint/error, wired for accessibility. Works with react-hook-form's register(). */
export function FieldShell({ label, error, hint, children }: FieldShellProps) {
  const id = useId()
  const msgId = error || hint ? `${id}-msg` : undefined
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id, msgId)}
      {error ? <span id={msgId} role="alert" className="field__error">{error}</span>
        : hint ? <span id={msgId} className="muted field__hint">{hint}</span> : null}
    </div>
  )
}

type Common = { label: string; error?: string; hint?: string }

export function TextField({ label, error, hint, ...rest }: Common & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <FieldShell label={label} error={error} hint={hint}>
      {(id, d) => (
        <div className="fd-input" data-invalid={!!error || undefined}>
          <input id={id} aria-invalid={!!error} aria-describedby={d} {...rest} />
        </div>
      )}
    </FieldShell>
  )
}

/** Amount input showing the currency prefix; the form value stays a string until parsed with parseMoney(). */
export function MoneyField({ label, error, hint, ...rest }: Common & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <FieldShell label={label} error={error} hint={hint}>
      {(id, d) => (
        <div className="fd-input" data-invalid={!!error || undefined}>
          <span aria-hidden="true">RM</span>
          <input id={id} inputMode="decimal" aria-invalid={!!error} aria-describedby={d} {...rest} />
        </div>
      )}
    </FieldShell>
  )
}

export function SelectField({ label, error, hint, children, ...rest }: Common & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <FieldShell label={label} error={error} hint={hint}>
      {(id, d) => (
        <div className="fd-input" data-invalid={!!error || undefined}>
          <select id={id} aria-invalid={!!error} aria-describedby={d} {...rest}>{children}</select>
        </div>
      )}
    </FieldShell>
  )
}

export function TextAreaField({ label, error, hint, ...rest }: Common & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <FieldShell label={label} error={error} hint={hint}>
      {(id, d) => (
        <textarea className="fd-textarea" id={id} aria-invalid={!!error} aria-describedby={d} {...rest} />
      )}
    </FieldShell>
  )
}
