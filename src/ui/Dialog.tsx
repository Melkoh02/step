import { useEffect, useRef, type ReactNode } from 'react'

/** Something that has to be answered or closed first. The browser keeps the focus inside. */
export function Dialog({ name, label, close, children }: { name: string; label: string; close: () => void; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = box.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={box} className={name} aria-label={label} onCancel={(e) => { e.preventDefault(); close() }} onPointerDown={(e) => { if (e.target === e.currentTarget) close() }}>{children}</dialog>
}
