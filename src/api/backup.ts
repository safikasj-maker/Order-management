import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { backupSheets, fileStamp, type Backup } from '../lib/backup'
import { supabase } from '../lib/supabase'
import type { Tables } from '../types/database'
import { unwrap } from './client'

export const useLastBackup = () => useQuery({
  queryKey: ['backup', 'last'],
  queryFn: async () => unwrap(await supabase.from('backup_log').select('created_at').order('created_at', { ascending: false }).limit(1))[0]?.created_at ?? null,
})

const readAll = async () => unwrap(await supabase.rpc('export_all')) as unknown as Backup

function save(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/** 'restore' is the file the app can be rebuilt from, so only that one counts as a backup. */
export function useDownloadBackup() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (kind: 'restore' | 'spreadsheet') => {
      const data = await readAll()
      if (kind === 'restore') {
        save(new Blob([JSON.stringify(data)], { type: 'application/json' }), `${fileStamp()}.json`)
        unwrap(await supabase.from('backup_log').insert({}))
      } else {
        // Loaded only when someone exports, to keep it out of the main bundle.
        const { default: writeXlsxFile } = await import('write-excel-file/browser')
        await writeXlsxFile(backupSheets(data)).toFile(`${fileStamp()}.xlsx`)
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['backup'] }),
  })
}

export type ClientError = Tables<'client_errors'> & { profiles: { name: string } | null }

export const useClientErrors = () => useQuery({
  queryKey: ['client-errors'],
  queryFn: async () => unwrap(await supabase.from('client_errors').select('*, profiles(name)').order('created_at', { ascending: false }).limit(50)) as unknown as ClientError[],
})
