'use client'

import { useEffect, useRef, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Check, Copy, Share } from 'lucide-react'
import { toast } from 'sonner'
import type { ChatBlock, ChatEnvelope } from '@/lib/ai/types'
import { cn } from '@/lib/utils'

// ------------------------------------------------------------ palette

const FALLBACK_HEX = ['#15803d', '#2563eb', '#8b5a2b', '#3f7a5a', '#3b6bb0']

function useChartColors(): string[] {
  const [colors, setColors] = useState<string[]>([])
  useEffect(() => {
    const styles = getComputedStyle(document.documentElement)
    const out = [1, 2, 3, 4, 5].map((i) => {
      const v = styles.getPropertyValue(`--chart-${i}`).trim()
      return v ? `hsl(${v})` : FALLBACK_HEX[i - 1]
    })
    setColors(out)
  }, [])
  return colors.length ? colors : FALLBACK_HEX
}

// ------------------------------------------------------------ prose

const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|https?:\/\/[^\s)]+)/g

function Inline({ text }: { text: string }) {
  const parts = text.split(INLINE)
  return (
    <>
      {parts.map((part, i) => {
        if (!part) return null
        if (part.startsWith('**') && part.endsWith('**')) {
          return (
            <strong key={i} className="font-semibold text-foreground">
              {part.slice(2, -2)}
            </strong>
          )
        }
        if (part.startsWith('`') && part.endsWith('`')) {
          return (
            <code key={i} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em] text-accent-strong">
              {part.slice(1, -1)}
            </code>
          )
        }
        if (/^https?:\/\//.test(part)) {
          return (
            <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="font-medium text-secondary underline-offset-2 hover:underline">
              {part}
            </a>
          )
        }
        return <span key={i}>{part}</span>
      })}
    </>
  )
}

function Prose({ text }: { text: string }) {
  const lines = text.split('\n')
  const out: React.ReactNode[] = []
  let list: { ordered: boolean; items: string[] } | null = null
  const flush = (key: number) => {
    if (list) {
      const ListTag = list.ordered ? 'ol' : 'ul'
      out.push(
        <ListTag key={key} className={cn('my-2 space-y-1.5 pl-5', list.ordered ? 'list-decimal' : 'list-disc')}>
          {list.items.map((item, j) => (
            <li key={j} className="leading-relaxed">
              <Inline text={item} />
            </li>
          ))}
        </ListTag>
      )
      list = null
    }
  }
  lines.forEach((raw, i) => {
    const line = raw.trim()
    const bullet = line.match(/^[-•]\s+(.*)$/)
    const ordered = line.match(/^\d+[.)]\s+(.*)$/)
    if (bullet || ordered) {
      const item = (bullet ? bullet[1] : ordered![1]) ?? ''
      if (!list) list = { ordered: !!ordered, items: [] }
      list.items.push(item)
    } else {
      flush(i)
      if (line) {
        out.push(
          <p key={`p${i}`} className="leading-relaxed">
            <Inline text={line} />
          </p>
        )
      }
    }
  })
  flush(lines.length + 1)
  return <div className="space-y-2 text-[15px] text-foreground">{out}</div>
}

// ------------------------------------------------------------ blocks

function isNumericCell(v: string): boolean {
  return /^[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/.test(v)
}

function TableBlock({ block }: { block: Extract<ChatBlock, { kind: 'table' }> }) {
  return (
    <div className="mt-4 overflow-hidden rounded-xl border bg-card">
      {block.title && <p className="border-b bg-muted/40 px-4 py-2.5 text-sm font-semibold text-foreground">{block.title}</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/60 text-left">
              {block.columns.map((c, i) => (
                <th key={i} className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, r) => (
              <tr key={r} className="border-b border-border/50 last:border-0 hover:bg-muted/30">
                {block.columns.map((_, c) => {
                  const v = row[c] ?? ''
                  return (
                    <td key={c} className={cn('px-4 py-2 align-top leading-snug text-foreground/90', isNumericCell(v) && 'text-right font-mono tabular-nums')}>
                      <Inline text={v} />
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {block.caption && <p className="px-4 pb-2.5 pt-1 text-xs text-muted-foreground">{block.caption}</p>}
    </div>
  )
}

function ChartBlock({ block, colors }: { block: Extract<ChatBlock, { kind: 'chart' }>; colors: string[] }) {
  const { data } = block
  return (
    <div className="mt-4 rounded-xl border bg-card p-4">
      {block.title && <p className="mb-3 text-sm font-semibold text-foreground">{block.title}</p>}
      <ResponsiveContainer width="100%" height={220}>
        {block.type === 'bar' ? (
          <BarChart data={data} margin={{ top: 4, right: 8, bottom: 4, left: -18 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
            <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#6b7280' }} interval={0} angle={-12} textAnchor="end" height={data.length > 6 ? 58 : 30} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#6b7280' }} />
            <Tooltip cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
            <Bar dataKey="value" radius={[6, 6, 0, 0]}>
              {data.map((d, i) => (
                <Cell key={d.name} fill={colors[i % colors.length]} />
              ))}
            </Bar>
          </BarChart>
        ) : (
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius={48} outerRadius={80} paddingAngle={3} strokeWidth={1}>
              {data.map((d, i) => (
                <Cell key={d.name} fill={colors[i % colors.length]} />
              ))}
            </Pie>
            <Tooltip />
          </PieChart>
        )}
      </ResponsiveContainer>
      {block.type === 'pie' && (
        <div className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1">
          {data.map((d, i) => (
            <span key={d.name} className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="h-2 w-2 rounded-full" style={{ background: colors[i % colors.length] }} />
              {d.name} ({d.value})
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

// ------------------------------------------------------------ entry

export function MessageView({ env, failed }: { env: ChatEnvelope; failed?: boolean }) {
  const colors = useChartColors()
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const provenance = env.meta.provenance
  const source = provenance
    ? provenance.sourceKind === 'sqlite'
      ? `${provenance.rows} query row${provenance.rows === 1 ? '' : 's'} returned · SQLite: ${provenance.files.join(', ')}`
      : `${provenance.rows} record${provenance.rows === 1 ? '' : 's'} · ${provenance.files.join(', ')}`
    : null

  function plainText(): string {
    const parts = [env.text]
    for (const b of env.blocks) {
      if (b.kind === 'table') {
        parts.push(b.title ?? '')
        parts.push(b.columns.join('\t'))
        for (const row of b.rows) parts.push(row.join('\t'))
      } else if (b.kind === 'chart') {
        parts.push(`${b.title ?? 'Chart'}: ${b.data.map((d) => `${d.name}: ${d.value}`).join(', ')}`)
      }
    }
    if (source) parts.push(`Source: ${source}`)
    return parts.join('\n')
  }

  async function copyResponse() {
    try {
      await navigator.clipboard.writeText(plainText())
      setCopied(true)
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 1600)
    } catch {
      toast('Copy failed — select the text manually')
    }
  }

  async function shareResponse() {
    const text = plainText()
    try {
      if (navigator.share) {
        await navigator.share({ text })
        return
      }
      throw new Error('no-share')
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return
      try {
        await navigator.clipboard.writeText(text)
        toast('Response summary copied — paste it anywhere to share')
      } catch {
        toast('Sharing is not available in this browser')
      }
    }
  }

  return (
    <div>
      {failed ? (
        <p className="text-sm leading-relaxed text-destructive">{env.text}</p>
      ) : (
        <>
          <Prose text={env.text} />
          {env.blocks.map((b, i) =>
            b.kind === 'table' ? (
              <TableBlock key={i} block={b} />
            ) : (
              <ChartBlock key={i} block={b} colors={colors} />
            )
          )}
          <div className="mt-3 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void copyResponse()}
              aria-label="Copy response"
              title="Copy response"
              className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => void shareResponse()}
              aria-label="Share response"
              title="Share response"
              className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Share className="h-3.5 w-3.5" />
            </button>
            {env.meta.note && <span className="ml-1 text-[11px] italic text-muted-foreground">{env.meta.note}</span>}
            {source && (
              <span className="ml-auto max-w-[55%] truncate text-[11px] text-muted-foreground" title={source}>
                {source}
              </span>
            )}
          </div>
        </>
      )}
    </div>
  )
}
