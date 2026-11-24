import { cloneElement, isValidElement, useEffect, useState, type MouseEvent, type ReactElement } from 'react'
import { useOfficeRecipients } from '../hooks/useOfficeRecipients'
import { BigButton } from './ui'

type OfficeSendPickerProps = {
  disabled?: boolean
  onSend: (toEmails?: string[]) => void
  children: ReactElement<{ onClick?: (e: MouseEvent<HTMLElement>) => void; disabled?: boolean }>
}

export function OfficeSendPicker({ disabled, onSend, children }: OfficeSendPickerProps) {
  const { officeEmail, extraOfficeEmails } = useOfficeRecipients()
  const hasExtras = extraOfficeEmails.length > 0
  const allRecipients = officeEmail ? [officeEmail, ...extraOfficeEmails] : extraOfficeEmails
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState<string[]>([])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  function openPicker() {
    setSelected(officeEmail ? [officeEmail] : [])
    setOpen(true)
  }

  function toggle(addr: string) {
    setSelected((cur) => (cur.includes(addr) ? cur.filter((x) => x !== addr) : [...cur, addr]))
  }

  const child = isValidElement(children) ? children : null
  const trigger = child
    ? cloneElement(child, {
        disabled: Boolean(disabled || child.props.disabled),
        onClick: (e: MouseEvent<HTMLElement>) => {
          if (disabled || child.props.disabled) return
          if (!hasExtras) {
            onSend(undefined)
            return
          }
          e.preventDefault()
          e.stopPropagation()
          openPicker()
        },
      })
    : null

  return (
    <>
      {trigger}
      {open ? (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/70 p-4 sm:items-center">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Empfänger wählen"
            className="w-full max-w-md rounded-[1.35rem] border border-white/[0.08] bg-zinc-950 p-5 shadow-2xl ring-1 ring-white/[0.06]"
          >
            <p className="text-sm font-semibold text-white">An wen senden?</p>
            <p className="mt-1 text-xs leading-relaxed text-zinc-500">
              Jede Adresse bekommt eine eigene Mail. Niemand sieht die anderen Empfänger.
            </p>
            <ul className="mt-4 space-y-2">
              {allRecipients.map((addr) => {
                const checked = selected.includes(addr)
                const isPrimary = addr === officeEmail
                return (
                  <li key={addr}>
                    <button
                      type="button"
                      onClick={() => toggle(addr)}
                      className="flex min-h-11 w-full items-center gap-3 rounded-2xl bg-white/[0.05] px-3 py-2 text-left ring-1 ring-white/[0.08]"
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md ring-1 ${
                          checked ? 'bg-orange-500 text-zinc-950 ring-orange-400' : 'bg-black/40 ring-white/[0.14]'
                        }`}
                        aria-hidden
                      >
                        {checked ? '✓' : ''}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-white">{addr}</span>
                        {isPrimary ? (
                          <span className="text-[0.7rem] text-zinc-500">Büro-Mail</span>
                        ) : null}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setSelected(allRecipients)}
                className="text-sm font-medium text-orange-400 hover:underline"
              >
                Alle auswählen
              </button>
              <BigButton
                type="button"
                disabled={selected.length === 0}
                onClick={() => {
                  const chosen = [...selected]
                  setOpen(false)
                  onSend(chosen)
                }}
              >
                Senden
              </BigButton>
              <BigButton variant="secondary" type="button" onClick={() => setOpen(false)}>
                Abbrechen
              </BigButton>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
