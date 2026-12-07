// Prompt construction + offline rules answering. Everything the API returns is a
// ChatEnvelope: prose (`text`) plus optional visual `blocks` (tables, charts).

import type { ChatBlock, ChatEnvelope, ChatProvenance } from './types'
import type { DatasetStats } from '@/lib/data/stats'
import { type Project, type Flag, type Finding, firstReportedAmount, cleanValue } from '@/lib/data/types'
import { detectFlagsFor, isOngoing, duplicateGroups, isClosed } from '@/lib/data/rules'
import { getActiveSystemPrompt, OUTPUT_CONTRACT } from './prompts/system-prompts'
import { renderUserPrompt } from './prompts/user-prompts'

export interface AnswerContext {
  digest: string
  stats: DatasetStats
  findings: Finding[]
  projects: Project[]
  files: { fileName: string; rows: number; scrapedOn: string[] }[]
}

function provenance(ctx: AnswerContext): ChatProvenance {
  return {
    files: ctx.files.map((f) => f.fileName),
    rows: ctx.projects.length,
    scrapedOn: [...new Set(ctx.files.flatMap((f) => f.scrapedOn))].sort(),
  }
}

function rulesEnv(ctx: AnswerContext, text: string, blocks: ChatBlock[] = []): ChatEnvelope {
  return { text, blocks, meta: { mode: 'rules', provenance: provenance(ctx) } }
}

const money = (p: Project) => {
  const v = firstReportedAmount(p)
  return v === null ? 'no figure published' : v.toLocaleString('en-US')
}

const loc = (p: Project) => p.location || 'location not disclosed'
const src = (p: Project) => p.fileName

function table(columns: string[], rows: string[][], title?: string, caption?: string): ChatBlock {
  return { kind: 'table', title, caption, columns, rows }
}

function bar(title: string, data: { name: string; value: number }[]): ChatBlock {
  return { kind: 'chart', title, type: 'bar', data }
}

function pie(title: string, data: { name: string; value: number }[]): ChatBlock {
  return { kind: 'chart', title, type: 'pie', data }
}

// ---------------------------------------------------------------- intents

function intentNoFigures(ctx: AnswerContext): ChatEnvelope | null {
  const { projects, stats } = ctx
  const noFin = projects.filter((p) => firstReportedAmount(p) === null)
  if (noFin.length === 0) return null
  const list = noFin.slice(0, 40).map((p) => [p.name, loc(p), p.status, src(p)])
  const text = `${noFin.length} of ${stats.total} records (${Math.round(
    (noFin.length / stats.total) * 100
  )}%) publish no allocated, approved, budget or contract amount. The public cannot verify what is being spent on these projects.`
  const block = table(['Project', 'Location', 'Status', 'Source file'], list, 'Records without published financing figures')
  return rulesEnv(ctx, text, [block])
}

function intentFlags(ctx: AnswerContext): ChatEnvelope | null {
  const flagged = ctx.projects
    .map((p) => ({ p, flags: detectFlagsFor(p, ctx.projects) }))
    .filter((x) => x.flags.length > 0)
    .sort((a, b) => severityWeight(b.flags) - severityWeight(a.flags))
  if (flagged.length === 0) return null
  const high = flagged.filter((x) => x.flags.some((f) => f.severity === 'HIGH'))
  const text = [
    `${flagged.length} project(s) carry automated oversight flags.`,
    high.length > 0
      ? `${high.length} with HIGH priority — the disclosure gap (${high.filter((x) =>
          x.flags.some((f) => f.label === 'No public financial disclosure')
        ).length} of them), plus conflicting re-scraped figures and schedule gaps.`
      : '',
    'Each flag is a question to verify with the funding agency or utility, not a verdict.',
  ]
    .filter(Boolean)
    .join('\n')
  const rows = flagged.map(({ p, flags }) => {
    const h = flags.filter((f) => f.severity === 'HIGH').length
    const m = flags.filter((f) => f.severity === 'MEDIUM').length
    const tag = flags.map((f) => f.label).join('; ')
    return [p.name, loc(p), money(p), h + m > 0 ? `${h ? h + ' HIGH' : ''}${h && m ? ' · ' : ''}${m ? m + ' MED' : ''}` : 'low', tag]
  })
  const block = table(['Project', 'Location', 'Reported amount', 'Flags', 'Detail'], rows, 'Flagged records')
  return rulesEnv(ctx, text, [block])
}

function severityWeight(flags: Flag[]): number {
  return flags.reduce((n, f) => n + (f.severity === 'HIGH' ? 2 : f.severity === 'MEDIUM' ? 1 : 0), 0)
}

function intentDuplicates(ctx: AnswerContext): ChatEnvelope | null {
  const groups = duplicateGroups(ctx.projects)
  if (groups.length === 0) return null
  const rows = groups.map((g) => [
    g.members[0].name,
    g.members.length.toString(),
    g.members.map((m) => (m.dateScraped || 'unknown date') + ' · ' + money(m)).join(' vs '),
    g.url,
  ])
  const text =
    'Yes — the scraper captured the same source page more than once, and figures differ between captures. Treat the newest capture as provisional and ask the publisher which record is authoritative.'
  const block = table(['Project', 'Captures', 'Amounts by scrape date', 'Source URL'], rows, 'Re-scraped records with conflicting figures')
  return rulesEnv(ctx, text, [block])
}

function intentStatusBreakdown(ctx: AnswerContext): ChatEnvelope {
  const counts = ctx.stats.statusCounts
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1])
  const data = entries.map(([name, value]) => ({ name, value }))
  const text = `Status mix of the ${ctx.stats.total} loaded records:\n${entries
    .map(([k, v]) => `- ${k}: ${v}`)
    .join('\n')}`
  return rulesEnv(ctx, text, [bar('Records by status', data)])
}

function intentTypeBreakdown(ctx: AnswerContext): ChatEnvelope {
  const counts = ctx.stats.typeCounts
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1])
  const data = entries.map(([name, value]) => ({ name, value }))
  const text = `Project-type mix of the loaded records:\n${entries.map(([k, v]) => `- ${k}: ${v}`).join('\n')}`
  return rulesEnv(ctx, text, [pie('Records by project type', data)])
}

function intentNoReach(ctx: AnswerContext): ChatEnvelope | null {
  const nr = ctx.projects.filter(
    (p) => firstReportedAmount(p) !== null && p.householdsTargeted === null && p.populationTargeted === null
  )
  if (nr.length === 0) return null
  const rows = nr.slice(0, 40).map((p) => [p.name, loc(p), money(p), src(p)])
  const text = `${nr.length} financed project(s) report no households or population targeted/reached — the core question of who actually benefits from climate finance cannot be answered from these records.`
  const block = table(['Project', 'Location', 'Reported amount', 'Source file'], rows, 'Financed projects without reach figures')
  return rulesEnv(ctx, text, [block])
}

function intentStoryLeads(ctx: AnswerContext): ChatEnvelope {
  const { stats } = ctx
  const out: string[] = ['Three openings worth pursuing from the data:']
  if (stats.withoutFinancials > 0)
    out.push(
      `1. THE DISCLOSURE GAP — ${stats.withoutFinancials} of ${stats.total} records publish no cost or contract figures. Ask each source institution for budget lines and contract registers (Access to Information Act, 2016).`
    )
  if (ctx.findings.some((f) => /captured \d+ times/.test(f.label)))
    out.push(
      `2. THE CHANGING NUMBERS — the same source page was captured more than once with different figures. Ask the publisher which figure is live today and why it changed between scrapes.`
    )
  const withMoney = ctx.projects.filter((p) => isOngoing(p) && firstReportedAmount(p) !== null)
  if (withMoney.length > 0)
    out.push(
      `3. MONEY VS TIMELINE — ${withMoney.length} ongoing project(s) with published financing have no public schedule or completion evidence. Request the baseline timelines and progress reports, then track them.`
    )
  return rulesEnv(ctx, out.join('\n'))
}

function intentClosed(ctx: AnswerContext): ChatEnvelope | null {
  const closedNoEv = ctx.projects.filter((p) => isClosed(p) && !cleanValue(p.completionStatus) && !cleanValue(p.actualCompletionDate) && !cleanValue(p.actualCompletion))
  if (closedNoEv.length === 0) return null
  const rows = closedNoEv.slice(0, 40).map((p) => [p.name, loc(p), money(p), src(p)])
  const text = `${closedNoEv.length} project(s) are recorded as closed without a published completion date or status — ask for the completion certificates and handover documents.`
  const block = table(['Project', 'Location', 'Reported amount', 'Source file'], rows, 'Closed projects without completion evidence')
  return rulesEnv(ctx, text, [block])
}

// ---------------------------------------------------------------- entry

export function answerFallbackEnvelope(q: string, ctx: AnswerContext): ChatEnvelope {
  const text = q.toLowerCase()

  if (/^(hi|hello|hey|help|what can you|^$)/.test(text) || !q.trim()) {
    return rulesEnv(
      ctx,
      'This tool answers from the loaded project records — financing figures, statuses, oversight flags and story leads.\nTry asking:\n- Which projects have no public budget figures?\n- Summarise the red flags across the data.\n- How many projects are ongoing?\n- What should we investigate first?'
    )
  }

  if (/chart|graph|visual/i.test(text) && /status/.test(text)) return intentStatusBreakdown(ctx)
  if (/chart|graph|visual/i.test(text) && /type/.test(text)) return intentTypeBreakdown(ctx)

  if (/(no|without|missing|lack).*(budget|financ|amount|figure|disclos)|disclos.*(nothing|no|not)|no public (figure|amount)/i.test(text)) {
    return intentNoFigures(ctx) ?? rulesEnv(ctx, 'Every loaded record publishes at least one financing figure.')
  }

  if (/flag|red flag|anomal|risk|problem|alarm/i.test(text)) return intentFlags(ctx) ?? rulesEnv(ctx, 'No automated flags on the loaded records.')

  if (/duplicat|same source|re-scrap|conflict|twice|differ|changed/i.test(text)) {
    return intentDuplicates(ctx) ?? rulesEnv(ctx, 'No duplicate captures detected — each source URL appears once in the data.')
  }

  if (/reach|beneficiar|household|who benefits|community/i.test(text)) {
    return intentNoReach(ctx) ?? rulesEnv(ctx, 'All financed records report households or population reach figures.')
  }

  if (/story|lead|angle|investigat|pitch|should we ask|what to ask/i.test(text)) return intentStoryLeads(ctx)

  if (/closed|complete.*(evidence|certificate)|completion/i.test(text)) {
    return intentClosed(ctx) ?? rulesEnv(ctx, 'All closed records carry a published completion date or status.')
  }

  if (/by type|types|type mix/i.test(text)) return intentTypeBreakdown(ctx)

  if (/status|ongoing|active|how many|count|total|overview|summar/i.test(text)) return intentStatusBreakdown(ctx)

  return rulesEnv(
    ctx,
    'I can only answer from the loaded project records. Try:\n- Which projects have no public budget figures?\n- Summarise the red flags across the data.\n- How many projects are ongoing?\n- What should we investigate first?'
  )
}

// ------------------------------------------------------- model system prompt

export function modelSystemPrompt(ctx: AnswerContext): string {
  const asset = getActiveSystemPrompt()
  return [asset.content, OUTPUT_CONTRACT, '=== DATASET DIGEST ===', ctx.digest].join('\n\n')
}

// Final user turn, rendered from the active user-prompt template ({{question}}
// replaced by the typed question). Env override: AI_USER_PROMPT.
export function buildUserTurn(question: string): string {
  return renderUserPrompt(question)
}

export function parseModelEnvelope(raw: string, ctx: AnswerContext): ChatEnvelope | null {
  let cleaned = raw.trim()
  const fence = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (fence) cleaned = fence[1].trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start === -1 || end <= start) return null
  try {
    const obj = JSON.parse(cleaned.slice(start, end + 1)) as {
      text?: unknown
      blocks?: unknown
    }
    if (typeof obj.text !== 'string' || obj.text.trim().length === 0) return null
    const blocks: ChatBlock[] = Array.isArray(obj.blocks) ? obj.blocks.slice(0, 2) : []
    const valid: ChatBlock[] = []
    for (const b of blocks) {
      const blk = b as { kind?: unknown; columns?: unknown; rows?: unknown; title?: unknown; caption?: unknown; type?: unknown; data?: unknown }
      if (blk.kind === 'table' && Array.isArray(blk.columns) && Array.isArray(blk.rows)) {
        const columns = blk.columns.filter((c): c is string => typeof c === 'string').slice(0, 8)
        const rows = blk.rows
          .filter((r) => Array.isArray(r))
          .slice(0, 30)
          .map((r) => (r as unknown[]).filter((c): c is string | number => typeof c === 'string' || typeof c === 'number').map(String))
        if (columns.length > 0) {
          valid.push({ kind: 'table', title: typeof blk.title === 'string' ? blk.title : undefined, caption: typeof blk.caption === 'string' ? blk.caption : undefined, columns, rows })
        }
      } else if (blk.kind === 'chart' && (blk.type === 'bar' || blk.type === 'pie') && Array.isArray(blk.data)) {
        const data = blk.data
          .filter((d) => d && typeof d === 'object' && typeof (d as { name?: unknown }).name === 'string' && typeof (d as { value?: unknown }).value === 'number')
          .slice(0, 40)
          .map((d) => ({ name: (d as { name: string }).name, value: (d as { value: number }).value }))
        if (data.length > 0) {
          valid.push({ kind: 'chart', title: typeof blk.title === 'string' ? blk.title : undefined, type: blk.type, data })
        }
      }
    }
    const env: ChatEnvelope = { text: obj.text.trim(), blocks: valid, meta: { mode: 'model', provenance: provenance(ctx) } }
    return env
  } catch {
    return null
  }
}
