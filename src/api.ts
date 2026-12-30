import { useCallback, useEffect, useRef, useState } from 'react'
import { SUPABASE_KEY, SUPABASE_URL } from '../config.js'

// Las variables de entorno permiten apuntar a otra base de datos para hacer pruebas.
const API = import.meta.env.VITE_SUPABASE_URL ?? SUPABASE_URL
const KEY = import.meta.env.VITE_SUPABASE_KEY ?? SUPABASE_KEY

/** Error con un mensaje pensado para enseñarlo tal cual. */
export class GameError extends Error {}

export async function rpc<T = void>(fn: string, args: object = {}): Promise<T> {
  let res: Response
  const sent = Date.now()
  try {
    res = await fetch(`${API}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: KEY, 'content-type': 'application/json' },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(8000),
    })
  } catch {
    throw new GameError('No hay conexión. Revisa tu wifi o tus datos')
  }
  const text = await res.text()
  let body: any = null
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    throw new GameError('El servidor no responde bien. Inténtalo otra vez')
  }
  if (!res.ok) {
    throw new GameError(body?.code === 'P0001' ? body.message : 'Algo ha fallado. Inténtalo otra vez')
  }
  if (body?.server_now) syncClock(body.server_now, sent, Date.now())
  return body as T
}

/* Reloj del servidor: así la cuenta atrás acaba a la vez en todos los móviles,
   aunque alguno tenga la hora mal. Nos quedamos con la medida de menor latencia. */
let clock = { offset: 0, rtt: Infinity, at: 0 }
function syncClock(server: number, sent: number, received: number) {
  const rtt = received - sent
  if (rtt <= clock.rtt || received - clock.at > 60_000) {
    clock = { offset: server - (sent + rtt / 2), rtt, at: received }
  }
}
export const serverNow = () => Date.now() + clock.offset

/** Vuelve a pintar varias veces por segundo mientras `on`. */
export function useTick(on = true) {
  const [, set] = useState(0)
  useEffect(() => {
    if (!on) return
    const t = setInterval(() => set((n) => n + 1), 200)
    return () => clearInterval(t)
  }, [on])
}

/** Consulta `load` cada segundo. `refresh` la adelanta y descarta respuestas viejas. */
export function usePoll<T>(load: () => Promise<T>, onError?: (e: Error) => void) {
  const [data, setData] = useState<T | null>(null)
  const [offline, setOffline] = useState(false)
  const seq = useRef(0)
  const alive = useRef(true)
  const fns = useRef({ load, onError })
  fns.current = { load, onError }

  const refresh = useCallback(async () => {
    const mine = ++seq.current
    try {
      const d = await fns.current.load()
      if (alive.current && mine === seq.current) {
        setData(d)
        setOffline(false)
      }
    } catch (e) {
      if (alive.current && mine === seq.current) {
        setOffline(true)
        fns.current.onError?.(e as Error)
      }
    }
  }, [])

  useEffect(() => {
    alive.current = true
    let timer: ReturnType<typeof setTimeout>
    const loop = async () => {
      await refresh()
      if (alive.current) timer = setTimeout(loop, 1000)
    }
    loop()
    const wake = () => document.visibilityState === 'visible' && refresh()
    document.addEventListener('visibilitychange', wake)
    return () => {
      alive.current = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [refresh])

  return { data, offline, refresh }
}

/** Consulta el estado de la partida, y además justo cuando se agota cada pregunta. */
export function useGame(load: () => Promise<PlayerState>) {
  const poll = usePoll(load)
  const { data: s, refresh } = poll
  useWakeLock()
  useTick(!!s?.round && !s.results)
  const endsAt = s?.round?.ends_at
  useEffect(() => {
    if (!endsAt) return
    const wait = endsAt - serverNow() + 60
    if (wait < 0) return
    const t = setTimeout(refresh, wait)
    return () => clearTimeout(t)
  }, [endsAt, refresh])
  return poll
}

/** Evita que el móvil apague la pantalla durante la partida. */
export function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined
    let done = false
    const ask = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const l = await navigator.wakeLock?.request('screen')
        if (done) l?.release()
        else lock = l
      } catch {
        /* sin batería o sin permiso: se juega igual */
      }
    }
    ask()
    document.addEventListener('visibilitychange', ask)
    return () => {
      done = true
      lock?.release()
      document.removeEventListener('visibilitychange', ask)
    }
  }, [])
}

export const store = {
  get<T>(key: string): T | null {
    try {
      return JSON.parse(localStorage.getItem(key) ?? 'null')
    } catch {
      return null
    }
  },
  set(key: string, value: unknown) {
    try {
      if (value === null) localStorage.removeItem(key)
      else localStorage.setItem(key, JSON.stringify(value))
    } catch {
      /* modo privado o sin espacio: no pasa nada */
    }
  },
}

export type Option = { id: string; text: string }
export type Home = { title: string; text: string; image: string | null }
export type Ranked = { name: string; points: number; hits: number; place: number; me?: boolean }
export type Session = { id: string; token: string; name: string }

export type PlayerState = {
  gone: boolean
  name: string | null
  /** Jugadores en la partida. */
  players: number
  total: number
  lobby: string[] | null
  round: null | {
    id: number
    number: number
    last: boolean
    text: string
    options: Option[]
    starts_at: number
    ends_at: number
    /** Cuántos han respondido ya. */
    answered: number
    my_option: string | null
    closed: boolean
    reveal: boolean
    correct: string | null
    my_points: number | null
  }
  results: null | { final: boolean; ranking: Ranked[] }
}

export type RoundData = NonNullable<PlayerState['round']>

export type Question = { id: string; text: string; options: Option[]; correct: string; played: boolean }
export type AdminPlayer = Ranked & { id: string; online: boolean; answered: boolean; option?: string | null }
export type AdminState = {
  reveal: boolean
  showing_results: boolean
  question_seconds: number
  finished: number
  launched: number
  questions: Question[]
  players: AdminPlayer[]
  round: null | {
    id: number
    question_id: string
    starts_at: number
    ends_at: number
    counts: Record<string, number>
  }
}

export const DEFAULT_HOME = {
  title: '¿Cuánto conoces a Tere?',
  text: 'Tere cumple 30 y quiere saber quién la conoce de verdad. Acierta y responde rápido: hay premio para quien consiga más puntos.',
}
