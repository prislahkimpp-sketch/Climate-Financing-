// Server-only: validates SQL produced by the model before it is executed.
//
// Defence in depth — three independent layers:
//   1. this validator (single statement, SELECT-only, known tables/columns)
//   2. the read-only SQLite connection in ./client (writes rejected by SQLite)
//   3. a row cap applied to the result set
//
// The validator is deliberately conservative: anything it cannot prove safe is
// rejected, and the caller falls back to a plain "cannot answer" response.

import { getSchema } from './schema'

export const MAX_ROWS = 200

export interface ValidationOk {
  ok: true
  sql: string
  /** True when the validator appended a LIMIT the model did not write. */
  limitInjected: boolean
}

export interface ValidationFail {
  ok: false
  reason: string
}

export type ValidationResult = ValidationOk | ValidationFail

// Keywords that must never appear as a statement verb. Checked against the
// statement after comments and string literals are stripped, so a project
// literally named "Drop Zone" does not trip the check.
//
// Note: `replace` is deliberately absent — REPLACE() is a scalar string
// function the model needs for the comma-stripping casts, and the write form
// (REPLACE INTO) is already blocked by the SELECT-only check on the verb.
const FORBIDDEN = [
  'insert',
  'update',
  'delete',
  'drop',
  'alter',
  'create',
  'attach',
  'detach',
  'pragma',
  'vacuum',
  'reindex',
  'analyze',
  'begin',
  'commit',
  'rollback',
  'savepoint',
  'release',
  'grant',
  'revoke',
]

// Strips SQL comments and string literals so keyword scanning cannot be fooled
// by content inside a quoted value, and so a `;` inside a string is not read as
// a statement separator.
//
// Returns two views of the same statement:
//   masked  — literals/comments replaced by spaces, used for keyword scanning
//   cleaned — literals/comments removed, used as the SQL we actually execute
// Keeping them separate matters: the masked view must preserve character
// offsets so a LIMIT can be spliced back into the original statement.
function stripLiteralsAndComments(sql: string): { masked: string; cleaned: string } {
  let masked = ''
  let cleaned = ''
  let i = 0

  while (i < sql.length) {
    const ch = sql[i]
    const next = sql[i + 1]

    if (ch === '-' && next === '-') {
      while (i < sql.length && sql[i] !== '\n') {
        masked += ' '
        i++
      }
      continue
    }
    if (ch === '/' && next === '*') {
      masked += '  '
      i += 2
      while (i < sql.length && !(sql[i] === '*' && sql[i + 1] === '/')) {
        masked += ' '
        i++
      }
      if (i < sql.length) {
        masked += '  '
        i += 2
      }
      continue
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch
      const start = i
      i++
      while (i < sql.length) {
        if (sql[i] === quote) {
          if (sql[i + 1] === quote) {
            i += 2
            continue
          }
          i++
          break
        }
        i++
      }
      // Preserve the literal verbatim in the executable SQL, but blank it out
      // in the masked view so its contents cannot trip keyword scanning.
      cleaned += sql.slice(start, i)
      masked += ' '.repeat(i - start)
      continue
    }
    masked += ch
    cleaned += ch
    i++
  }

  return { masked, cleaned }
}

// Splits on top-level semicolons (literals/comments already stripped).
function splitStatements(sql: string): string[] {
  return sql
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
}

// Collects identifiers that follow FROM / JOIN so we can check the model only
// reads tables that exist. CTE names are collected separately and treated as
// known, since `WITH t AS (...) SELECT ... FROM t` is legitimate.
function referencedTables(sql: string): string[] {
  const found: string[] = []
  const re = /\b(?:from|join)\s+([A-Za-z_][A-Za-z0-9_]*)/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(sql)) !== null) found.push(m[1].toLowerCase())
  return found
}

// Names introduced by a WITH clause, e.g. `WITH recent AS (...)`.
function cteNames(sql: string): Set<string> {
  const names = new Set<string>()
  const re = /\b(?:with|,)\s+([A-Za-z_][A-Za-z0-9_]*)\s+as\s*\(/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(sql)) !== null) names.add(m[1].toLowerCase())
  return names
}

export function validateSql(rawSql: string): ValidationResult {
  if (typeof rawSql !== 'string' || rawSql.trim().length === 0) {
    return { ok: false, reason: 'empty SQL' }
  }

  const { masked, cleaned } = stripLiteralsAndComments(rawSql)
  const statements = splitStatements(masked)

  if (statements.length === 0) return { ok: false, reason: 'no statement found' }
  if (statements.length > 1) {
    return { ok: false, reason: 'multiple statements are not allowed' }
  }

  const statement = statements[0]
  const firstWord = (statement.match(/^[A-Za-z_]+/) ?? [''])[0].toLowerCase()

  if (firstWord !== 'select' && firstWord !== 'with') {
    return { ok: false, reason: `only SELECT queries are allowed (got "${firstWord || 'unknown'}")` }
  }

  // A CTE may still contain a write verb; scan the whole statement.
  for (const word of FORBIDDEN) {
    if (new RegExp(`\\b${word}\\b`, 'i').test(statement)) {
      return { ok: false, reason: `forbidden keyword "${word}"` }
    }
  }

  const schema = getSchema()
  const known = new Set(schema.allowlist.keys())
  const ctes = cteNames(statement)

  for (const table of referencedTables(statement)) {
    if (known.has(table) || ctes.has(table)) continue
    return { ok: false, reason: `unknown table "${table}"` }
  }

  // Reject column references that do not exist on any known table. This catches
  // hallucinated columns before execution instead of surfacing a SQL error.
  const allColumns = new Set<string>()
  for (const cols of schema.allowlist.values()) for (const c of cols) allColumns.add(c)

  const aliases = new Set<string>()
  for (const m of statement.matchAll(/\bas\s+([A-Za-z_][A-Za-z0-9_]*)/gi)) aliases.add(m[1].toLowerCase())

  const qualified = new Set<string>()
  for (const m of statement.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)\b/g)) {
    qualified.add(m[2].toLowerCase())
  }

  const sqlKeywords = new Set([
    'select', 'from', 'where', 'group', 'by', 'order', 'having', 'limit', 'offset', 'as', 'and', 'or',
    'not', 'null', 'is', 'in', 'like', 'between', 'case', 'when', 'then', 'else', 'end', 'distinct',
    'count', 'sum', 'avg', 'min', 'max', 'round', 'cast', 'real', 'integer', 'text', 'asc', 'desc',
    'join', 'left', 'right', 'inner', 'outer', 'on', 'with', 'union', 'all', 'coalesce', 'ifnull',
    'nullif', 'abs', 'length', 'lower', 'upper', 'trim', 'replace', 'substr', 'group_concat',
    'total', 'printf', 'date', 'strftime', 'julianday', 'true', 'false', 'over', 'partition', 'row_number',
    'rank', 'dense_rank', 'filter', 'exists', 'any', 'some', 'values', 'recursive', 'using', 'natural',
    'cross', 'full', 'collate', 'nocase', 'binary', 'escape', 'glob', 'regexp', 'iif', 'sign', 'ceil',
    'floor', 'power', 'sqrt', 'exp', 'ln', 'log', 'mod', 'random', 'hex', 'quote', 'typeof', 'unicode',
    'char', 'instr', 'ltrim', 'rtrim', 'zeroblob', 'changes', 'last_insert_rowid', 'sqlite_version',
  ])

  const bareIdentifiers = new Set<string>()
  for (const m of statement.matchAll(/(?<![.\w])([A-Za-z_][A-Za-z0-9_]*)\b/g)) {
    bareIdentifiers.add(m[1].toLowerCase())
  }

  for (const ident of bareIdentifiers) {
    if (sqlKeywords.has(ident)) continue
    if (aliases.has(ident)) continue
    if (known.has(ident)) continue
    if (ctes.has(ident)) continue
    if (allColumns.has(ident)) continue
    if (qualified.has(ident)) continue
    // Unknown bare identifier: could be a table alias (e.g. `FROM water_projects w`).
    // Only reject when it is clearly a column-shaped reference we cannot resolve.
    const isAliasLike = new RegExp(`\\b(?:from|join)\\s+[A-Za-z_][A-Za-z0-9_]*\\s+${ident}\\b`, 'i').test(statement)
    if (isAliasLike) continue
    return { ok: false, reason: `unknown identifier "${ident}"` }
  }

  // Apply a row cap. If the model already wrote a LIMIT we keep it, but clamp it
  // down when it exceeds MAX_ROWS. The splice happens on the cleaned SQL so
  // string literals survive intact.
  const limitMatch = statement.match(/\blimit\s+(\d+)/i)
  let sql = cleaned.trim()
  let limitInjected = false

  if (limitMatch) {
    const n = Number(limitMatch[1])
    if (n > MAX_ROWS) {
      sql = sql.replace(/\blimit\s+\d+/i, `LIMIT ${MAX_ROWS}`)
    }
  } else {
    sql = `${sql} LIMIT ${MAX_ROWS}`
    limitInjected = true
  }

  return { ok: true, sql, limitInjected }
}
