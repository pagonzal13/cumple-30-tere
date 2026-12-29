import { useEffect, useRef, type ReactNode } from 'react'

export function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog ref={ref} className="modal" aria-label={title} onCancel={(e) => { e.preventDefault(); onClose() }}>
      <h2>{title}</h2>
      {children}
    </dialog>
  )
}

export const Offline = ({ show }: { show: boolean }) =>
  show ? <p className="offline" role="status">Sin conexión. Reconectando…</p> : null
