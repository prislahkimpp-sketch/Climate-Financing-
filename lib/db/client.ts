// Server-only: read-only SQLite connection to the project database.
//
// Uses node-sqlite3-wasm (pure WebAssembly) rather than better-sqlite3 so the
// app installs without a native build toolchain. The connection is opened with
// readOnly: true, so even a query that slipped past the SQL validator cannot
// mutate the file — SQLite itself rejects the write.

import path from 'path'
import { Database } from 'node-sqlite3-wasm'

export const DB_FILE = path.join(process.cwd(), 'assets', 'nairobi_water_projects.db')

let handle: Database | null = null

export function getDb(): Database {
  if (!handle) {
    handle = new Database(DB_FILE, { readOnly: true })
  }
  return handle
}

export interface QueryResult {
  columns: string[]
  rows: unknown[][]
  rowCount: number
}

// Runs a validated SELECT and returns a plain, JSON-safe result.
export function runSelect(sql: string): QueryResult {
  const db = getDb()
  const raw = db.all(sql) as Record<string, unknown>[]
  const columns = raw.length > 0 ? Object.keys(raw[0]) : []
  const rows = raw.map((r) => columns.map((c) => r[c]))
  return { columns, rows, rowCount: raw.length }
}

export function closeDb(): void {
  if (handle) {
    handle.close()
    handle = null
  }
}
