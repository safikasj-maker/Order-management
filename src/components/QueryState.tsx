import type { UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { t } from '../i18n'
import { errorMessage } from '../api/errors'
import { Button, Card } from './ui'

type Props<T> = {
  query: UseQueryResult<T>
  /** Return true when the data counts as "nothing to show". */
  isEmpty?: (data: T) => boolean
  emptyText?: string
  emptyAction?: ReactNode
  children: (data: T) => ReactNode
}

/** One place for loading / error / empty states so every list and detail page behaves the same. */
export function QueryState<T>({ query, isEmpty, emptyText, emptyAction, children }: Props<T>) {
  if (query.isPending && query.fetchStatus === 'paused') return <Card><p role="status">{t('common.offlineWaiting')}</p></Card>
  if (query.isPending) return <p className="muted" role="status">{t('common.loading')}</p>
  if (query.isError) {
    return (
      <Card>
        <p role="alert">{errorMessage(query.error)}</p>
        <Button variant="quiet" small onClick={() => query.refetch()}>{t('common.retry')}</Button>
      </Card>
    )
  }
  if (isEmpty?.(query.data)) {
    return <Card><p className="muted">{emptyText ?? t('common.empty')}</p>{emptyAction}</Card>
  }
  return <>{children(query.data)}</>
}
