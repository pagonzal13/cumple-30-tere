import { useEffect } from 'react'
import confetti from 'canvas-confetti'

export const PARTY = ['#e9b949', '#ff5d5d', '#3fa7ff', '#2fcf8e', '#b66bff', '#ff9a3d']

/** Degradados compartidos por todas las ilustraciones. Se monta una sola vez por página. */
export function ArtDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden>
      <defs>
        <linearGradient id="foil" x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0" stopColor="#fff3c4" />
          <stop offset="0.28" stopColor="#f3cb62" />
          <stop offset="0.55" stopColor="#d49a26" />
          <stop offset="0.75" stopColor="#f0c358" />
          <stop offset="1" stopColor="#a87414" />
        </linearGradient>
        <radialGradient id="shine" cx="0.32" cy="0.25" r="0.8">
          <stop offset="0" stopColor="#fff" stopOpacity="0.75" />
          <stop offset="0.25" stopColor="#fff" stopOpacity="0.15" />
          <stop offset="1" stopColor="#000" stopOpacity="0.35" />
        </radialGradient>
        <radialGradient id="glow">
          <stop offset="0" stopColor="#ffd977" stopOpacity="0.75" />
          <stop offset="1" stopColor="#ffd977" stopOpacity="0" />
        </radialGradient>
      </defs>
    </svg>
  )
}

const DIGITS = {
  3: 'M-26 -78 C -8 -98 32 -92 30 -66 C 29 -48 12 -44 -4 -45 C 16 -46 35 -38 34 -16 C 33 14 -12 16 -30 -8',
  0: 'M0 -88 C 24 -88 34 -68 34 -42 C 34 -14 24 6 0 6 C -24 6 -34 -14 -34 -42 C -34 -68 -24 -88 0 -88 Z',
}

/** Globo metálico con forma de número: el mismo trazo en capas, de sombra a brillo. */
export function FoilBalloon({ char, x, y, scale = 1 }: { char: keyof typeof DIGITS; x: number; y: number; scale?: number }) {
  const d = DIGITS[char]
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d="M0 14 q 8 30 0 66" stroke="#8d7440" strokeWidth="1.5" />
      <path d={d} stroke="#6f4b0c" strokeWidth="35" />
      <path d={d} stroke="url(#foil)" strokeWidth="31" />
      <path d={d} stroke="#ffe9a8" strokeOpacity=".45" strokeWidth="13" transform="translate(-3 -4)" />
      <path d={d} stroke="#fffbe9" strokeOpacity=".9" strokeWidth="3.5" strokeDasharray="34 58" strokeDashoffset="-12" transform="translate(-5 -7)" />
    </g>
  )
}

/** Globo redondo, con una letra opcional. */
export function Balloon({ color, x = 0, y = 0, r = 30, char, string = 110 }: {
  color: string; x?: number; y?: number; r?: number; char?: string; string?: number
}) {
  const b = r * 1.22
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d={`M0 ${b + 5} q 9 ${string / 3} 0 ${string / 1.6} t 0 ${string / 2.6}`} stroke="#8d7440" strokeWidth="1.3" fill="none" />
      <path d={`M-5 ${b + 7} L0 ${b - 3} L5 ${b + 7} Z`} fill={color} />
      <path d={`M0 ${-b} C ${r * 1.25} ${-b} ${r * 1.25} ${r * 0.35} 0 ${b} C ${-r * 1.25} ${r * 0.35} ${-r * 1.25} ${-b} 0 ${-b} Z`} fill={color} />
      <path d={`M0 ${-b} C ${r * 1.25} ${-b} ${r * 1.25} ${r * 0.35} 0 ${b} C ${-r * 1.25} ${r * 0.35} ${-r * 1.25} ${-b} 0 ${-b} Z`} fill="url(#shine)" />
      {char && <text y={r * 0.28} fontFamily="Righteous" fontSize={r * 1.15} textAnchor="middle" fill="#0c0a07">{char}</text>}
    </g>
  )
}

function Candle({ x, y, h, color }: { x: number; y: number; h: number; color: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle cy={-h - 12} r="20" fill="url(#glow)" />
      <rect x="-3.500" y={-h} width="7" height={h} rx="2" fill={color} />
      <path d={`M-3.500 ${-h * 0.75} l7 -6 M-3.500 ${-h * 0.4} l7 -6`} stroke="#fff" strokeOpacity="0.7" strokeWidth="2" />
      <path className="flame" d={`M0 ${-h - 21} C 6 ${-h - 12} 6 ${-h - 4} 0 ${-h - 3} C -6 ${-h - 4} -6 ${-h - 12} 0 ${-h - 21} Z`} fill="#ffcf5c" />
    </g>
  )
}

/** Guirnalda "FELIZ CUMPLEAÑOS". */
export function Bunting() {
  const row = (word: string, y0: number, sag: number, w: number) => {
    const step = w / word.length
    const left = 200 - w / 2
    const yAt = (x: number) => y0 + sag * (1 - ((x - 200) / (w / 2 + 20)) ** 2)
    return (
      <g>
        <path d={`M${left - 20} ${y0} Q 200 ${y0 + sag * 2} ${left + w + 20} ${y0}`} stroke="#d49a26" strokeWidth="2" fill="none" />
        {[...word].map((c, i) => {
          const x = left + step * (i + 0.5)
          const s = step * 0.45
          return (
            <g key={i} transform={`translate(${x} ${yAt(x)}) rotate(${(200 - x) * -0.03 * (sag / 14)})`}>
              <path d={`M${-s} 0 H${s} V${s * 1.7} L0 ${s * 2.5} L${-s} ${s * 1.7} Z`} fill={PARTY[i % PARTY.length]} />
              <text y={s * 1.42} textAnchor="middle" fontFamily="Righteous" fontSize={s * 1.45} fill="#0c0a07">{c}</text>
            </g>
          )
        })}
      </g>
    )
  }
  return (
    <svg className="bunting" viewBox="0 0 400 104" role="img" aria-label="Feliz cumpleaños">
      {row('FELIZ', 5, 9, 168)}
      {row('CUMPLEAÑOS', 52, 10, 336)}
    </svg>
  )
}

/** Imagen genérica de bienvenida, mientras Tere no suba la suya. */
export function PartyScene() {
  return (
    <svg className="scene" viewBox="0 0 400 310" role="img" aria-label="Tarta de cumpleaños con velas y globos de 30">
      <circle cx="200" cy="150" r="150" fill="url(#glow)" opacity="0.22" />
      <Balloon color="#ff5d5d" x={52} y={122} r={27} />
      <Balloon color="#3fa7ff" x={350} y={118} r={27} />
      <Balloon color="#e9b949" x={34} y={58} r={31} char="T" string={150} />
      <Balloon color="#2fcf8e" x={367} y={52} r={24} string={150} />
      <FoilBalloon char={3} x={152} y={136} scale={0.98} />
      <FoilBalloon char={0} x={246} y={136} scale={0.98} />
      <Candle x={150} y={212} h={28} color="#ff5d5d" />
      <Candle x={175} y={212} h={34} color="#3fa7ff" />
      <Candle x={200} y={212} h={30} color="#e9b949" />
      <Candle x={225} y={212} h={34} color="#2fcf8e" />
      <Candle x={250} y={212} h={28} color="#b66bff" />
      <rect x="128" y="210" width="144" height="44" rx="8" fill="#fff4dc" />
      <path d="M128 218 q0 -8 8 -8 h128 q8 0 8 8 v8 q-9 12 -18 0 q-9 12 -18 0 q-9 12 -18 0 q-9 12 -18 0 q-9 12 -18 0 q-9 12 -18 0 q-9 12 -18 0 q-9 12 -18 0 z" fill="url(#foil)" />
      <rect x="98" y="250" width="204" height="48" rx="8" fill="#fff4dc" />
      <path d="M98 258 q0 -8 8 -8 h188 q8 0 8 8 v7 q-10.200 13 -20.400 0 q-10.200 13 -20.400 0 q-10.200 13 -20.400 0 q-10.200 13 -20.400 0 q-10.200 13 -20.400 0 q-10.200 13 -20.400 0 q-10.200 13 -20.400 0 q-10.200 13 -20.400 0 q-10.200 13 -20.400 0 q-10.200 13 -20.400 0 z" fill="#ff5d5d" />
      {PARTY.concat(PARTY).slice(0, 9).map((c, i) => <circle key={i} cx={114 + i * 21.5} cy={285 - (i % 2) * 5} r="3" fill={c} />)}
      <rect x="82" y="297" width="236" height="8" rx="4" fill="url(#foil)" />
    </svg>
  )
}

/** Vela suelta, para las esperas. */
export function WaitingCandles() {
  return (
    <svg className="candles" viewBox="0 0 200 110" aria-hidden>
      {[52, 64, 72, 64, 52].map((h, i) => <Candle key={i} x={40 + i * 30} y={106} h={h} color={PARTY[(i + 1) % PARTY.length]} />)}
    </svg>
  )
}

export function ThirtyBalloons() {
  return (
    <svg className="thirty" viewBox="0 0 230 175" aria-hidden>
      <FoilBalloon char={3} x={68} y={112} scale={0.9} />
      <FoilBalloon char={0} x={158} y={112} scale={0.9} />
    </svg>
  )
}

/** Confeti quieto, de fondo. Posiciones fijas para que no baile entre pantallas. */
export function Backdrop() {
  return (
    <div className="backdrop" aria-hidden>
      {Array.from({ length: 34 }, (_, i) => (
        <i key={i} style={{
          left: `${i % 2 ? 100 - ((i * 7.3) % 13) : (i * 7.3) % 13}%`, top: `${(i * 37.3 + 3) % 100}%`,
          width: 5 + (i % 3) * 2, height: i % 4 === 0 ? 6 : 11, borderRadius: i % 4 === 0 ? 9 : 1.5,
          background: PARTY[i % PARTY.length], transform: `rotate(${(i * 47) % 180}deg)`,
        }} />
      ))}
    </div>
  )
}

/** Lluvia de confeti: larga para el final, corta para resultados parciales. */
export function useConfetti(seconds: number) {
  useEffect(() => {
    if (!seconds) return
    const base = { colors: PARTY, disableForReducedMotion: true }
    confetti({ ...base, particleCount: 130, spread: 100, startVelocity: 48, origin: { y: 0.55 } })
    const end = Date.now() + seconds * 1000
    const t = setInterval(() => {
      if (Date.now() > end) return clearInterval(t)
      confetti({ ...base, particleCount: 26, angle: 60, spread: 65, origin: { x: 0, y: 0.7 } })
      confetti({ ...base, particleCount: 26, angle: 120, spread: 65, origin: { x: 1, y: 0.7 } })
    }, 450)
    return () => {
      clearInterval(t)
      confetti.reset()
    }
  }, [seconds])
}

const SHAPES = [
  'M12 2l3 6.600 7.200.800-5.400 4.900 1.500 7.100L12 17.800 5.700 21.400l1.500-7.100L1.800 9.400 9 8.600z',
  'M12 21S2.500 15.300 2.500 8.800C2.500 5.600 4.900 3.500 7.500 3.500c1.900 0 3.500 1 4.500 2.700 1-1.700 2.600-2.700 4.500-2.700 2.600 0 5 2.100 5 5.300C21.500 15.300 12 21 12 21z',
  'M12 2l10 10-10 10L2 12z',
  'M12 2.500a9.500 9.500 0 100 19 9.500 9.500 0 000-19z',
  'M12 3l10.500 18h-21z',
  'M3.500 3.500h17v17h-17z',
]
/** Forma de cada respuesta: así no se distinguen sólo por el color. */
export const Shape = ({ i }: { i: number }) => (
  <svg className="shape" viewBox="0 0 24 24" aria-hidden><path d={SHAPES[i % SHAPES.length]} fill="currentColor" /></svg>
)
