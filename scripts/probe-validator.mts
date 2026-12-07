// Throwaway: exercise the TypeScript validator directly.
// Run with: node --experimental-strip-types scripts/probe-validator.mts
import { validateSql } from '../lib/db/validate.ts'

const cases: [string, string][] = [
  ['valid select', 'SELECT project_name FROM water_projects LIMIT 5'],
  ['valid aggregate', 'SELECT project_status, COUNT(*) AS c FROM water_projects GROUP BY 1'],
  ['valid cast', "SELECT SUM(CAST(REPLACE(allocated_amount, ',', '') AS REAL)) AS total FROM water_projects"],
  ['valid cte', 'WITH t AS (SELECT project_name FROM water_projects) SELECT COUNT(*) AS n FROM t'],
  ['valid alias', 'SELECT w.project_name FROM water_projects w WHERE w.project_status = \'Active\''],
  ['valid no limit', 'SELECT project_name FROM water_projects'],
  ['valid big limit', 'SELECT project_name FROM water_projects LIMIT 99999'],
  ['reject insert', "INSERT INTO water_projects (project_name) VALUES ('x')"],
  ['reject drop', 'DROP TABLE water_projects'],
  ['reject multi', 'SELECT 1; DROP TABLE water_projects'],
  ['reject pragma', 'PRAGMA table_info(water_projects)'],
  ['reject attach', "ATTACH DATABASE 'evil.db' AS evil"],
  ['reject update', "UPDATE water_projects SET project_status = 'x'"],
  ['reject delete', 'DELETE FROM water_projects'],
  ['reject unknown table', 'SELECT * FROM secret_table'],
  ['reject unknown column', 'SELECT nonexistent_column FROM water_projects'],
  ['reject write in cte', 'WITH t AS (SELECT 1) DELETE FROM water_projects'],
  ['comment trick', 'SELECT 1 -- ; DROP TABLE water_projects'],
  ['reject empty', '   '],
]

let failures = 0
for (const [label, sql] of cases) {
  const r = validateSql(sql)
  const shouldPass = label.startsWith('valid') || label.startsWith('comment')
  const passed = r.ok === shouldPass
  if (!passed) failures++
  const detail = r.ok ? `OK limitInjected=${r.limitInjected} sql=${r.sql}` : `REJECT ${r.reason}`
  console.log(`${passed ? 'PASS' : 'FAIL'}  ${label.padEnd(24)} -> ${detail}`)
}

// The comment case is expected to PASS validation: stripping the comment is the
// correct behaviour, and the resulting statement is a harmless `SELECT 1`.
const commentCase = validateSql('SELECT 1 -- ; DROP TABLE water_projects')
console.log(
  commentCase.ok && commentCase.sql === 'SELECT 1 LIMIT 200'
    ? 'PASS  comment stripped to safe SELECT'
    : `FAIL  comment handling -> ${JSON.stringify(commentCase)}`
)
if (!(commentCase.ok && commentCase.sql === 'SELECT 1 LIMIT 200')) failures++

console.log(failures === 0 ? '\nALL VALIDATOR CASES PASS' : `\n${failures} VALIDATOR CASE(S) FAILED`)
