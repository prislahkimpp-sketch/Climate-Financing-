// Throwaway: drive the pipeline with a stubbed model so the SQL, validation,
// execution and zero-row short-circuit stages are exercised for real.
import { validateSql } from '../lib/db/validate.ts'
import { runSelect } from '../lib/db/client.ts'

// The exact SQL shapes the system prompt asks the model to produce.
const modelOutputs: [string, string][] = [
  ['count', 'SELECT COUNT(*) AS total_projects FROM water_projects'],
  [
    'total allocated',
    "SELECT SUM(CAST(REPLACE(allocated_amount, ',', '') AS REAL)) AS total_allocated FROM water_projects",
  ],
  [
    'by status',
    'SELECT project_status, COUNT(*) AS project_count FROM water_projects GROUP BY project_status ORDER BY project_count DESC',
  ],
  [
    'top 5 by allocation',
    "SELECT project_name, CAST(REPLACE(allocated_amount, ',', '') AS REAL) AS allocated FROM water_projects WHERE allocated_amount IS NOT NULL ORDER BY allocated DESC LIMIT 5",
  ],
  [
    'ongoing projects',
    "SELECT project_name, project_location FROM water_projects WHERE LOWER(project_status) = 'ongoing' LIMIT 20",
  ],
  [
    'zero rows (short-circuit)',
    "SELECT project_name FROM water_projects WHERE project_name = 'Nonexistent Project XYZ'",
  ],
  [
    'null-only column',
    'SELECT SUM(amount_spent) AS total_spent FROM water_projects',
  ],
]

for (const [label, sql] of modelOutputs) {
  const v = validateSql(sql)
  if (!v.ok) {
    console.log(`${label.padEnd(26)} VALIDATION FAILED: ${v.reason}`)
    continue
  }
  try {
    const r = runSelect(v.sql)
    const preview = r.rows.slice(0, 3).map((row) => row.join(' | ')).join('  //  ')
    console.log(`${label.padEnd(26)} ${r.rowCount} row(s)  cols=[${r.columns.join(',')}]`)
    if (preview) console.log(`${' '.repeat(26)} ${preview}`)
    if (r.rowCount === 0) console.log(`${' '.repeat(26)} -> pipeline would short-circuit to NO_DATA_MESSAGE`)
  } catch (e) {
    console.log(`${label.padEnd(26)} EXECUTION FAILED: ${e instanceof Error ? e.message : e}`)
  }
}
