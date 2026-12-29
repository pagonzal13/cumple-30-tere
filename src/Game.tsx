import { useEffect, useState } from 'react'
import { ArtDefs, Backdrop, Shape, ThirtyBalloons, WaitingCandles } from './art'
import { Modal, Offline } from './ui'
import { Results } from './Results'
import { rpc, serverNow, usePoll, useTick, useWakeLock, type PlayerState, type Session } from './api'

const REVEAL_BEFORE_DRUMROLL = 10_000

export function Game({ session, onLeave }: { session: Session; onLeave: (message?: string) => void }) {
  const auth = { p_player: session.id, p_token: session.token }
  const { data: s, offline, refresh } = usePoll(() => rpc<PlayerState>('get_state', auth))
  useWakeLock()
  useTick(!!s?.round && !s.results)

  useEffect(() => {
    if (s?.gone) onLeave('La sala se ha reiniciado. Vuelve a entrar para jugar.')
  }, [s?.gone])

  // En cuanto se agota el tiempo preguntamos, sin esperar al siguiente sondeo.
  const endsAt = s?.round?.ends_at
  useEffect(() => {
    if (!endsAt) return
    const wait = endsAt - serverNow() + 60
    if (wait < 0) return
    const t = setTimeout(refresh, wait)
    return () => clearTimeout(t)
  }, [endsAt, refresh])

  return (
    <main className="screen game">
      <ArtDefs /><Backdrop /><Offline show={offline} />
      {!s || s.gone ? <p className="lead middle">Entrando en la sala…</p>
        : s.results ? <Results {...s.results} key={String(s.results.final)} />
        : !s.round ? <Lobby s={s} onRename={async () => {
            try { await rpc('leave_game', auth); onLeave() } catch { refresh() }
          }} />
        : <Round key={s.round.id} s={s} round={s.round} auth={auth} refresh={refresh} />}
    </main>
  )
}

function Lobby({ s, onRename }: { s: PlayerState; onRename: () => void }) {
  const names = s.lobby ?? []
  return (
    <div className="lobby">
      <ThirtyBalloons />
      <h1>¡Estás dentro, {s.name}!</h1>
      <p className="lead">No cierres esta pantalla. La primera pregunta saldrá cuando Tere empiece.</p>
      <h2>En la sala ({names.length})</h2>
      <ul className="chips">{names.map((n) => <li key={n} className={n === s.name ? 'me' : ''}>{n}</li>)}</ul>
      <button className="btn quiet" onClick={onRename}>Cambiar mi nombre</button>
    </div>
  )
}

type RoundData = NonNullable<PlayerState['round']>

function Round({ s, round, auth, refresh }: {
  s: PlayerState; round: RoundData; auth: object; refresh: () => Promise<void>
}) {
  const [picked, setPicked] = useState<string | null>(null)
  const [sent, setSent] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  const now = serverNow()
  const answer = round.my_option ?? sent
  const answered = round.options.findIndex((o) => o.id === answer)
  const progress = <p className="kicker">Pregunta {round.number} de {s.total}</p>

  if (now < round.starts_at) {
    return (
      <div className="middle">
        {progress}
        <h1>¡Preparados!</h1>
        <p className="countin" key={Math.ceil((round.starts_at - now) / 1000)}>{Math.ceil((round.starts_at - now) / 1000)}</p>
      </div>
    )
  }

  if (now < round.ends_at) {
    const left = Math.ceil((round.ends_at - now) / 1000)
    const share = (round.ends_at - now) / (round.ends_at - round.starts_at)
    const clock = (
      <div className={'clock' + (left <= 5 ? ' hurry' : '')} role="timer" aria-label={`Quedan ${left} segundos`}>
        <b>{left}</b><i><span style={{ transform: `scaleX(${share})` }} /></i>
      </div>
    )
    const confirm = async () => {
      setSending(true)
      setError('')
      try {
        await rpc('submit_answer', { ...auth, p_round: round.id, p_option: picked })
        setSent(picked)
        setPicked(null)
        refresh()
      } catch (e) {
        setError((e as Error).message)
      }
      setSending(false)
    }
    if (answered >= 0) {
      return (
        <div className="middle">
          {clock}
          <h1>¡Respuesta enviada!</h1>
          <div className={`answer c${answered} still`}><Shape i={answered} /><span>{round.options[answered].text}</span></div>
          <p className="lead">Ahora toca esperar a los demás.</p>
        </div>
      )
    }
    const pickedIndex = round.options.findIndex((o) => o.id === picked)
    return (
      <div className="question">
        {progress}{clock}
        <h1 className={round.text.length > 90 ? 'long' : ''}>{round.text}</h1>
        <div className="answers">
          {round.options.map((o, i) => (
            <button key={o.id} className={`answer c${i}`} onClick={() => { setPicked(o.id); setError('') }}>
              <Shape i={i} /><span>{o.text}</span>
            </button>
          ))}
        </div>
        {pickedIndex >= 0 && (
          <Modal title="¿Es tu respuesta?" onClose={() => !sending && setPicked(null)}>
            {clock}
            <div className={`answer c${pickedIndex} still`}><Shape i={pickedIndex} /><span>{round.options[pickedIndex].text}</span></div>
            {error && <p className="error" role="alert">{error}</p>}
            <div className="row">
              <button className="btn line" disabled={sending} onClick={() => setPicked(null)}>Cancelar</button>
              <button className="btn gold" disabled={sending} onClick={confirm}>{sending ? 'Enviando…' : 'Confirmar'}</button>
            </div>
          </Modal>
        )}
      </div>
    )
  }

  if (!round.closed) return <div className="middle"><h1>¡Tiempo!</h1></div>

  if (round.last && (!round.reveal || now > round.ends_at + REVEAL_BEFORE_DRUMROLL)) {
    return (
      <div className="middle">
        <WaitingCandles />
        <h1>¡Se acabaron las preguntas!</h1>
        <p className="lead">Tere está mirando los resultados. ¿Quién la conocerá mejor?</p>
        <p className="drum" aria-hidden><i /><i /><i /></p>
      </div>
    )
  }

  if (!round.reveal) {
    return (
      <div className="middle">
        <WaitingCandles />
        <h1>¡Tiempo!</h1>
        <p className="lead">{answer ? 'Tu respuesta está guardada.' : 'Esta vez no te ha dado tiempo.'} La siguiente pregunta saldrá enseguida.</p>
      </div>
    )
  }

  const hit = answer !== null && answer === round.correct
  return (
    <div className="question">
      {progress}
      <p className={'verdict ' + (hit ? 'hit' : 'miss')} role="status">
        {hit ? '¡Correcto!' : answer ? '¡Casi! No era esa' : 'No te ha dado tiempo'}
        {hit && <b>+{round.my_points}</b>}
      </p>
      <h1 className={round.text.length > 90 ? 'long' : ''}>{round.text}</h1>
      <div className="answers">
        {round.options.map((o, i) => (
          <div key={o.id} className={`answer c${i} ${o.id === round.correct ? 'right' : 'wrong'}`}>
            <Shape i={i} /><span>{o.text}</span>
            {o.id === round.correct ? <em>Correcta</em> : o.id === answer && <em>La tuya</em>}
          </div>
        ))}
      </div>
    </div>
  )
}
