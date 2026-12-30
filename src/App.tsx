import { useEffect, useState } from 'react'
import { Home } from './Home'
import { Game } from './Game'
import { Admin } from './Admin'
import { Screen } from './Screen'
import { store, type Session } from './api'

export function App() {
  const [path, setPath] = useState(location.pathname)
  const [session, setSession] = useState<Session | null>(() => store.get('jugador'))
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const onPop = () => setPath(location.pathname)
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  }, [])

  const go = (to: string) => {
    history.pushState(null, '', to)
    setPath(to)
    scrollTo(0, 0)
  }
  const save = (s: Session | null, message = '') => {
    store.set('jugador', s)
    setSession(s)
    setNotice(message)
  }

  if (path.startsWith('/admin')) return <Admin onExit={() => go('/')} />
  if (path.startsWith('/tele')) return <Screen />
  if (session) return <Game session={session} onLeave={(m) => save(null, m)} />
  return <Home notice={notice} onJoin={(s) => save(s)} onAdmin={() => go('/admin')} onScreen={() => go('/tele')} />
}
