// Server-only: the database schema, derived from the live SQLite file and
// cross-checked against assets/nairobi_water_projects_schema.txt.
//
// The schema block sent to the model is generated from the real database
// (PRAGMA table_info) so the prompt can never drift from the file on disk.
// The .txt asset is parsed too, and used to enrich the prompt with the sample
// values and nullability the scraper recorded.

import { readFileSync } from 'fs'
import path from 'path'
import { getDb } from './client'

export const SCHEMA_FILE = path.join(process.cwd(), 'assets', 'nairobi_water_projects_schema.txt')

export interface ColumnInfo {
  name: string
  type: string
  notNull: boolean
  samples: string[]
}

export interface TableInfo {
  name: string
  columns: ColumnInfo[]
  rowCount: number
}

export interface SchemaInfo {
  tables: TableInfo[]
  /** Lower-cased table name -> set of lower-cased column names. */
  allowlist: Map<string, Set<string>>
  /** The block injected into the SQL-generation prompt. */
  promptBlock: string
}

// ---------------------------------------------------------------- asset parse

interface AssetColumn {
  type: string
  nullsAllowed: boolean
  samples: string[]
}

// Parses the fixed-width table in the schema asset:
//   COLUMN NAME   TYPE   NULLS ALLOWED   SAMPLE VALUES
function parseSchemaAsset(): Map<string, AssetColumn> {
  const out = new Map<string, AssetColumn>()
  let text: string
  try {
    text = readFileSync(SCHEMA_FILE, 'utf8')
  } catch {
    return out
  }

  const lines = text.split(/\r?\n/)
  const headerIndex = lines.findIndex((l) => /^COLUMN NAME\s+TYPE\s+NULLS ALLOWED/.test(l.trim()))
  if (headerIndex === -1) return out

  for (let i = headerIndex + 1; i < lines.length; i++) {
    const line = lines[i]
    if (/^=+$/.test(line.trim())) break
    if (!line.trim()) continue
    const parts = line.trim().split(/\s{2,}/)
    if (parts.length < 3) continue
    const [name, type, nulls, ...rest] = parts
    if (!/^(TEXT|REAL|INTEGER|BLOB|NUMERIC)$/i.test(type)) continue
    out.set(name.toLowerCase(), {
      type: type.toUpperCase(),
      nullsAllowed: /^YES$/i.test(nulls),
      samples: rest
        .join(' ')
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s && s !== 'NaN')
        .slice(0, 4),
    })
  }
  return out
}

// ---------------------------------------------------------------- introspection

let cache: SchemaInfo | null = null

export function getSchema(): SchemaInfo {
  if (cache) return cache

  const db = getDb()
  const asset = parseSchemaAsset()

  const objects = db.all(
    "SELECT name FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name"
  ) as { name: string }[]

  const tables: TableInfo[] = []
  const allowlist = new Map<string, Set<string>>()

  for (const { name } of objects) {
    const pragma = db.all(`PRAGMA table_info(${JSON.stringify(name)})`) as {
      name: string
      type: string
      notnull: number
    }[]
    const countRow = db.all(`SELECT COUNT(*) AS n FROM ${JSON.stringify(name)}`) as { n: number }[]

    const columns: ColumnInfo[] = pragma.map((c) => {
      const meta = asset.get(c.name.toLowerCase())
      return {
        name: c.name,
        type: (c.type || meta?.type || 'TEXT').toUpperCase(),
        notNull: c.notnull === 1 || (meta ? !meta.nullsAllowed : false),
        samples: meta?.samples ?? [],
      }
    })

    tables.push({ name, columns, rowCount: countRow[0]?.n ?? 0 })
    allowlist.set(name.toLowerCase(), new Set(columns.map((c) => c.name.toLowerCase())))
  }

  cache = { tables, allowlist, promptBlock: renderPromptBlock(tables) }
  return cache
}

// ---------------------------------------------------------------- prompt block

function renderPromptBlock(tables: TableInfo[]): string {
  const parts: string[] = []

  for (const t of tables) {
    const lines = t.columns.map((c) => {
      const bits = [`  ${c.name} ${c.type}`]
      if (c.notNull) bits.push('NOT NULL')
      if (c.samples.length > 0) bits.push(`e.g. ${c.samples.map((s) => JSON.stringify(s)).join(', ')}`)
      return bits.join('  ')
    })
    parts.push(
      [
        `TABLE ${t.name} (${t.rowCount} rows)`,
        ...lines,
      ].join('\n')
    )
  }

  return parts.join('\n\n')
}

// ---------------------------------------------------------------- helpers

export function tableNames(): string[] {
  return getSchema().tables.map((t) => t.name)
}

export function columnNames(table: string): Set<string> | undefined {
  return getSchema().allowlist.get(table.toLowerCase())
}

export function totalRows(): number {
  return getSchema().tables.reduce((n, t) => n + t.rowCount, 0)
}
