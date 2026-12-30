// Momentos de la partida que se ven igual en los móviles y en la tele.
import { WaitingCandles } from './art'
import { serverNow, type RoundData } from './api'

export function CountIn({ round, total }: { round: RoundData; total: number }) {
  const left = Math.ceil((round.starts_at - serverNow()) / 1000)
  return (
    <div className="middle">
      <p className="kicker">Pregunta {round.number} de {total}</p>
      <h1>¡Preparados!</h1>
      <p className="countin" key={left}>{left}</p>
    </div>
  )
}

export function Clock({ round }: { round: RoundData }) {
  const ms = Math.max(0, round.ends_at - serverNow())
  const left = Math.ceil(ms / 1000)
  return (
    <div className={'clock' + (left <= 5 ? ' hurry' : '')} role="timer" aria-label={`Quedan ${left} segundos`}>
      <b>{left}</b><i><span style={{ transform: `scaleX(${ms / (round.ends_at - round.starts_at)})` }} /></i>
    </div>
  )
}

/** Tras la última pregunta: enseguida, o a los 10 s si antes hay que enseñar la respuesta. */
export const isDrumroll = (round: RoundData) =>
  round.last && round.closed && (!round.reveal || serverNow() > round.ends_at + 10_000)

export const Drumroll = () => (
  <div className="middle">
    <WaitingCandles />
    <h1>¡Se acabaron las preguntas!</h1>
    <p className="lead">Tere está mirando los resultados. ¿Quién la conocerá mejor?</p>
    <p className="drum" aria-hidden><i /><i /><i /></p>
  </div>
)
