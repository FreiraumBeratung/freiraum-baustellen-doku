import { Pencil, Power, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  createFleetItem,
  deleteFleetItem,
  listFleet,
  patchFleetItem,
  type FleetItem,
  type FleetKind,
} from '../api/client'
import { BigButton, Card, PageTitle } from '../components/ui'
import { useWriteBlocked } from '../hooks/useWriteBlocked'

const inputClass =
  'mt-1 w-full min-w-0 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-white outline-none focus:border-orange-500'

function kindLabel(kind: FleetKind): string {
  return kind === 'auto' ? 'Auto' : 'Maschine'
}

export function FleetPage() {
  const { writeBlocked } = useWriteBlocked()
  const [rows, setRows] = useState<FleetItem[]>([])
  const [name, setName] = useState('')
  const [kind, setKind] = useState<FleetKind>('maschine')
  const [plate, setPlate] = useState('')
  const [details, setDetails] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [editId, setEditId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editKind, setEditKind] = useState<FleetKind>('maschine')
  const [editPlate, setEditPlate] = useState('')
  const [editDetails, setEditDetails] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  async function load() {
    const r = await listFleet()
    setRows(r.items)
  }

  useEffect(() => {
    load().catch(() => {})
  }, [])

  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim() || writeBlocked) return
    setErr('')
    setMsg('')
    try {
      await createFleetItem({
        name: name.trim(),
        kind,
        plate: plate.trim(),
        details: details.trim(),
      })
      setName('')
      setKind('maschine')
      setPlate('')
      setDetails('')
      setMsg('Gespeichert.')
      window.setTimeout(() => setMsg(''), 3000)
      await load()
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Speichern fehlgeschlagen.')
    }
  }

  function startEdit(item: FleetItem) {
    setConfirmDeleteId(null)
    setEditId(item.id)
    setEditName(item.name)
    setEditKind(item.kind)
    setEditPlate(item.plate || '')
    setEditDetails(item.details || '')
  }

  function cancelEdit() {
    setEditId(null)
  }

  async function saveEdit(item: FleetItem) {
    if (writeBlocked || !editName.trim()) return
    setBusyId(item.id)
    setErr('')
    try {
      await patchFleetItem(item.id, {
        name: editName.trim(),
        kind: editKind,
        plate: editPlate.trim(),
        details: editDetails.trim(),
      })
      cancelEdit()
      await load()
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Speichern fehlgeschlagen.')
    } finally {
      setBusyId(null)
    }
  }

  async function toggleActive(item: FleetItem) {
    if (writeBlocked) return
    setBusyId(item.id)
    try {
      await patchFleetItem(item.id, { active: !item.active })
      await load()
    } finally {
      setBusyId(null)
    }
  }

  async function remove(item: FleetItem) {
    if (writeBlocked) return
    setBusyId(item.id)
    try {
      await deleteFleetItem(item.id)
      setConfirmDeleteId(null)
      await load()
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Löschen fehlgeschlagen.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="overflow-x-hidden">
      <PageTitle
        title="Fuhrpark"
        subtitle="Autos und Maschinen einmal anlegen — im Tagesbericht auf Wunsch übernehmen"
      />

      {msg ? <p className="mb-3 text-sm text-orange-300">{msg}</p> : null}
      {err ? <p className="mb-3 text-sm text-red-400">{err}</p> : null}

      <Card className="mb-4">
        <form onSubmit={(e) => void add(e)} className="space-y-3">
          <label className="block min-w-0">
            <span className="text-sm text-zinc-400">Bezeichnung</span>
            <input
              className={inputClass}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="z. B. Bagger 5t oder Sprinter"
            />
          </label>
          <label className="block min-w-0">
            <span className="text-sm text-zinc-400">Art</span>
            <select
              className={inputClass}
              value={kind}
              onChange={(e) => setKind(e.target.value === 'auto' ? 'auto' : 'maschine')}
            >
              <option value="maschine">Maschine</option>
              <option value="auto">Auto</option>
            </select>
          </label>
          <label className="block min-w-0">
            <span className="text-sm text-zinc-400">
              Kennzeichen <span className="font-normal text-zinc-600">optional</span>
            </span>
            <input
              className={inputClass}
              value={plate}
              onChange={(e) => setPlate(e.target.value)}
              placeholder="z. B. K-AB 1234"
            />
          </label>
          <label className="block min-w-0">
            <span className="text-sm text-zinc-400">
              Notiz <span className="font-normal text-zinc-600">optional</span>
            </span>
            <textarea
              className={`${inputClass} min-h-[4.5rem] resize-y`}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Modell, Baujahr, TÜV — was ihr braucht"
            />
          </label>
          <BigButton type="submit" disabled={writeBlocked || !name.trim()}>
            Zum Fuhrpark hinzufügen
          </BigButton>
        </form>
      </Card>

      <div className="space-y-2">
        {rows.map((item) => (
          <Card key={item.id} className="py-3">
            {editId === item.id ? (
              <div className="space-y-2.5">
                <label className="block min-w-0">
                  <span className="text-xs text-zinc-400">Bezeichnung</span>
                  <input className={inputClass} value={editName} onChange={(e) => setEditName(e.target.value)} />
                </label>
                <label className="block min-w-0">
                  <span className="text-xs text-zinc-400">Art</span>
                  <select
                    className={inputClass}
                    value={editKind}
                    onChange={(e) => setEditKind(e.target.value === 'auto' ? 'auto' : 'maschine')}
                  >
                    <option value="maschine">Maschine</option>
                    <option value="auto">Auto</option>
                  </select>
                </label>
                <label className="block min-w-0">
                  <span className="text-xs text-zinc-400">Kennzeichen</span>
                  <input className={inputClass} value={editPlate} onChange={(e) => setEditPlate(e.target.value)} />
                </label>
                <label className="block min-w-0">
                  <span className="text-xs text-zinc-400">Notiz</span>
                  <textarea
                    className={`${inputClass} min-h-[4rem] resize-y`}
                    value={editDetails}
                    onChange={(e) => setEditDetails(e.target.value)}
                  />
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={writeBlocked || busyId === item.id || !editName.trim()}
                    onClick={() => void saveEdit(item)}
                    className="flex-1 rounded-xl bg-orange-500/90 px-3 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-orange-400 disabled:opacity-40"
                  >
                    {busyId === item.id ? '…' : 'Speichern'}
                  </button>
                  <button
                    type="button"
                    onClick={cancelEdit}
                    className="rounded-xl border border-zinc-600 px-3 py-2.5 text-sm text-zinc-300 transition hover:bg-zinc-800"
                  >
                    Abbrechen
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-white">{item.name}</p>
                    <p className="mt-0.5 text-sm text-zinc-500">
                      {kindLabel(item.kind)}
                      {item.plate ? ` · ${item.plate}` : ''}
                    </p>
                    {item.details ? <p className="mt-1 text-xs text-zinc-500">{item.details}</p> : null}
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-[0.18rem] text-[0.68rem] font-semibold uppercase tracking-[0.08em] ${
                      item.active
                        ? 'bg-emerald-500/[0.12] text-emerald-300/95 ring-1 ring-emerald-400/25'
                        : 'bg-zinc-800 text-zinc-500 ring-1 ring-white/[0.06]'
                    }`}
                  >
                    {item.active ? 'aktiv' : 'inaktiv'}
                  </span>
                </div>

                {confirmDeleteId === item.id ? (
                  <div className="flex items-center gap-2 rounded-xl border border-red-500/35 bg-red-500/[0.08] px-3 py-2">
                    <span className="min-w-0 flex-1 text-[0.78rem] text-red-200/95">Wirklich löschen?</span>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void remove(item)}
                      className="rounded-[0.7rem] bg-red-500/90 px-3 py-1.5 text-[0.74rem] font-semibold text-zinc-950 transition hover:bg-red-400 disabled:opacity-40"
                    >
                      {busyId === item.id ? '…' : 'Löschen'}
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
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={writeBlocked}
                      onClick={() => startEdit(item)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-[0.85rem] bg-black/50 py-[0.5rem] text-[0.74rem] font-medium text-zinc-300 ring-1 ring-white/[0.08] transition hover:bg-black/60 active:scale-[0.99] disabled:opacity-40"
                    >
                      <Pencil strokeWidth={2} className="h-3.5 w-3.5" aria-hidden />
                      Bearbeiten
                    </button>
                    <button
                      type="button"
                      disabled={writeBlocked || busyId === item.id}
                      onClick={() => void toggleActive(item)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-[0.85rem] bg-black/50 py-[0.5rem] text-[0.74rem] font-medium text-zinc-300 ring-1 ring-white/[0.08] transition hover:bg-black/60 active:scale-[0.99] disabled:opacity-40"
                    >
                      <Power strokeWidth={2} className="h-3.5 w-3.5" aria-hidden />
                      {item.active ? 'Deaktivieren' : 'Aktivieren'}
                    </button>
                    <button
                      type="button"
                      disabled={writeBlocked}
                      onClick={() => setConfirmDeleteId(item.id)}
                      aria-label="Eintrag löschen"
                      className="inline-flex items-center justify-center rounded-[0.85rem] bg-black/50 px-3 py-[0.5rem] text-zinc-400 ring-1 ring-white/[0.08] transition hover:bg-red-500/[0.12] hover:text-red-300 hover:ring-red-500/30 active:scale-[0.99] disabled:opacity-40"
                    >
                      <Trash2 strokeWidth={2} className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </div>
                )}
              </div>
            )}
          </Card>
        ))}
        {rows.length === 0 ? <p className="text-center text-sm text-zinc-500">Noch keine Fahrzeuge oder Maschinen.</p> : null}
      </div>
    </div>
  )
}
