// Server-only: the text-to-SQL pipeline.
//
//   question
//     -> classify (data question or conversational?)
//     -> check geographic scope using the model
//     -> model call 1: schema + question -> SQL
//     -> validate SQL (SELECT-only, known tables/columns, row cap)
//     -> execute against the read-only SQLite file
//     -> zero rows?  short-circuit, no second model call
//     -> model call 2: rows -> natural language
//     -> answer
//
// Every stage reports its status so the frontend can show progress while the
// final answer streams.

import { complete, modelConfig, streamComplete, type ChatMessage } from './client'
import {
  CONVERSATIONAL_SYSTEM_PROMPT,
  INTERPRET_SYSTEM_PROMPT,
  LOCATION_SCOPE_SYSTEM_PROMPT,
  SQL_SYSTEM_PROMPT,
  interpretUserPrompt,
  sqlUserPrompt,
} from './prompts'
import { runSelect } from '@/lib/db/client'
import { validateSql } from '@/lib/db/validate'

export type Stage =
  | 'classifying'
  | 'checking_scope'
  | 'generating_sql'
  | 'validating_sql'
  | 'executing_sql'
  | 'interpreting'
  | 'done'
  | 'error'

export interface PipelineEvent {
  stage: Stage
  detail?: string
}

export interface PipelineResult {
  answer: string
  sql: string | null
  columns: string[]
  rows: unknown[][]
  rowCount: number
  /** True when the answer came from the zero-row short-circuit. */
  noData: boolean
  /** True when the question was conversational and no query was run. */
  conversational: boolean
  /** True when the model could not express the question as SQL. */
  unanswerable: boolean
  error?: string
}

export const NO_DATA_MESSAGE = 'The system could not find any matching results.'
export const UNANSWERABLE_MESSAGE = 'The system does not have the information needed to answer this question.'
export const OUT_OF_SCOPE_MESSAGE = 'This app only covers water and sanitation projects in Nairobi County.'
export const UNCERTAIN_LOCATION_MESSAGE = 'I cannot determine whether that location is in Nairobi County. Please ask again and specify the location and county.'

// Cheap pre-check: greetings and meta questions should not cost a SQL round-trip.
const CONVERSATIONAL_PATTERNS = [
  /^(hi|hey|hello|yo|good (morning|afternoon|evening))\b/i,
  /^(thanks|thank you|cheers|ok|okay|cool|great)\b/i,
  /^(who are you|what are you|what can you do|what do you do|help)\b/i,
  /^(bye|goodbye|see you)\b/i,
]

export function isConversational(question: string): boolean {
  const q = question.trim()
  if (q.length === 0) return true
  const dataWords = /\b(project|projects|fund|funding|budget|amount|cost|spend|status|contractor|location|beneficiar|household|population|water|sewer|sanitation|climate|drought|flood|year|count|how many|total|average|list|show|which|top)\b/i
  if (dataWords.test(q)) return false
  if (CONVERSATIONAL_PATTERNS.some((re) => re.test(q))) return true
  // A very short message with no data-ish vocabulary is treated as chat.
  return q.length < 25
}

// Strips markdown fences and stray prose the model may wrap around the SQL.
function extractSql(text: string): string {
  let s = text.trim()
  const fence = s.match(/```(?:sql)?\s*([\s\S]*?)```/i)
  if (fence) s = fence[1].trim()
  s = s.replace(/^sql\s*:?\s*/i, '').trim()
  s = s.replace(/;+\s*$/, '').trim()
  return s
}

export interface RunOptions {
  onEvent?: (event: PipelineEvent) => void
  /** Stream the final natural-language answer instead of returning it whole. */
  stream?: boolean
}

// Runs the pipeline and returns the finished result. When `stream` is set, the
// answer is also yielded through `onToken`.
export async function runPipeline(
  question: string,
  opts: RunOptions & { onToken?: (token: string) => void } = {}
): Promise<PipelineResult> {
  const emit = (stage: Stage, detail?: string) => opts.onEvent?.({ stage, detail })

  const empty: PipelineResult = {
    answer: '',
    sql: null,
    columns: [],
    rows: [],
    rowCount: 0,
    noData: false,
    conversational: false,
    unanswerable: false,
  }

  const cfg = modelConfig()
  if (!cfg) {
    return {
      ...empty,
      error: 'AI_API_KEY is not configured on the server.',
      answer: 'The assistant is not configured yet. Please set AI_API_KEY on the server.',
    }
  }

  // ---- conversational short-circuit -------------------------------------
  if (isConversational(question)) {
    emit('classifying', 'conversational')
    try {
      const answer = await complete(
        cfg,
        [
          { role: 'system', content: CONVERSATIONAL_SYSTEM_PROMPT },
          { role: 'user', content: question },
        ],
        { temperature: 0.4, maxTokens: 200 }
      )
      emit('done')
      return { ...empty, answer, conversational: true }
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      emit('error', message)
      return { ...empty, error: message, answer: 'I could not reach the model just now. Please try again.' }
    }
  }

  // ---- geographic scope -----------------------------------------------
  emit('checking_scope')
  let scope: string
  try {
    scope = await complete(
      cfg,
      [
        { role: 'system', content: LOCATION_SCOPE_SYSTEM_PROMPT },
        { role: 'user', content: question },
      ],
      { temperature: 0, maxTokens: 1200 }
    )
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    emit('error', message)
    return { ...empty, error: `Location check: ${message}`, answer: 'I could not check the location. Please try again.' }
  }

  if (scope === 'OUT_OF_SCOPE') {
    emit('done', 'outside Nairobi County')
    return { ...empty, answer: OUT_OF_SCOPE_MESSAGE }
  }
  if (scope === 'UNCERTAIN') {
    emit('done', 'location uncertain')
    return { ...empty, answer: UNCERTAIN_LOCATION_MESSAGE }
  }
  if (scope !== 'IN_SCOPE') {
    const message = 'Location scope check returned an invalid response.'
    emit('error', message)
    return { ...empty, error: message, answer: 'I could not check the location. Please try again.' }
  }

  // ---- model call: question -> SQL --------------------------------------
  emit('generating_sql')
  let rawSql: string
  try {
    rawSql = await complete(
      cfg,
      [
        { role: 'system', content: SQL_SYSTEM_PROMPT },
        { role: 'user', content: sqlUserPrompt(question) },
      ],
      { temperature: 0, maxTokens: 600 }
    )
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    emit('error', message)
    return { ...empty, error: `SQL generation: ${message}`, answer: 'I could not generate a query just now. Please try again.' }
  }

  if (/CANNOT_ANSWER/i.test(rawSql)) {
    emit('done', 'unanswerable')
    return { ...empty, answer: UNANSWERABLE_MESSAGE, unanswerable: true }
  }

  const candidate = extractSql(rawSql)

  // ---- validate ----------------------------------------------------------
  emit('validating_sql')
  const validation = validateSql(candidate)
  if (!validation.ok) {
    emit('error', validation.reason)
    return {
      ...empty,
      error: `SQL rejected: ${validation.reason}`,
      answer: 'I could not answer that safely. Please rephrase the question.',
    }
  }

  // ---- execute -----------------------------------------------------------
  emit('executing_sql')
  let result: { columns: string[]; rows: unknown[][]; rowCount: number }
  try {
    result = runSelect(validation.sql)
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    emit('error', message)
    return {
      ...empty,
      sql: validation.sql,
      error: `SQL execution failed: ${message}`,
      answer: 'I could not run that query. Please rephrase the question.',
    }
  }

  // ---- zero-row short-circuit -------------------------------------------
  // The system prompt says not to send empty results back for interpretation.
  if (result.rowCount === 0) {
    emit('done', 'no rows')
    return {
      ...empty,
      sql: validation.sql,
      columns: result.columns,
      rows: [],
      rowCount: 0,
      noData: true,
      answer: NO_DATA_MESSAGE,
    }
  }

  // ---- model call 2: rows -> natural language ---------------------------
  emit('interpreting')
  const messages: ChatMessage[] = [
    { role: 'system', content: INTERPRET_SYSTEM_PROMPT },
    {
      role: 'user',
      content: interpretUserPrompt(question, result.columns, result.rows, result.rowCount >= 200),
    },
  ]

  let answer = ''
  try {
    if (opts.stream && opts.onToken) {
      for await (const token of streamComplete(cfg, messages, { temperature: 0.2, maxTokens: 900 })) {
        answer += token
        opts.onToken(token)
      }
      answer = answer.trim()
    } else {
      answer = await complete(cfg, messages, { temperature: 0.2, maxTokens: 900 })
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    emit('error', message)
    return {
      ...empty,
      sql: validation.sql,
      columns: result.columns,
      rows: result.rows,
      rowCount: result.rowCount,
      error: `Result interpretation: ${message}`,
      answer: 'I found the data but could not summarise it. Please try again.',
    }
  }

  emit('done')
  return {
    answer,
    sql: validation.sql,
    columns: result.columns,
    rows: result.rows,
    rowCount: result.rowCount,
    noData: false,
    conversational: false,
    unanswerable: false,
  }
}
