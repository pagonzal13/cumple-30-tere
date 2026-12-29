import { useConfetti } from './art'
import type { Ranked } from './api'

export const pts = (n: number) => n.toLocaleString('es-ES', { useGrouping: 'always' as unknown as boolean })

export function Results({ final, ranking }: { final: boolean; ranking: Ranked[] }) {
  useConfetti(final ? 12 : 1)
  const winners = ranking.filter((r) => r.place === 1)
  const me = ranking.find((r) => r.me)
  const names = winners.length > 3 ? `${winners.length} personas` : winners.map((w) => w.name).join(' y ')
  const podium = [ranking[1], ranking[0], ranking[2]]
  return (
    <div className="results">
      <p className="kicker">{winners.length > 1 ? '¡Empate!' : final ? '¡Y quien más conoce a Tere es…!' : 'Va en cabeza'}</p>
      <h1 className={'winner' + (names.length > 12 ? ' long' : '')}>{names}</h1>
      <p className="winner-points">{pts(winners[0]?.points ?? 0)} puntos</p>
      {me && <p className="lead">{me.place === 1 ? (final ? '¡Has ganado!' : '¡Vas en cabeza!') : `${final ? 'Has quedado' : 'Vas'} en el puesto ${me.place} de ${ranking.length}.`}</p>}

      <ol className="podium" aria-label="Podio">
        {podium.map((r, i) => r ? (
          <li key={r.name} className={`step s${[2, 1, 3][i]}`}>
            <strong>{r.name}</strong><span>{pts(r.points)}</span><b>{r.place}</b>
          </li>
        ) : <li key={i} className="step empty" aria-hidden />)}
      </ol>
      <Ranking rows={ranking} />
    </div>
  )
}

export function Ranking({ rows }: { rows: Ranked[] }) {
  return (
    <ol className="ranking">
      {rows.map((r) => (
        <li key={r.name} className={r.me ? 'me' : ''}>
          <span className="place">{r.place}</span>
          <span className="who">{r.name}{r.me && ' (tú)'}<small>{r.hits} {r.hits === 1 ? 'acierto' : 'aciertos'}</small></span>
          <span className="points">{pts(r.points)}</span>
        </li>
      ))}
    </ol>
  )
}
