import type { ButtonHTMLAttributes, ReactNode } from 'react'

type Variant = 'primary' | 'quiet' | 'ghost'

export function Button({
  variant = 'primary', small, className = '', ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; small?: boolean }) {
  const v = variant === 'primary' ? '' : ` fd-btn--${variant}`
  return <button className={`fd-btn${v}${small ? ' fd-btn--sm' : ''} ${className}`} {...rest} />
}

export const Card = ({ children }: { children: ReactNode }) => <div className="fd-card">{children}</div>
export const Badge = ({ children }: { children: ReactNode }) => <span className="fd-badge">{children}</span>
