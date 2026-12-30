import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { ArtDefs, PartyScene, Shape } from './art'
import { Modal, Offline } from './ui'
import { pts } from './Results'
import {
  DEFAULT_HOME, rpc, serverNow, store, usePoll, useTick, useWakeLock,
  type AdminState, type Home, type Option, type Question,
} from './api'

type Act = (fn: string, args?: object) => Promise<boolean>

export function Admin({ onExit }: { onExit: () => void }) {
  const [token, setToken] = useState<string | null>(() => store.get('admin'))
  const save = (t: string | null) => { store.set('admin', t); setToken(t) }
  return (
    <main className="admin">
      <ArtDefs />
      {token
        ? <Panel token={token} onExit={onExit} onLogout={() => save(null)} />
        : <Login onToken={save} onExit={onExit} />}
    </main>
  )
}

function Login({ onToken, onExit }: { onToken: (t: string) => void; onExit: () => void }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const t = await rpc<string | null>('admin_login', { p_password: password })
      if (t) return onToken(t)
      setError('Esa no es la contraseña')
    } catch (err) {
      setError((err as Error).message)
    }
    setBusy(false)
  }
  return (
    <form className="join login" onSubmit={submit}>
      <h1>Panel de Tere</h1>
      <label htmlFor="pw">Contraseña</label>
      <input id="pw" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus autoComplete="current-password" />
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn gold big" disabled={busy || !password}>{busy ? 'Entrando…' : 'Entrar'}</button>
      <button type="button" className="btn quiet" onClick={onExit}>Volver a la web</button>
    </form>
  )
}

const TABS = { partida: 'Partida', preguntas: 'Preguntas', bienvenida: 'Bienvenida' }

function Panel({ token, onExit, onLogout }: { token: string; onExit: () => void; onLogout: () => void }) {
  const [tab, setTab] = useState<keyof typeof TABS>('partida')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const check = (e: Error) => { if (e.message === 'ADMIN_SESSION') onLogout() }
  const { data: s, offline, refresh } = usePoll(() => rpc<AdminState>('admin_state', { p_token: token }), check)
  useWakeLock()

  const act: Act = async (fn, args = {}) => {
    setBusy(true)
    setError('')
    try {
      await rpc(fn, { p_token: token, ...args })
      await refresh()
      return true
    } catch (e) {
      check(e as Error)
      setError((e as Error).message)
      refresh()
      return false
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <header>
        <h1>Panel de Tere</h1>
        <button className="btn quiet" onClick={onExit}>Ver la web</button>
        <button className="btn quiet" onClick={() => { rpc('admin_logout', { p_token: token }).catch(() => {}); onLogout() }}>Salir</button>
      </header>
      <nav>
        {(Object.keys(TABS) as (keyof typeof TABS)[]).map((t) => (
          <button key={t} aria-current={tab === t ? 'page' : undefined} onClick={() => { setTab(t); setError('') }}>{TABS[t]}</button>
        ))}
      </nav>
      <Offline show={offline} />
      {error && <p className="error banner" role="alert">{error}<button className="btn quiet" onClick={() => setError('')}>Cerrar</button></p>}
      {!s ? <p className="lead">Cargando…</p>
        : tab === 'partida' ? <Match s={s} act={act} busy={busy} toQuestions={() => setTab('preguntas')} />
        : tab === 'preguntas' ? <Questions s={s} act={act} busy={busy} />
        : <Welcome act={act} busy={busy} />}
    </>
  )
}

type Ask = { title: string; body: ReactNode; label: string; run: () => Promise<boolean> }

function Match({ s, act, busy, toQuestions }: { s: AdminState; act: Act; busy: boolean; toQuestions: () => void }) {
  const [ask, setAsk] = useState<Ask | null>(null)
  useTick(!!s.round)
  const now = serverNow()
  const total = s.questions.length
  const round = s.round
  const current = round && s.questions.find((q) => q.id === round.question_id)
  const running = !!round && now < round.ends_at
  const counting = !!round && now < round.starts_at
  const over = !!round && !running && s.launched >= total
  const answered = s.players.filter((p) => p.answered).length
  const id = round?.id ?? null
  const shown = s.showing_results

  return (
    <div className="match">
      <section className="stage">
        {!round ? (
          <>
            <p className="kicker">Sala abierta</p>
            <h2>{s.players.length === 0 ? 'Aún no ha entrado nadie' : s.players.length === 1 ? '1 jugador esperando' : `${s.players.length} jugadores esperando`}</h2>
          </>
        ) : (
          <>
            <p className="kicker">Pregunta {s.launched} de {total}</p>
            <h2>{current?.text}</h2>
            <p className="status" role="status">
              {counting ? 'Empieza en ' + Math.ceil((round.starts_at - now) / 1000)
                : running ? `Quedan ${Math.ceil((round.ends_at - now) / 1000)} segundos`
                : shown ? 'Los jugadores están viendo los resultados'
                : over ? 'No quedan preguntas. Los jugadores esperan los resultados'
                : 'Tiempo terminado'}
              <span>{answered} de {s.players.length} han respondido</span>
            </p>
            <ul className="tally">
              {current?.options.map((o, i) => {
                const n = round.counts[o.id] ?? 0
                const voters = s.players.filter((p) => p.option === o.id)
                return (
                  <li key={o.id} className={`c${i}`}>
                    <Shape i={i} /><span>{o.text}{o.id === current.correct && <em>Correcta</em>}</span><b>{n}</b>
                    {voters.length > 0 && <p className="voters">{voters.map((p) => <span key={p.id}>{p.name}</span>)}</p>}
                    <i style={{ transform: `scaleX(${answered ? n / answered : 0})` }} />
                  </li>
                )
              })}
            </ul>
          </>
        )}

        <div className="controls">
          {!round ? (
            total === 0
              ? <button className="btn gold big" onClick={toQuestions}>Añadir la primera pregunta</button>
              : <button className="btn gold big" disabled={busy || s.players.length === 0} onClick={() => act('admin_next', { p_round: null })}>¡Empezar!</button>
          ) : (
            <button className={'btn big ' + (over ? 'line' : 'gold')} disabled={busy || running || over} onClick={() => act('admin_next', { p_round: id })}>Siguiente pregunta</button>
          )}
          <button className={'btn big ' + (over && !shown ? 'gold' : 'line')} disabled={busy || !round || running}
            onClick={() => act('admin_show_results', { p_show: !shown })}>
            {shown ? 'Ocultar resultados' : 'Mostrar resultados'} <span className="count">{s.finished}/{total}</span>
          </button>
        </div>
        {round && (
          <div className="controls small">
            <button className="btn line" disabled={busy || s.launched < 2} onClick={() => setAsk({
              title: '¿Ir a la pregunta anterior?',
              body: 'Se borra lo que haya pasado en esta pregunta y en la anterior, y la anterior se vuelve a lanzar ahora mismo. El resto de puntos no cambia.',
              label: 'Repetir la anterior', run: () => act('admin_replay', { p_round: id, p_steps: 1 }),
            })}>Ir a la pregunta anterior</button>
            <button className="btn line" disabled={busy} onClick={() => setAsk({
              title: '¿Repetir esta pregunta?',
              body: 'Se borran las respuestas de esta pregunta y se vuelve a lanzar ahora mismo. El resto de puntos no cambia.',
              label: 'Repetir pregunta', run: () => act('admin_replay', { p_round: id, p_steps: 0 }),
            })}>Repetir esta pregunta</button>
          </div>
        )}
      </section>

      <label className="switch">
        <span><b>Mostrar la respuesta correcta</b><small>Al acabar el tiempo, los jugadores {s.reveal ? 'verán cuál era la buena' : 'no verán cuál era la buena'}.</small></span>
        <input type="checkbox" role="switch" checked={s.reveal} disabled={busy} onChange={(e) => act('admin_set_reveal', { p_reveal: e.target.checked })} />
      </label>

      <section>
        <h2>{round ? 'Ranking en directo' : 'Jugadores en la sala'}</h2>
        {s.players.length === 0
          ? <p className="hint">Cuando alguien pulse "¡Juega!" y ponga su nombre, aparecerá aquí.</p>
          : <ol className="ranking">
              {s.players.map((p) => (
                <li key={p.id}>
                  {round && <span className="place">{p.place}</span>}
                  <span className="who">{p.name}
                    <small className={p.online ? 'on' : 'off'}>
                      {!p.online ? 'Sin conexión' : !round ? 'Listo para jugar'
                        : running && !counting ? (p.answered ? 'Ha respondido' : 'Pensando…')
                        : `${p.hits} ${p.hits === 1 ? 'acierto' : 'aciertos'}`}
                    </small>
                  </span>
                  {round && <span className="points">{pts(p.points)}</span>}
                  <button className="btn quiet" aria-label={`Quitar a ${p.name}`} onClick={() => setAsk({
                    title: `¿Quitar a ${p.name}?`, body: 'Sale de la partida y pierde sus puntos. Puede volver a entrar.',
                    label: 'Quitar', run: () => act('admin_kick', { p_player: p.id }),
                  })}>Quitar</button>
                </li>
              ))}
            </ol>}
      </section>

      <section>
        <h2>En la tele</h2>
        <p className="hint">En el ordenador conectado a la tele, abre <a href="/tele" target="_blank">{location.host}/tele</a>. Sigue la partida sola: no hay que tocar nada más. No abras ahí este panel, que enseña las respuestas.</p>
      </section>

      <section className="danger">
        <div><h2>Reset</h2><p className="hint">Vacía la sala: jugadores, respuestas y ranking. Las preguntas y la bienvenida se quedan.</p></div>
        <button className="btn red" disabled={busy || (!round && s.players.length === 0)} onClick={() => setAsk({
          title: '¿Borrar la partida?', body: 'Se borran todos los jugadores, sus respuestas y el ranking. No se puede deshacer.',
          label: 'Borrar la partida', run: () => act('admin_reset'),
        })}>Reset</button>
      </section>

      {ask && (
        <Modal title={ask.title} onClose={() => setAsk(null)}>
          <p>{ask.body}</p>
          <div className="row">
            <button className="btn line" onClick={() => setAsk(null)}>Cancelar</button>
            <button className="btn gold" disabled={busy} onClick={async () => { await ask.run(); setAsk(null) }}>{ask.label}</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

const newOption = (): Option => ({ id: Math.random().toString(36).slice(2, 10), text: '' })
type Draft = { id: string | null; text: string; options: Option[]; correct: string }

function Questions({ s, act, busy }: { s: AdminState; act: Act; busy: boolean }) {
  const [draft, setDraft] = useState<Draft | null>(null)
  const [removing, setRemoving] = useState<Question | null>(null)

  const move = (i: number, by: number) => {
    const ids = s.questions.map((q) => q.id)
    ;[ids[i], ids[i + by]] = [ids[i + by], ids[i]]
    act('admin_reorder', { p_ids: ids })
  }
  const editor = draft && (
    <Editor key={draft.id ?? 'new'} draft={draft} busy={busy} onCancel={() => setDraft(null)} onSave={async (d) => {
      if (await act('admin_save_question', { p_id: d.id, p_text: d.text, p_options: d.options, p_correct: d.correct })) setDraft(null)
    }} />
  )

  return (
    <div className="questions">
      {s.questions.length === 0 && !draft && <p className="hint">Aún no hay preguntas. Escribe la primera, con sus respuestas, y marca cuál es la buena.</p>}
      <ol>
        {s.questions.map((q, i) => (
          <li key={q.id}>
            {draft?.id === q.id ? editor : (
              <article>
                <h2><span>{i + 1}</span>{q.text}</h2>
                <ul className="tally">
                  {q.options.map((o, j) => (
                    <li key={o.id} className={`c${j}`}><Shape i={j} /><span>{o.text}{o.id === q.correct && <em>Correcta</em>}</span></li>
                  ))}
                </ul>
                <div className="tools">
                  <button className="btn line" disabled={busy || i === 0} aria-label="Subir pregunta" onClick={() => move(i, -1)}>↑</button>
                  <button className="btn line" disabled={busy || i === s.questions.length - 1} aria-label="Bajar pregunta" onClick={() => move(i, 1)}>↓</button>
                  {q.played && <small>Ya ha salido en esta partida</small>}
                  <button className="btn line" onClick={() => setDraft({ id: q.id, text: q.text, options: q.options, correct: q.correct })}>Editar</button>
                  <button className="btn quiet" disabled={busy || q.played} onClick={() => setRemoving(q)}>Borrar</button>
                </div>
              </article>
            )}
          </li>
        ))}
      </ol>
      {draft && !draft.id ? editor : (
        <button className="btn gold big" disabled={!!draft} onClick={() => setDraft({ id: null, text: '', options: [newOption(), newOption(), newOption(), newOption()], correct: '' })}>Añadir pregunta</button>
      )}
      {removing && (
        <Modal title="¿Borrar esta pregunta?" onClose={() => setRemoving(null)}>
          <p>{removing.text}</p>
          <div className="row">
            <button className="btn line" onClick={() => setRemoving(null)}>Cancelar</button>
            <button className="btn red" disabled={busy} onClick={async () => { await act('admin_delete_question', { p_id: removing.id }); setRemoving(null) }}>Borrar</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function Editor({ draft, busy, onSave, onCancel }: {
  draft: Draft; busy: boolean; onSave: (d: Draft) => void; onCancel: () => void
}) {
  const [d, setD] = useState(draft)
  const filled = d.options.filter((o) => o.text.trim())
  const problem = !d.text.trim() ? 'Falta escribir la pregunta.'
    : filled.length < 2 ? 'Escribe al menos dos respuestas.'
    : !filled.some((o) => o.id === d.correct) ? 'Marca cuál es la respuesta correcta.' : ''
  return (
    <form className="editor" onSubmit={(e) => { e.preventDefault(); if (!problem) onSave({ ...d, options: filled }) }}>
      <label htmlFor="q">Pregunta</label>
      <textarea id="q" rows={2} maxLength={300} autoFocus value={d.text} onChange={(e) => setD({ ...d, text: e.target.value })} placeholder="¿Cuál es el postre favorito de Tere?" />
      <fieldset>
        <legend>Respuestas (marca la correcta)</legend>
        {d.options.map((o, i) => (
          <div key={o.id} className={`option c${i}`}>
            <input type="radio" name="correct" aria-label={`La respuesta ${i + 1} es la correcta`} checked={d.correct === o.id} onChange={() => setD({ ...d, correct: o.id })} />
            <Shape i={i} />
            <input value={o.text} maxLength={120} aria-label={`Respuesta ${i + 1}`} placeholder={`Respuesta ${i + 1}`}
              onChange={(e) => setD({ ...d, options: d.options.map((x) => (x.id === o.id ? { ...x, text: e.target.value } : x)) })} />
            {d.options.length > 2 && <button type="button" className="btn quiet" aria-label={`Quitar respuesta ${i + 1}`}
              onClick={() => setD({ ...d, options: d.options.filter((x) => x.id !== o.id) })}>✕</button>}
          </div>
        ))}
        {d.options.length < 6 && <button type="button" className="btn quiet" onClick={() => setD({ ...d, options: [...d.options, newOption()] })}>Añadir otra respuesta</button>}
      </fieldset>
      {problem && <p className="hint">{problem}</p>}
      <div className="row">
        <button type="button" className="btn line" onClick={onCancel}>Cancelar</button>
        <button className="btn gold" disabled={busy || !!problem}>Guardar pregunta</button>
      </div>
    </form>
  )
}

/** Reduce la foto en el propio móvil para que la portada cargue rápido. */
async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const scale = Math.min(1, 1100 / Math.max(img.naturalWidth, img.naturalHeight))
    const c = document.createElement('canvas')
    c.width = Math.round(img.naturalWidth * scale)
    c.height = Math.round(img.naturalHeight * scale)
    const ctx = c.getContext('2d')!
    ctx.drawImage(img, 0, 0, c.width, c.height)
    const webp = c.toDataURL('image/webp', 0.85)
    if (webp.startsWith('data:image/webp')) return webp
    // Safari no crea webp: pasamos a jpeg, con el negro de la web tras las transparencias.
    ctx.globalCompositeOperation = 'destination-over'
    ctx.fillStyle = '#0c0a07'
    ctx.fillRect(0, 0, c.width, c.height)
    return c.toDataURL('image/jpeg', 0.85)
  } finally {
    URL.revokeObjectURL(url)
  }
}

function Welcome({ act, busy }: { act: Act; busy: boolean }) {
  const [saved, setSaved] = useState<Home | null>(null)
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    rpc<Home>('get_home').then((h) => { setSaved(h); setTitle(h.title); setText(h.text) }, (e) => setMessage(e.message))
  }, [])
  if (!saved) return <p className="lead">{message || 'Cargando…'}</p>

  const setImage = async (image: string | null) => {
    if (await act('admin_set_image', { p_image: image })) {
      setSaved({ ...saved, image })
      setMessage(image ? 'Foto guardada. Ya se ve en la portada.' : 'Foto quitada. Vuelve a salir la ilustración.')
    }
  }
  const pick = async (file?: File) => {
    if (!file) return
    setMessage('Subiendo la foto…')
    try {
      await setImage(await shrink(file))
    } catch {
      setMessage('No se ha podido abrir esa foto. Prueba con otra en JPG o PNG.')
    }
  }
  const changed = title.trim() !== saved.title || text.trim() !== saved.text

  return (
    <div className="welcome">
      <section>
        <h2>Imagen de bienvenida</h2>
        <div className="preview">{saved.image ? <img src={saved.image} alt="Tu foto de portada" /> : <PartyScene />}</div>
        <div className="row">
          <label className={'btn line' + (busy ? ' off' : '')}>
            {saved.image ? 'Cambiar foto' : 'Subir una foto'}
            <input type="file" accept="image/*" disabled={busy} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
          </label>
          {saved.image && <button className="btn quiet" disabled={busy} onClick={() => setImage(null)}>Quitar foto</button>}
        </div>
      </section>
      <form onSubmit={async (e) => {
        e.preventDefault()
        if (await act('admin_save_welcome', { p_title: title, p_text: text })) {
          setSaved({ ...saved, title: title.trim(), text: text.trim() })
          setMessage('Texto guardado. Ya se ve en la portada.')
        }
      }}>
        <h2>Texto de bienvenida</h2>
        <label htmlFor="t">Título</label>
        <input id="t" value={title} maxLength={80} placeholder={DEFAULT_HOME.title} onChange={(e) => setTitle(e.target.value)} />
        <label htmlFor="d">Texto</label>
        <textarea id="d" rows={4} value={text} maxLength={600} placeholder={DEFAULT_HOME.text} onChange={(e) => setText(e.target.value)} />
        <p className="hint">Lo que dejes vacío mostrará el texto de ejemplo.</p>
        <button className="btn gold" disabled={busy || !changed}>Guardar texto</button>
      </form>
      {message && <p className="notice" role="status">{message}</p>}
    </div>
  )
}
