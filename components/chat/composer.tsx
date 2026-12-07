'use client'

import { useRef, useState } from 'react'
import { ArrowUp } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Composer({
  onSend,
  busy,
  autoFocus,
}: {
  onSend: (question: string) => void
  busy: boolean
  autoFocus?: boolean
}) {
  const [value, setValue] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)

  function resize() {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`
  }

  function submit() {
    const q = value.trim()
    if (!q || busy) return
    setValue('')
    if (ref.current) ref.current.style.height = 'auto'
    onSend(q)
  }

  return (
    <div
      className={cn(
        'flex items-end gap-2 rounded-2xl border bg-card py-2 pl-4 pr-2 shadow-sm transition-colors focus-within:border-primary/60',
        busy && 'opacity-80'
      )}
    >
      <textarea
        ref={ref}
        value={value}
        rows={1}
        autoFocus={autoFocus}
        onChange={(e) => {
          setValue(e.target.value)
          resize()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            submit()
          }
        }}
        placeholder="Ask about the loaded project records…"
        aria-label="Ask about the loaded project records"
        className="max-h-40 flex-1 resize-none bg-transparent py-2 text-[15px] leading-relaxed outline-none placeholder:text-muted-foreground/70"
      />
      <button
        type="button"
        onClick={submit}
        disabled={busy || !value.trim()}
        aria-label="Send question"
        className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
      >
        <ArrowUp className="h-4 w-4" />
      </button>
    </div>
  )
}
