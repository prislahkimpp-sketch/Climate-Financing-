// Deterministic oversight rules. These stand in for — and validate — the
// fine-tuned model: every flag is a testable, explainable condition.

import {
  cleanValue,
  firstReportedAmount,
  hasFinancialDisclosure,
  normalizeName,
  prettyDate,
  type Flag,
  type Project,
} from './types'

export interface DuplicateGroup {
  key: string
  url: string
  members: Project[]
}

// "Water and Sanitation Service Improvement Project (WaSSIP)" -> "water and
// sanitation service improvement project", so case/formatting drift between
// scrape runs still matches.
function baseName(v: string): string {
  return normalizeName(v)
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function duplicateGroups(projects: Project[]): DuplicateGroup[] {
  const byKey = new Map<string, Project[]>()
  for (const p of projects) {
    const url = cleanValue(p.sourceUrl)
    if (!url) continue
    const key = `${normalizeName(url)}|${baseName(p.name)}`
    const list = byKey.get(key) ?? []
    list.push(p)
    byKey.set(key, list)
  }
  return [...byKey.entries()]
    .filter(([, list]) => list.length > 1)
    .map(([key, list]) => ({ key, url: list[0].sourceUrl, members: list }))
}

function groupFor(groupMap: Map<string, DuplicateGroup>, p: Project): DuplicateGroup | undefined {
  const url = cleanValue(p.sourceUrl)
  return url ? groupMap.get(`${normalizeName(url)}|${baseName(p.name)}`) : undefined
}

export function isOngoing(p: Project): boolean {
  return /ongoing|active|in progress/i.test(p.status) || /ongoing|in progress/i.test(p.implementationStatus)
}

export function isClosed(p: Project): boolean {
  return /closed|complete|done/i.test(p.status) || /completed|done/i.test(p.completionStatus)
}

function noDisclosureFlag(p: Project): Flag | null {
  if (hasFinancialDisclosure(p)) return null
  const sev = isOngoing(p) ? 'HIGH' : 'MEDIUM'
  const org = p.sourceUrl.includes('nairobiwater.co.ke') ? 'Nairobi City Water and Sewerage Company' : 'the publisher'
  return {
    severity: sev,
    label: 'No public financial disclosure',
    detail: `No allocated, approved, budget or contract figure is published for this project. With public money involved, ask ${org} to release the project's budget line, contract award and payment records.`,
  }
}

function reScrapeFlag(p: Project, group: DuplicateGroup | undefined): Flag | null {
  if (!group || group.members.length < 2) return null
  const dates = group.members.map((m) => prettyDate(m.dateScraped) || 'unknown date').join(', ')
  const amountDiff = group.members
    .map((m) => `${cleanValue(m.name).toUpperCase()} (${prettyDate(m.dateScraped) || '?'}: ${m.allocated !== null ? firstReportedAmount(m) : 'not stated'})`)
    .join(' vs ')
  return {
    severity: 'MEDIUM',
    label: 'Re-scraped record — figures conflict',
    detail: `This project was captured ${group.members.length} times from the same source page (scraped ${dates}). Disclosed figures differ between captures (${amountDiff}). Treat the newest capture as provisional and ask the publisher which record is authoritative.`,
  }
}

function closedWithoutEvidenceFlag(p: Project): Flag | null {
  const closed = isClosed(p)
  if (!closed) return null
  const hasEvidence =
    cleanValue(p.actualCompletionDate) ||
    cleanValue(p.actualCompletion) ||
    cleanValue(p.completionStatus)
  if (hasEvidence) return null
  return {
    severity: 'MEDIUM',
    label: 'Closed project lacks completion evidence',
    detail: `Recorded as ${p.status}, but no completion date or completion status is published. Request the completion certificate, valuation report and handover documents.`,
  }
}

function noTimelineFlag(p: Project): Flag | null {
  if (!isOngoing(p) || !hasFinancialDisclosure(p)) return null
  const hasDates =
    cleanValue(p.contractAwardDate) ||
    cleanValue(p.contractStartDate) ||
    cleanValue(p.contractEndDate) ||
    cleanValue(p.expectedCompletionDate) ||
    cleanValue(p.plannedCompletion)
  if (hasDates) return null
  return {
    severity: 'MEDIUM',
    label: 'Ongoing project without public timeline',
    detail: 'No contract award, start, end or expected-completion dates are published. A stalled project becomes visible only if the schedule is on the record — ask for the baseline schedule and current progress report.',
  }
}

function climateAdaptationGapFlag(p: Project): Flag | null {
  const risk =
    /high|significant|severe|major/i.test(p.climateRisk) ||
    /high|significant|severe|major/i.test(p.droughtExposure) ||
    /high|significant|severe|major/i.test(p.floodExposure)
  const mitigation = cleanValue(p.resilienceMeasure) || cleanValue(p.adaptationMeasure)
  if (!risk || mitigation) return null
  return {
    severity: 'INFO',
    label: 'Climate risk noted without adaptation measure',
    detail: 'High exposure to climate hazards is recorded, but no resilience or adaptation measure is listed. Clarify how the design accounts for floods/drought in an informal-settlement context.',
  }
}

function suspiciousClassificationFlag(p: Project): Flag | null {
  if (!/hiv|aids|health/i.test(p.name)) return null
  return {
    severity: 'INFO',
    label: 'Possible classification error in scrape',
    detail: 'This project appears to be a health-sector initiative but was scraped under a water/WASH classification. Trace the scraper mapping before using this row in a water-finance analysis.',
  }
}

export function detectFlags(projects: Project[]): Map<string, Flag[]> {
  const groups = new Map(duplicateGroups(projects).map((g) => [g.key, g]))
  const out = new Map<string, Flag[]>()
  for (const p of projects) {
    const flags = [
      noDisclosureFlag(p),
      reScrapeFlag(p, groupFor(groups, p)),
      closedWithoutEvidenceFlag(p),
      noTimelineFlag(p),
      climateAdaptationGapFlag(p),
      suspiciousClassificationFlag(p),
    ].filter((f): f is Flag => f !== null)
    out.set(p.id, flags)
  }
  return out
}

export function countFlags(flags: Flag[] | undefined, sev: 'HIGH' | 'MEDIUM' | 'INFO'): number {
  return (flags ?? []).filter((f) => f.severity === sev).length
}

export function detectFlagsFor(p: Project, all: Project[]): Flag[] {
  return detectFlags(all).get(p.id) ?? []
}

// Journalistic follow-ups, one per flag, phrased as questions a reporter would ask.
export function storyLeads(p: Project, flags: Flag[]): string[] {
  const leads: string[] = []
  const org =
    p.sourceUrl.includes('nairobiwater.co.ke')
      ? 'Nairobi City Water and Sewerage Company'
      : p.fundingSource || 'the funding agency'
  for (const f of flags) {
    switch (f.label) {
      case 'No public financial disclosure':
        leads.push(
          `No budget or contract figure is public for ${p.name}. Which official at ${org} can confirm the project's total cost and current funding — and will they answer on the record?`
        )
        leads.push(
          `Kenya's Access to Information Act (2016) lets journalists request public records. What budget line funds ${p.name}, and which county or national vote has been charged so far?`
        )
        break
      case 'Re-scraped record — figures conflict':
        leads.push(
          `The source page for ${p.name} changed between scrapes — which figure is live today, and why did the published amount change? Ask ${org} for the version history.`
        )
        break
      case 'Closed project lacks completion evidence':
        leads.push(
          `${p.name} is recorded as closed, but no completion date is public. Who signed off the works, and can ${org} share the completion certificate and valuation?`
        )
        break
      case 'Ongoing project without public timeline':
        leads.push(
          `No schedule is public for ${p.name}. Ask ${org} for the contract start date and expected completion — then check in 90 days whether it has moved.`
        )
        break
      case 'Climate risk noted without adaptation measure':
        leads.push(
          `${p.name} sits in a climate-exposed area with no listed adaptation measure. Has the design been climate-proofed, and who approved the risk assessment?`
        )
        break
      case 'Possible classification error in scrape':
        leads.push(
          `Is ${p.name} actually a water/climate-finance project? Confirm the project's real sector classification with the funder before it is counted in any water-finance total.`
        )
        break
    }
  }
  if (leads.length === 0) {
    leads.push('No flags on this record — the next verification step is a site visit and a direct request for progress documents.')
  }
  return leads
}

