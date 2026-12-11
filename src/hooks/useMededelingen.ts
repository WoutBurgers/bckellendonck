import { useEffect, useState } from 'react'
import { api } from '../lib/api'

export interface AnnouncementFile {
  id: string
  name: string
  size: number
  kind: 'image' | 'file'
  url: string
}

export interface Announcement {
  id: string
  title: string
  /** Already cleaned by the server: only simple formatting remains. */
  html: string
  createdAt: string
  updatedAt: string | null
  attachments: AnnouncementFile[]
}

type State = { status: 'loading' } | { status: 'error' } | { status: 'ready'; items: Announcement[] }

/** Loads the announcements, newest first. */
export function useMededelingen(): State & { retry: () => void } {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    api<{ items: Announcement[] }>('/api/mededelingen', { signal: controller.signal })
      .then(({ items }) => setState({ status: 'ready', items }))
      .catch((err: Error) => {
        if (err.name !== 'AbortError') setState({ status: 'error' })
      })
    return () => controller.abort()
  }, [attempt])

  return {
    ...state,
    retry: () => {
      setState({ status: 'loading' })
      setAttempt((n) => n + 1)
    },
  }
}
