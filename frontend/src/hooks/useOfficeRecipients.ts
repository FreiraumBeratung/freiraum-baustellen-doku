import { useEffect, useState } from 'react'
import { api } from '../api/client'

const looseEmailOk = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)

export type OfficeRecipients = {
  officeEmail: string
  extraOfficeEmails: string[]
}

export function useOfficeRecipients(): OfficeRecipients {
  const [officeEmail, setOfficeEmail] = useState('')
  const [extraOfficeEmails, setExtraOfficeEmails] = useState<string[]>([])

  useEffect(() => {
    api<{ officeEmail?: string; extraOfficeEmails?: string[] }>('/api/company-profile')
      .then((p) => {
        const primary = (p.officeEmail ?? '').trim()
        const extras = Array.isArray(p.extraOfficeEmails) ? p.extraOfficeEmails : []
        const seen = new Set(primary ? [primary.toLowerCase()] : [])
        const clean: string[] = []
        for (const raw of extras) {
          const value = String(raw || '').trim()
          if (!looseEmailOk(value)) continue
          const key = value.toLowerCase()
          if (seen.has(key)) continue
          seen.add(key)
          clean.push(value)
        }
        setOfficeEmail(primary)
        setExtraOfficeEmails(clean)
      })
      .catch(() => {
        setOfficeEmail('')
        setExtraOfficeEmails([])
      })
  }, [])

  return { officeEmail, extraOfficeEmails }
}
