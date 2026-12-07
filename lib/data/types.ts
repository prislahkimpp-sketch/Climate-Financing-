// Canonical, typed view of one row from any scraped dataset CSV dropped into /data.
// Every scraped file keeps its own column names; load.ts maps known headers onto
// these fields and preserves everything else in `raw` (keyed by slug).

export function slugify(v: string): string {
  return v
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

export function cleanValue(v: string | null | undefined): string {
  if (v === null || v === undefined) return ''
  const t = v.trim()
  if (!t || /^(n\/?a|na|-|—|none|null|)$/i.test(t)) return ''
  return t
}

export function parseNumber(v: string | null | undefined): number | null {
  const t = cleanValue(v)
  if (!t) return null
  const n = Number(t.replace(/[^0-9.-]/g, ''))
  return Number.isFinite(n) ? n : null
}

// Known CSV headers (from the scraper templates) mapped to canonical fields.
export const STRING_FIELDS: ReadonlyArray<readonly [string, string]> = [
  ['name', 'Project Name'],
  ['location', 'Project Location'],
  ['type', 'Project Type'],
  ['status', 'Project Status'],
  ['fundingSource', 'Funding Source'],
  ['contractorName', 'Contractor Name'],
  ['contractorId', 'Contractor ID'],
  ['tenderNumber', 'Tender Number'],
  ['contractAwardDate', 'Contract Award Date'],
  ['contractStartDate', 'Contract Start Date'],
  ['contractEndDate', 'Contract End Date'],
  ['contractStatus', 'Contract Status'],
  ['plannedCompletion', 'Planned Completion'],
  ['actualCompletion', 'Actual Completion'],
  ['completionStatus', 'Completion Status'],
  ['implementationStatus', 'Implementation Status'],
  ['expectedCompletionDate', 'Expected Completion Date'],
  ['actualCompletionDate', 'Actual Completion Date'],
  ['waterSource', 'Water Source'],
  ['waterCapacity', 'Water Capacity'],
  ['waterProduction', 'Water Production'],
  ['waterAccessStatus', 'Water Access Status'],
  ['waterQualityStatus', 'Water Quality Status'],
  ['vulnerableGroupsReached', 'Vulnerable Groups Reached'],
  ['genderImpact', 'Gender Impact'],
  ['climateRisk', 'Climate Risk'],
  ['climateRelatedIssue', 'Climate-Related Issue'],
  ['droughtExposure', 'Drought Exposure'],
  ['floodExposure', 'Flood Exposure'],
  ['environmentalImpact', 'Environmental Impact'],
  ['resilienceMeasure', 'Climate Resilience Measure'],
  ['adaptationMeasure', 'Adaptation Measure'],
  ['sourceUrl', 'Data Source URL'],
  ['dateScraped', 'Date Scraped'],
]

export const NUMERIC_FIELDS: ReadonlyArray<readonly [string, string]> = [
  ['financialYear', 'Financial Year'],
  ['allocated', 'Allocated Amount'],
  ['approved', 'Approved Amount'],
  ['budget', 'Budget Amount'],
  ['contract', 'Contract Amount'],
  ['disbursed', 'Amount Disbursed'],
  ['spent', 'Amount Spent'],
  ['paid', 'Amount Paid'],
  ['remaining', 'Remaining Balance'],
  ['delayDays', 'Delay Days'],
  ['householdsTargeted', 'Households Targeted'],
  ['householdsReached', 'Households Reached'],
  ['populationTargeted', 'Population Targeted'],
  ['populationReached', 'Population Reached'],
  ['womenBeneficiaries', 'Women Beneficiaries'],
  ['menBeneficiaries', 'Men Beneficiaries'],
  ['girlsBeneficiaries', 'Girls Beneficiaries'],
  ['boysBeneficiaries', 'Boys Beneficiaries'],
  ['femaleHeadedHouseholds', 'Female-Headed Households'],
]

export interface Project {
  id: string
  fileName: string
  rowNumber: number
  name: string
  location: string
  type: string
  status: string
  fundingSource: string
  financialYear: number | null
  allocated: number | null
  approved: number | null
  budget: number | null
  contract: number | null
  disbursed: number | null
  spent: number | null
  paid: number | null
  remaining: number | null
  contractorName: string
  contractorId: string
  tenderNumber: string
  contractAwardDate: string
  contractStartDate: string
  contractEndDate: string
  contractStatus: string
  plannedCompletion: string
  actualCompletion: string
  completionStatus: string
  implementationStatus: string
  delayDays: number | null
  expectedCompletionDate: string
  actualCompletionDate: string
  waterSource: string
  waterCapacity: string
  waterProduction: string
  householdsTargeted: number | null
  householdsReached: number | null
  populationTargeted: number | null
  populationReached: number | null
  waterAccessStatus: string
  waterQualityStatus: string
  womenBeneficiaries: number | null
  menBeneficiaries: number | null
  girlsBeneficiaries: number | null
  boysBeneficiaries: number | null
  femaleHeadedHouseholds: number | null
  vulnerableGroupsReached: string
  genderImpact: string
  climateRisk: string
  climateRelatedIssue: string
  droughtExposure: string
  floodExposure: string
  environmentalImpact: string
  resilienceMeasure: string
  adaptationMeasure: string
  sourceUrl: string
  dateScraped: string
  raw: Record<string, string>
}

export function firstReportedAmount(p: Project): number | null {
  for (const v of [p.allocated, p.approved, p.budget, p.contract]) {
    if (v !== null && v !== undefined) return v
  }
  return null
}

export function hasFinancialDisclosure(p: Project): boolean {
  return firstReportedAmount(p) !== null
}

export function normalizeName(v: string): string {
  return cleanValue(v).toLowerCase().replace(/\s+/g, ' ').trim()
}

// Loose date formatter: handles ISO (2026-08-31) and US Excel (12/31/2007 12:00:00 AM).
export function prettyDate(v: string | null | undefined): string {
  const t = cleanValue(v)
  if (!t) return ''
  const m = t.match(/(\d{4})-(\d{2})-(\d{2})/)
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    return Number.isNaN(d.getTime()) ? t : d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
  }
  const u = t.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  if (u) {
    const d = new Date(Number(u[3]), Number(u[1]) - 1, Number(u[2]))
    return Number.isNaN(d.getTime()) ? t : d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
  }
  return t
}

export function fmtMoney(n: number | null | undefined): string {
  return n === null || n === undefined || Number.isNaN(n)
    ? '—'
    : n.toLocaleString('en-US')
}


export type Severity = 'HIGH' | 'MEDIUM' | 'INFO'

export interface Flag {
  severity: Severity
  label: string
  detail: string
}

export interface Finding {
  severity: Severity
  label: string
  detail: string
  projectIds: string[]
}

export const SEVERITY_ORDER: Severity[] = ['HIGH', 'MEDIUM', 'INFO']

export function severityRank(s: Severity): number {
  return SEVERITY_ORDER.indexOf(s)
}
