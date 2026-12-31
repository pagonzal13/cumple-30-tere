import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { renderSVG } from 'uqr'
import { ArtDefs, Backdrop, Bunting, Shape, ThirtyBalloons, WaitingCandles } from './art'
import { Clock, CountIn, Drumroll, isDrumroll } from './phases'
import { Offline } from './ui'
import { Results } from './Results'
import { rpc, serverNow, store, useGame, type Home, type PlayerState, type RoundData } from './api'

/** La sala proyectada en la tele: sigue la partida sola, sin jugador y sin nada que pulsar. */
export function Screen() {
  const { data: s, offline } = useGame(() => rpc<PlayerState>('get_screen'))
  return (
    <main className="tele">
      <ArtDefs /><Backdrop /><Offline show={offline} />
      {!s ? <div className="middle"><h1>Conectando…</h1></div>
        : s.results ? <FinalBoard key={String(s.results.final)} results={s.results} />
        : !s.round ? <Lobby names={s.lobby ?? []} />
        : <Round s={s} round={s.round} />}
      <FullScreen always={!s?.round} />
    </main>
  )
}

function Lobby({ names }: { names: string[] }) {
  // La foto de Tere, la misma de la portada. Se repasa cada minuto por si la cambia con la tele puesta.
  const [home, setHome] = useState<Home | null>(() => store.get('portada'))
  useEffect(() => {
    const load = () => rpc<Home>('get_home').then((h) => { setHome(h); store.set('portada', h) }, () => {})
    load()
    const t = setInterval(load, 60_000)
    return () => clearInterval(t)
  }, [])
  const qr = useMemo(() => renderSVG(location.origin, { border: 2 }), [])
  return (
    <div className="tele-lobby">
      <div className="invite">
        <div className="qr" role="img" aria-label="Código QR para entrar a jugar" dangerouslySetInnerHTML={{ __html: qr }} />
        <p>Apunta con la cámara o entra en<b>{location.host}</b></p>
      </div>
      <div className="crowd">
        {names.length <= 8 && <Bunting />}
        {home?.image ? <img className="photo" src={home.image} alt="" /> : home && names.length <= 16 && <ThirtyBalloons />}
        <h1>{names.length === 0 ? '¿Quién se apunta?' : `En la sala (${names.length})`}</h1>
        <ul className={'chips' + (names.length > 8 ? ' many' : '')}>{names.map((n) => <li key={n}>{n}</li>)}</ul>
      </div>
    </div>
  )
}

function Round({ s, round }: { s: PlayerState; round: RoundData }) {
  const now = serverNow()
  if (now < round.starts_at) return <CountIn round={round} total={s.total} />
  const running = now < round.ends_at
  if (!running && !round.closed) return <div className="middle"><h1>¡Tiempo!</h1></div>
  if (isDrumroll(round)) return <Drumroll />
  if (!running && !round.reveal) {
    return (
      <div className="middle">
        <WaitingCandles />
        <h1>¡Tiempo!</h1>
        <p className="lead">La siguiente pregunta saldrá enseguida.</p>
      </div>
    )
  }
  const longest = Math.max(...round.options.map((o) => o.text.length))
  return (
    <div className="tele-question">
      <div className="top">
        <p className="kicker">Pregunta {round.number} de {s.total}</p>
        <p className="kicker">{round.answered} de {s.players} han respondido</p>
      </div>
      {running ? <Clock round={round} /> : <p className="verdict hit" role="status">La respuesta correcta es…</p>}
      <h1 className={round.text.length > 160 ? 'longer' : round.text.length > 80 ? 'long' : ''}>{round.text}</h1>
      <div className={'answers' + (longest > 45 ? ' long' : '') + (round.options.length > 4 ? ' six' : '')}>
        {round.options.map((o, i) => (
          <div key={o.id} className={`answer c${i}` + (running ? '' : o.id === round.correct ? ' right' : ' wrong')}>
            <Shape i={i} /><span>{o.text}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

/** En la tele nadie puede bajar con el dedo: el ranking se reparte en columnas para que quepa entero. */
function FinalBoard({ results }: { results: NonNullable<PlayerState['results']> }) {
  const n = results.ranking.length
  const columns = n <= 10 ? 1 : n <= 40 ? 2 : 3
  const rows = Math.max(8, Math.ceil(n / columns))
  return (
    <div className={`tele-results cols${columns}`} style={{ '--rows': rows } as CSSProperties}>
      <Results {...results} />
    </div>
  )
}

/** Fuera de la sala de espera sólo asoma al mover el ratón, para no tapar las respuestas. */
function FullScreen({ always }: { always: boolean }) {
  const [moved, setMoved] = useState(false)
  const [full, setFull] = useState(!!document.fullscreenElement)
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>
    const on = () => {
      setMoved(true)
      clearTimeout(t)
      t = setTimeout(() => setMoved(false), 3000)
    }
    addEventListener('mousemove', on)
    return () => {
      clearTimeout(t)
      removeEventListener('mousemove', on)
    }
  }, [])
  if (full || !(always || moved) || !document.fullscreenEnabled) return null
  return <button className="btn line fullscreen" onClick={() => document.documentElement.requestFullscreen().catch(() => {})}>Pantalla completa</button>
}
