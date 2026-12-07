// Server-only: loads every CSV in /data (scraper output) into canonical Projects.
// Never import this from a client component.

import { readdirSync, readFileSync, statSync } from 'fs'
import path from 'path'
import { parse } from 'csv-parse/sync'
import {
  cleanValue,
  NUMERIC_FIELDS,
  parseNumber,
  STRING_FIELDS,
  slugify,
  type Project,
} from './types'

export const DATA_DIR = path.join(process.cwd(), 'data')

export interface DataFileMeta {
  fileName: string
  rows: number
  scrapedOn: string[]
}

export interface Dataset {
  projects: Project[]
  files: DataFileMeta[]
}

function signature(): string {
  try {
    const names = readdirSync(DATA_DIR).filter((f) => f.toLowerCase().endsWith('.csv')).sort()
    return names
      .map((f) => {
        const st = statSync(path.join(DATA_DIR, f))
        return `${f}:${st.mtimeMs}:${st.size}`
      })
      .join('|')
  } catch {
    return ''
  }
}

let cache: { sig: string; data: Dataset } | null = null

function parseCsvFile(fileName: string): { rows: Record<string, string>[]; rawText: string } {
  const full = path.join(DATA_DIR, fileName)
  let text = readFileSync(full, 'utf8')
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
  const rows = parse(text, {
    columns: true,
    bom: true,
    skip_empty_lines: true,
    relax_column_count: true,
    trim: true,
  }) as Record<string, string>[]
  return { rows, rawText: text }
}

function toProject(rec: Record<string, string>, fileName: string, rowNumber: number, index: number): Project {
  const vals = new Map<string, string>()
  for (const [k, v] of Object.entries(rec)) vals.set(slugify(k), cleanValue(v))
  const get = (slug: string) => vals.get(slug) ?? ''
  const out: Record<string, unknown> = {
    id: `prj-${String(index + 1).padStart(2, '0')}`,
    fileName,
    rowNumber,
    raw: Object.fromEntries(vals),
  }
  for (const [key, header] of STRING_FIELDS) out[key] = get(slugify(header))
  for (const [key, header] of NUMERIC_FIELDS) out[key] = parseNumber(get(slugify(header)))
  return out as unknown as Project
}

export function loadDataset(): Dataset {
  const sig = signature()
  if (cache && cache.sig === sig) return cache.data

  const names = readdirSync(DATA_DIR).filter((f) => f.toLowerCase().endsWith('.csv')).sort()
  const projects: Project[] = []
  const files: DataFileMeta[] = []

  for (const fileName of names) {
    try {
      const { rows } = parseCsvFile(fileName)
      const scraped = new Set<string>()
      rows.forEach((r, i) => {
        const scrapedOn = cleanValue(r['Date Scraped'])
        if (scrapedOn) scraped.add(scrapedOn)
        projects.push(toProject(r, fileName, i + 2, projects.length))
      })
      files.push({ fileName, rows: rows.length, scrapedOn: [...scraped].sort() })
    } catch (err) {
      console.warn(`[data] could not parse ${fileName}:`, err instanceof Error ? err.message : err)
    }
  }

  const data: Dataset = { projects, files }
  cache = { sig, data }
  return data
}
