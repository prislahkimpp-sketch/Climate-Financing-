// Dataset-level statistics, findings and the compact text digest that is fed
// to the AI model as grounding context.

import {
  cleanValue,
  firstReportedAmount,
  hasFinancialDisclosure,
  type Finding,
  type Flag,
  type Project,
} from './types'
import { duplicateGroups } from './rules'

export interface DatasetStats {
  total: number
  withFinancials: number
  withoutFinancials: number
  totalReportedValue: number
  disclosedFunders: string[]
  statusCounts: Record<string, number>
  typeCounts: Record<string, number>
}

export function countBy(projects: Project[], pick: (p: Project) => string): Record<string, number> {
  const out: Record<string, number> = {}
  for (const p of projects) {
    const key = cleanValue(pick(p)) || '(not disclosed)'
    out[key] = (out[key] ?? 0) + 1
  }
  return out
}

export function makeStats(projects: Project[]): DatasetStats {
  const withFin = projects.filter(hasFinancialDisclosure)
  const funders = new Set<string>()
  for (const p of projects) {
    const f = cleanValue(p.fundingSource)
    if (f) funders.add(f)
  }
  return {
    total: projects.length,
    withFinancials: withFin.length,
    withoutFinancials: projects.length - withFin.length,
    totalReportedValue: withFin.reduce((sum, p) => sum + (firstReportedAmount(p) ?? 0), 0),
    disclosedFunders: [...funders].sort(),
    statusCounts: countBy(projects, (p) => p.status),
    typeCounts: countBy(projects, (p) => p.type),
  }
}

export function datasetFindings(projects: Project[], flags: Map<string, Flag[]>): Finding[] {
  const findings: Finding[] = []
  const stats = makeStats(projects)

  if (stats.withoutFinancials > 0) {
    findings.push({
      severity: stats.withoutFinancials / stats.total > 0.4 ? 'HIGH' : 'MEDIUM',
      label: 'Majority of records disclose no financing figures',
      detail: `${stats.withoutFinancials} of ${stats.total} project records (${Math.round(
        (stats.withoutFinancials / stats.total) * 100
      )}%) publish no allocated, approved, budget or contract amount — the public cannot verify where climate-adaptation money is going.`,
      projectIds: projects.filter((p) => !hasFinancialDisclosure(p)).map((p) => p.id),
    })
  }

  const groups = duplicateGroups(projects)
  if (groups.length > 0) {
    for (const g of groups) {
      findings.push({
        severity: 'MEDIUM',
        label: `Same source page captured ${g.members.length} times with differing figures`,
        detail: `${g.members.map((m) => m.name).join(' and ')} were scraped from the same URL on different dates. Compare the amounts and confirm which record is current.`,
        projectIds: g.members.map((m) => m.id),
      })
    }
  }

  const financedNoReach = projects.filter(
    (p) => hasFinancialDisclosure(p) && p.householdsTargeted === null && p.populationTargeted === null
  )
  if (financedNoReach.length > 0) {
    findings.push({
      severity: 'MEDIUM',
      label: 'Financed projects report no community-reach figures',
      detail: `${financedNoReach.length} projects with disclosed financing list no households or population targeted/reached — the core question of who actually benefits from climate finance cannot be answered from these records.`,
      projectIds: financedNoReach.map((p) => p.id),
    })
  }

  const allFlags = [...flags.values()].flat()
  const high = allFlags.filter(
    (f) => f.severity === 'HIGH' && f.label !== 'No public financial disclosure'
  )
  if (high.length > 0) {
    const affected = projects.filter((p) =>
      (flags.get(p.id) ?? []).some((f) => f.severity === 'HIGH')
    )
    findings.push({
      severity: 'HIGH',
      label: `${high.length} high-priority oversight flags beyond the disclosure gap`,
      detail: `Affecting ${affected.length} projects. High flags: ${[...new Set(high.map((f) => f.label))].join('; ')}.`,
      projectIds: affected.map((p) => p.id),
    })
  }

  return findings
}

export function makeDigest(projects: Project[], stats: DatasetStats, findings: Finding[], flags: Map<string, Flag[]>): string {
  const lines: string[] = []
  lines.push(`DATASET OVERVIEW: ${stats.total} project records loaded from scraper output.`)
  lines.push(
    `- Financing disclosed: ${stats.withFinancials} records; no financing figures published: ${stats.withoutFinancials}. Sum of first-reported amounts: ${stats.totalReportedValue.toLocaleString('en-US')} (currency as reported by each source page).`
  )
  lines.push(`- Statuses: ${Object.entries(stats.statusCounts).map(([k, v]) => `${k} (${v})`).join(', ')}.`)
  lines.push(`- Project types: ${Object.entries(stats.typeCounts).map(([k, v]) => `${k} (${v})`).join(', ')}.`)
  if (findings.length > 0) {
    lines.push('AUTOMATED FINDINGS:')
    for (const f of findings) lines.push(`- [${f.severity}] ${f.label}: ${f.detail}`)
  }
  lines.push('PROJECT RECORDS (id | name | location | status | amounts reported | flags):')
  for (const p of projects) {
    const fl = (flags.get(p.id) ?? []).map((f) => `${f.severity}:${f.label}`).join('; ')
    const amount = firstReportedAmount(p)
    lines.push(`- ${p.id} | ${p.name} | ${p.location} | ${p.status} | ${amount !== null ? amount.toLocaleString('en-US') : 'none reported'} | ${fl || 'no flags'}`)
  }
  return lines.join('\n')
}

export interface ProjectLite {
  id: string
  name: string
  location: string
  type: string
  status: string
  fundingSource: string
  fileName: string
  rowNumber: number
  sourceUrl: string
  dateScraped: string
  reportedAmount: number | null
}

export function toLite(p: Project): ProjectLite {
  return {
    id: p.id,
    name: p.name,
    location: p.location,
    type: p.type,
    status: p.status,
    fundingSource: p.fundingSource,
    fileName: p.fileName,
    rowNumber: p.rowNumber,
    sourceUrl: p.sourceUrl,
    dateScraped: p.dateScraped,
    reportedAmount: firstReportedAmount(p),
  }
}
