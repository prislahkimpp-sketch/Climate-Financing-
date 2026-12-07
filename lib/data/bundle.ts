// Composes the dataset + derived analysis into one server-side bundle.
// Pages and API routes call getBundle(); never import this from client code.

import { loadDataset, type Dataset } from './load'
import {
  datasetFindings,
  makeDigest,
  makeStats,
  type DatasetStats,
} from './stats'
import { detectFlags } from './rules'
import type { Finding, Flag, Project } from './types'

export interface Bundle {
  dataset: Dataset
  projects: Project[]
  flags: Map<string, Flag[]>
  stats: DatasetStats
  findings: Finding[]
  digest: string
}

export function getBundle(): Bundle {
  const dataset = loadDataset()
  const flags = detectFlags(dataset.projects)
  const stats = makeStats(dataset.projects)
  const findings = datasetFindings(dataset.projects, flags)
  const digest = makeDigest(dataset.projects, stats, findings, flags)
  return { dataset, projects: dataset.projects, flags, stats, findings, digest }
}
