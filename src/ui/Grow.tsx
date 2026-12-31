import { useLayoutEffect, useRef, type TextareaHTMLAttributes } from 'react'

const canGrow = typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content')

/** A text field as tall as its text. */
export function Grow(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const field = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    if (canGrow || !field.current) return
    field.current.style.height = '0'
    field.current.style.height = `${field.current.scrollHeight}px`
  })
  return <textarea rows={1} {...props} ref={field} />
}
