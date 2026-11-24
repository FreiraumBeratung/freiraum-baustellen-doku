import { Download, Layers, RotateCcw, Send, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, downloadExport, officeSendOptions } from '../api/client'
import { OfficeSendPicker } from '../components/OfficeSendPicker'
import { BigButton, Card, PageTitle, Switch } from '../components/ui'
import { useWriteBlocked } from '../hooks/useWriteBlocked'
import { formatDateDe, toIsoDateInput } from '../utils/formatDateDe'

type Project = {
  id: string
  name: string
  customer: string
  address: string
  /** PLZ und Ort — optional, additiv */
  city?: string
  contactPerson: string
  note: string
  status: 'aktiv' | 'pausiert' | 'abgeschlossen'
  currentRunId?: string | null
  runStartedAt?: string | null
  lastClosedRunId?: string | null
  recurringCustomer?: boolean
  recurringNextDate?: string
}

const dateInputClass =
  'mt-1 w-full min-w-0 rounded-[1rem] border border-white/[0.1] bg-black/55 px-3 py-[0.65rem] text-white outline-none ring-1 ring-transparent focus:border-orange-500/47 focus:ring-orange-500/42 [color-scheme:dark]'

function formatDateTimeDe(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

const statusLabel: Record<Project['status'], string> = {
  aktiv: 'Aktiv',
  pausiert: 'Pausiert',
  abgeschlossen: 'Abgeschlossen',
}

const statusTone: Record<Project['status'], string> = {
  aktiv:
    'border border-orange-400/45 bg-orange-500/[0.1] text-orange-300/95 shadow-[0_0_22px_-14px_rgba(249,115,22,0.38)]',
  pausiert: 'border border-amber-500/44 bg-amber-500/[0.09] text-amber-200/95',
  abgeschlossen: 'border border-zinc-600/75 bg-zinc-800/90 text-zinc-400',
}

export function ProjectsPage() {
  const { writeBlocked } = useWriteBlocked()
  const [rows, setRows] = useState<Project[]>([])
  const [name, setName] = useState('')
  const [customer, setCustomer] = useState('')
  const [address, setAddress] = useState('')
  const [city, setCity] = useState('')
  const [contactPerson, setContactPerson] = useState('')
  const [note, setNote] = useState('')
  const [recurring, setRecurring] = useState(false)
  const [recurringNextDate, setRecurringNextDate] = useState('')
  const [busyRunId, setBusyRunId] = useState<string | null>(null)
  const [runMsg, setRunMsg] = useState<Record<string, string>>({})
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  async function load() {
    const r = await api<{ projects: Project[] }>('/api/projects')
    setRows(r.projects)
  }

  useEffect(() => {
    load().catch(() => {})
  }, [])

  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim() || writeBlocked) return
    await api<Project>('/api/projects', {
      method: 'POST',
      body: JSON.stringify({
        name: name.trim(),
        customer,
        address,
        city,
        contactPerson,
        note,
        status: 'aktiv',
        recurringCustomer: recurring,
        recurringNextDate: recurring ? recurringNextDate : '',
      }),
    })
    setName('')
    setCustomer('')
    setAddress('')
    setCity('')
    setContactPerson('')
    setNote('')
    setRecurring(false)
    setRecurringNextDate('')
    load()
  }

  async function patchRecurring(
    p: Project,
    next: { recurringCustomer?: boolean; recurringNextDate?: string },
  ) {
    if (writeBlocked) return
    setBusyRunId(p.id)
    try {
      await api(`/api/projects/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify(next),
      })
      await load()
    } finally {
      setBusyRunId(null)
    }
  }

  async function cycleStatus(p: Project) {
    if (writeBlocked) return
    const order: Project['status'][] = ['aktiv', 'pausiert', 'abgeschlossen']
    const idx = order.indexOf(p.status)
    const next = order[(idx + 1) % order.length]
    await api(`/api/projects/${p.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: next }),
    })
    load()
  }

  async function closeRun(p: Project) {
    if (writeBlocked) return
    setBusyRunId(p.id)
    setRunMsg((m) => ({ ...m, [p.id]: '' }))
    try {
      await api(`/api/projects/${p.id}/close-run`, { method: 'POST' })
      setRunMsg((m) => ({ ...m, [p.id]: 'Baustelle abgeschlossen — Gesamtbericht ist bereit.' }))
      await load()
    } catch {
      setRunMsg((m) => ({ ...m, [p.id]: 'Abschließen fehlgeschlagen.' }))
    } finally {
      setBusyRunId(null)
    }
  }

  async function downloadCollective(p: Project, kind: 'pdf' | 'word') {
    setBusyRunId(p.id)
    setRunMsg((m) => ({ ...m, [p.id]: '' }))
    try {
      await downloadExport(`/api/projects/${p.id}/collective-report/export/${kind}`)
    } catch {
      setRunMsg((m) => ({ ...m, [p.id]: 'Gesamtbericht konnte nicht erstellt werden.' }))
    } finally {
      setBusyRunId(null)
    }
  }

  async function sendCollective(p: Project, toEmails?: string[]) {
    if (writeBlocked) return
    setBusyRunId(p.id)
    setRunMsg((m) => ({ ...m, [p.id]: '' }))
    try {
      const res = await api<{ ok: boolean; message: string }>(
        `/api/projects/${p.id}/collective-report/send-office`,
        officeSendOptions(toEmails),
      )
      setRunMsg((m) => ({ ...m, [p.id]: res.message?.trim() || 'Gesamtbericht ans Büro gesendet.' }))
    } catch (ex) {
      const msg = ex instanceof Error ? ex.message : ''
      setRunMsg((m) => ({ ...m, [p.id]: msg || 'Gesamtbericht konnte nicht gesendet werden.' }))
    } finally {
      setBusyRunId(null)
    }
  }

  async function reactivate(p: Project) {
    if (writeBlocked) return
    setBusyRunId(p.id)
    try {
      await api(`/api/projects/${p.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'aktiv' }) })
      await load()
    } finally {
      setBusyRunId(null)
    }
  }

  async function deleteProject(p: Project) {
    if (writeBlocked) return
    setBusyRunId(p.id)
    setRunMsg((m) => ({ ...m, [p.id]: '' }))
    try {
      await api(`/api/projects/${p.id}`, { method: 'DELETE' })
      setConfirmDeleteId(null)
      await load()
    } catch {
      setRunMsg((m) => ({ ...m, [p.id]: 'Löschen fehlgeschlagen.' }))
    } finally {
      setBusyRunId(null)
    }
  }

  return (
    <div className="overflow-x-hidden">
      <PageTitle title="Baustellen" subtitle="Aktive Projekte erscheinen im Tagesbericht" />

      <Card className="mb-8 border-transparent bg-black/44 py-10 shadow-none ring-1 ring-white/[0.08]">
        <form onSubmit={add} className="space-y-2.5">
          <label className="block min-w-0">
            <span className="text-xs tracking-wide text-zinc-400">Baustellenname</span>
            <input
              className="mt-1 w-full min-w-0 rounded-[1rem] border border-white/[0.1] bg-black/55 px-3 py-[0.65rem] text-white outline-none ring-1 ring-transparent focus:border-orange-500/47 focus:ring-orange-500/42"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </label>
          <label className="block min-w-0">
            <span className="text-xs tracking-wide text-zinc-400">Kunde</span>
            <input
              className="mt-1 w-full min-w-0 rounded-[1rem] border border-white/[0.1] bg-black/55 px-3 py-[0.65rem] text-white outline-none ring-1 ring-transparent focus:border-orange-500/47 focus:ring-orange-500/42"
              value={customer}
              onChange={(e) => setCustomer(e.target.value)}
            />
          </label>
          <label className="block min-w-0">
            <span className="text-xs tracking-wide text-zinc-400">Adresse</span>
            <input
              className="mt-1 w-full min-w-0 rounded-[1rem] border border-white/[0.1] bg-black/55 px-3 py-[0.65rem] text-white outline-none ring-1 ring-transparent focus:border-orange-500/47 focus:ring-orange-500/42"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </label>
          <label className="block min-w-0">
            <span className="text-xs tracking-wide text-zinc-400">PLZ und Ort</span>
            <input
              className="mt-1 w-full min-w-0 rounded-[1rem] border border-white/[0.1] bg-black/55 px-3 py-[0.65rem] text-white outline-none ring-1 ring-transparent focus:border-orange-500/47 focus:ring-orange-500/42"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              autoComplete="address-level2"
            />
          </label>
          <label className="block min-w-0">
            <span className="text-xs tracking-wide text-zinc-400">Ansprechpartner vor Ort</span>
            <input
              className="mt-1 w-full min-w-0 rounded-[1rem] border border-white/[0.1] bg-black/55 px-3 py-[0.65rem] text-white outline-none ring-1 ring-transparent focus:border-orange-500/47 focus:ring-orange-500/42"
              value={contactPerson}
              onChange={(e) => setContactPerson(e.target.value)}
            />
          </label>
          <label className="block min-w-0">
            <span className="text-xs tracking-wide text-zinc-400">Notiz</span>
            <textarea
              className="mt-1 min-h-[72px] w-full min-w-0 rounded-[1rem] border border-white/[0.1] bg-black/55 px-3 py-2 text-white outline-none ring-1 ring-transparent focus:border-orange-500/47 focus:ring-orange-500/42"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <div className="rounded-2xl border border-white/[0.06] bg-black/30 px-3 py-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="text-sm text-zinc-300">Dauerkunde</span>
                <p className="mt-0.5 text-[0.72rem] leading-snug text-zinc-600">
                  Wiederkehrender Auftrag — nächster Termin nur merken, kein To-do.
                </p>
              </div>
              <Switch
                checked={recurring}
                onChange={(next) => {
                  setRecurring(next)
                  if (!next) setRecurringNextDate('')
                }}
                disabled={writeBlocked}
                label="Dauerkunde"
              />
            </div>
            {recurring ? (
              <label className="mt-3 block min-w-0">
                <span className="text-xs tracking-wide text-zinc-400">Nächster Termin</span>
                <input
                  type="date"
                  lang="de-DE"
                  className={dateInputClass}
                  value={recurringNextDate}
                  onChange={(e) => setRecurringNextDate(e.target.value)}
                />
              </label>
            ) : null}
          </div>
          <BigButton type="submit" disabled={writeBlocked}>Baustelle anlegen</BigButton>
        </form>
      </Card>

      <div className="space-y-4">
        {rows.map((p) => (
          <Card key={p.id} className="border-transparent bg-black/38 py-[1.15rem] shadow-none ring-1 ring-white/[0.06] backdrop-blur-sm">
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-[1.05rem] font-semibold text-white">{p.name}</h3>
                    <span className={`inline-flex items-center rounded-full px-2.5 py-[0.22rem] text-[9px] font-semibold uppercase tracking-[0.14em] ${statusTone[p.status]}`}>
                      {statusLabel[p.status]}
                    </span>
                    {p.recurringCustomer ? (
                      <span className="inline-flex items-center rounded-full border border-orange-400/35 bg-orange-500/[0.08] px-2.5 py-[0.22rem] text-[9px] font-semibold uppercase tracking-[0.14em] text-orange-200/90">
                        Dauerkunde
                      </span>
                    ) : null}
                  </div>
                  {p.customer ? <div className="mt-1.5 text-sm text-zinc-400">{p.customer}</div> : null}
                  {p.contactPerson ? (
                    <div className="text-xs tracking-wide text-zinc-600">{p.contactPerson}</div>
                  ) : null}
                  {p.address ? <div className="text-xs text-zinc-500">{p.address}</div> : null}
                  {p.city ? <div className="text-xs text-zinc-500">{p.city}</div> : null}
                </div>
              </div>

              {p.note ? (
                <p className="rounded-[1rem] bg-black/52 px-[0.875rem] py-[0.625rem] text-[0.805rem] text-zinc-300 ring-1 ring-white/[0.06]">{p.note}</p>
              ) : null}

              <div className="rounded-2xl border border-white/[0.06] bg-black/30 px-3 py-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="text-sm text-zinc-300">Dauerkunde</span>
                    {p.recurringCustomer && p.recurringNextDate ? (
                      <p className="mt-0.5 text-[0.72rem] leading-snug text-zinc-500">
                        Nächster Termin · {formatDateDe(p.recurringNextDate)}
                      </p>
                    ) : (
                      <p className="mt-0.5 text-[0.72rem] leading-snug text-zinc-600">
                        Wiederkehrender Auftrag merken
                      </p>
                    )}
                  </div>
                  <Switch
                    checked={Boolean(p.recurringCustomer)}
                    onChange={(next) =>
                      patchRecurring(
                        p,
                        next
                          ? { recurringCustomer: true }
                          : { recurringCustomer: false, recurringNextDate: '' },
                      )
                    }
                    disabled={writeBlocked || busyRunId === p.id}
                    label={`Dauerkunde ${p.name}`}
                  />
                </div>
                {p.recurringCustomer ? (
                  <label className="mt-3 block min-w-0">
                    <span className="text-xs tracking-wide text-zinc-400">Nächster Termin</span>
                    <input
                      type="date"
                      lang="de-DE"
                      className={`${dateInputClass} disabled:opacity-50`}
                      value={toIsoDateInput(p.recurringNextDate || '')}
                      disabled={writeBlocked || busyRunId === p.id}
                      onChange={(e) => {
                        const next = e.target.value
                        if (!next) {
                          patchRecurring(p, { recurringNextDate: '' })
                          return
                        }
                        patchRecurring(p, { recurringNextDate: next })
                      }}
                    />
                  </label>
                ) : null}
              </div>

              {confirmDeleteId === p.id ? (
                <div className="mt-2 flex items-center gap-2 rounded-[1rem] border border-red-500/35 bg-red-500/[0.08] px-3 py-2.5">
                  <span className="min-w-0 flex-1 text-[0.78rem] text-red-200/95">Baustelle wirklich löschen?</span>
                  <button
                    type="button"
                    disabled={busyRunId === p.id}
                    onClick={() => deleteProject(p)}
                    className="rounded-[0.7rem] bg-red-500/90 px-3 py-1.5 text-[0.74rem] font-semibold text-zinc-950 transition hover:bg-red-400 disabled:opacity-40"
                  >
                    {busyRunId === p.id ? '…' : 'Löschen'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="rounded-[0.7rem] bg-black/45 px-3 py-1.5 text-[0.74rem] font-medium text-zinc-300 ring-1 ring-white/[0.1] transition hover:bg-black/60"
                  >
                    Abbrechen
                  </button>
                </div>
              ) : (
                <div className="mt-2 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={writeBlocked}
                    onClick={() => cycleStatus(p)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-[0.85rem] bg-black/50 py-[0.5rem] text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-orange-400/95 ring-1 ring-white/[0.08] transition hover:bg-black/60 active:scale-[0.99] disabled:opacity-40"
                  >
                    <RotateCcw strokeWidth={2} className="h-3.5 w-3.5 opacity-95" aria-hidden />
                    Status ändern
                  </button>
                  <button
                    type="button"
                    disabled={writeBlocked}
                    onClick={() => setConfirmDeleteId(p.id)}
                    aria-label="Baustelle löschen"
                    className="inline-flex items-center justify-center gap-1.5 rounded-[0.85rem] bg-black/50 px-3 py-[0.5rem] text-[0.72rem] font-medium text-zinc-400 ring-1 ring-white/[0.08] transition hover:bg-red-500/[0.12] hover:text-red-300 hover:ring-red-500/30 active:scale-[0.99] disabled:opacity-40"
                  >
                    <Trash2 strokeWidth={2} className="h-3.5 w-3.5" aria-hidden />
                    Löschen
                  </button>
                </div>
              )}

              {p.currentRunId || p.lastClosedRunId ? (
                <div className="mt-1 rounded-[1rem] border border-orange-400/25 bg-orange-500/[0.06] px-3 py-2.5">
                  <div className="flex items-center gap-2 text-[0.74rem] font-semibold uppercase tracking-[0.1em] text-orange-300/95">
                    <Layers strokeWidth={2} className="h-3.5 w-3.5" aria-hidden />
                    Folgebericht
                  </div>
                  {p.currentRunId ? (
                    <p className="mt-1.5 text-[0.8rem] text-zinc-400">
                      Läuft{p.runStartedAt ? ` seit ${formatDateTimeDe(p.runStartedAt)}` : ''} — neue Tagesberichte
                      werden gesammelt.
                    </p>
                  ) : (
                    <p className="mt-1.5 text-[0.8rem] text-zinc-400">
                      Durchlauf abgeschlossen — Gesamtbericht verfügbar.
                    </p>
                  )}

                  {p.currentRunId ? (
                    <button
                      type="button"
                      disabled={writeBlocked || busyRunId === p.id}
                      onClick={() => closeRun(p)}
                      className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-[0.9rem] bg-orange-500/90 py-[0.55rem] text-[0.76rem] font-semibold text-zinc-950 transition hover:bg-orange-400 active:scale-[0.99] disabled:opacity-40"
                    >
                      {busyRunId === p.id ? '…' : 'Baustelle abschließen & Gesamtbericht'}
                    </button>
                  ) : null}

                  <OfficeSendPicker
                    disabled={writeBlocked || busyRunId === p.id}
                    onSend={(emails) => void sendCollective(p, emails)}
                  >
                    <button
                      type="button"
                      disabled={writeBlocked || busyRunId === p.id}
                      className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-[0.9rem] bg-black/55 py-[0.55rem] text-[0.76rem] font-semibold text-orange-300/95 ring-1 ring-orange-400/30 transition hover:bg-black/65 active:scale-[0.99] disabled:opacity-40"
                    >
                      <Send strokeWidth={2} className="h-4 w-4" aria-hidden />
                      Gesamtbericht ans Büro senden
                    </button>
                  </OfficeSendPicker>

                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={busyRunId === p.id}
                      onClick={() => downloadCollective(p, 'pdf')}
                      className="inline-flex items-center justify-center gap-1.5 rounded-[0.9rem] bg-black/50 py-[0.6rem] text-[0.76rem] font-semibold text-zinc-200 ring-1 ring-white/[0.08] transition hover:bg-black/60 active:scale-[0.99] disabled:opacity-40"
                    >
                      <Download strokeWidth={2} className="h-3.5 w-3.5" aria-hidden />
                      PDF
                    </button>
                    <button
                      type="button"
                      disabled={busyRunId === p.id}
                      onClick={() => downloadCollective(p, 'word')}
                      className="inline-flex items-center justify-center gap-1.5 rounded-[0.9rem] bg-black/50 py-[0.6rem] text-[0.76rem] font-semibold text-zinc-200 ring-1 ring-white/[0.08] transition hover:bg-black/60 active:scale-[0.99] disabled:opacity-40"
                    >
                      <Download strokeWidth={2} className="h-3.5 w-3.5" aria-hidden />
                      Word
                    </button>
                  </div>
                  {runMsg[p.id] ? (
                    <p className="mt-2 text-[0.78rem] text-zinc-300">{runMsg[p.id]}</p>
                  ) : null}
                </div>
              ) : null}

              {p.status === 'abgeschlossen' ? (
                <button
                  type="button"
                  disabled={writeBlocked || busyRunId === p.id}
                  onClick={() => reactivate(p)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-[1rem] bg-black/50 py-[0.55rem] text-[0.74rem] font-semibold uppercase tracking-[0.1em] text-emerald-300/95 ring-1 ring-emerald-400/25 transition hover:bg-black/60 active:scale-[0.99] disabled:opacity-40"
                >
                  <RotateCcw strokeWidth={2} className="h-4 w-4" aria-hidden />
                  Baustelle reaktivieren
                </button>
              ) : null}
            </div>
          </Card>
        ))}
        {rows.length === 0 ? <p className="text-center text-sm text-zinc-500">Noch keine Baustellen.</p> : null}
      </div>
    </div>
  )
}
