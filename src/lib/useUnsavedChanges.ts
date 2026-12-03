import { useEffect } from 'react'

/**
 * Warn before the tab is closed or reloaded while a form has unsaved changes.
 * (Blocking in-app navigation needs a data router; that is added with the order wizard.)
 */
export function useUnsavedChangesWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])
}
