import { useEffect, useState, type FormEvent } from 'react'
import { ArtDefs, Backdrop, Bunting, PartyScene, ThirtyBalloons } from './art'
import { DEFAULT_HOME, rpc, store, type Home as HomeData, type Session } from './api'

export function Home({ notice, onJoin, onAdmin, onScreen }: {
  notice: string; onJoin: (s: Session) => void; onAdmin: () => void; onScreen: () => void
}) {
  const [home, setHome] = useState<HomeData | null>(() => store.get('portada'))
  const [failed, setFailed] = useState(false)
  const [joining, setJoining] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    rpc<HomeData>('get_home').then(
      (h) => { setHome(h); store.set('portada', h) },
      () => setFailed(true),
    )
  }, [])

  const join = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      onJoin(await rpc<Session>('join_game', { p_name: name }))
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  const ready = home || failed
  return (
    <main className="screen home">
      <ArtDefs /><Backdrop />
      <Bunting />
      {!ready ? <div className="hero" /> : joining ? <ThirtyBalloons /> : home?.image
        ? <img className="hero photo" src={home.image} alt="" />
        : <div className="hero"><PartyScene /></div>}

      {joining ? (
        <form className="join" onSubmit={join}>
          <label htmlFor="name">¿Cómo te llamas?</label>
          <input id="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={20}
            autoFocus autoComplete="given-name" enterKeyHint="go" placeholder="Tu nombre" />
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn gold big" disabled={busy || !name.trim()}>{busy ? 'Entrando…' : 'Entrar en la sala'}</button>
          <button type="button" className="btn quiet" onClick={() => { setJoining(false); setError('') }}>Volver</button>
        </form>
      ) : ready && (
        <>
          <h1>{home?.title || DEFAULT_HOME.title}</h1>
          <p className="lead">{home?.text || DEFAULT_HOME.text}</p>
          {notice && <p className="notice" role="status">{notice}</p>}
          <button className="btn gold big" onClick={() => setJoining(true)}>¡Juega!</button>
          <button className="btn quiet" onClick={onAdmin}>Soy Tere: panel de admin</button>
          <button className="btn quiet only-wide" onClick={onScreen}>Poner en la tele</button>
        </>
      )}
    </main>
  )
}
