// Throwaway: exercise the validator and the DB layer without the model.
const path = require('path')
const { Database } = require('node-sqlite3-wasm')

const db = new Database(path.join(process.cwd(), 'assets', 'nairobi_water_projects.db'), { readOnly: true })

const cases = [
  ['valid select', 'SELECT project_name FROM water_projects LIMIT 5'],
  ['valid aggregate', "SELECT project_status, COUNT(*) AS c FROM water_projects GROUP BY 1"],
  ['valid cast', "SELECT SUM(CAST(REPLACE(allocated_amount, ',', '') AS REAL)) AS total FROM water_projects"],
  ['valid cte', 'WITH t AS (SELECT project_name FROM water_projects) SELECT COUNT(*) AS n FROM t'],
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
]

for (const [label, sql] of cases) {
  let outcome
  try {
    const rows = db.all(sql)
    outcome = `EXECUTED (${rows.length} rows)`
  } catch (e) {
    outcome = `BLOCKED: ${e.message}`
  }
  console.log(`${label.padEnd(24)} -> ${outcome}`)
}

db.close()
