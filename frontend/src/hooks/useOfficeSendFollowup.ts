import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

const HOME_AFTER_SEND_MS = 1400

/** Doppelklick-Sperre immer; Home nur wenn die Firma den Haken gesetzt hat. */
export function useOfficeSendFollowup(returnHome: boolean) {
  const nav = useNavigate()
  const inflight = useRef(false)
  const returnHomeRef = useRef(returnHome)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [sentOnce, setSentOnce] = useState(false)
  const [goingHome, setGoingHome] = useState(false)

  returnHomeRef.current = returnHome

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  function beginSend(): boolean {
    if (inflight.current) return false
    inflight.current = true
    return true
  }

  function endSend() {
    inflight.current = false
  }

  function markSent() {
    setSentOnce(true)
    if (!returnHomeRef.current) return
    setGoingHome(true)
    timerRef.current = setTimeout(() => {
      nav('/', { replace: true })
    }, HOME_AFTER_SEND_MS)
  }

  function goHomeNow() {
    if (timerRef.current) clearTimeout(timerRef.current)
    nav('/', { replace: true })
  }

  return { sentOnce, goingHome, beginSend, endSend, markSent, goHomeNow }
}
