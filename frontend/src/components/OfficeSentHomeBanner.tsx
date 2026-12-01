export function OfficeSentHomeBanner({ message }: { message: string }) {
  return (
    <div
      role="status"
      className="rounded-2xl border border-orange-400/30 bg-orange-500/[0.14] px-4 py-5 text-center"
    >
      <p className="text-base font-semibold text-orange-100">
        {message.trim() || 'Ans Büro gesendet.'}
      </p>
      <p className="mt-1.5 text-sm text-zinc-400">Zurück zum Home…</p>
    </div>
  )
}
