// Throwaway: verify node-sqlite3-wasm can open the asset DB read-only and query it.
const path = require('path')
const { Database } = require('node-sqlite3-wasm')

const file = path.join(process.cwd(), 'assets', 'nairobi_water_projects.db')
const db = new Database(file, { readOnly: true })

const tables = db.all("SELECT name, type FROM sqlite_master WHERE type IN ('table','view')")
console.log('objects:', JSON.stringify(tables))

const count = db.all('SELECT COUNT(*) AS n FROM water_projects')
console.log('rows:', JSON.stringify(count))

const sample = db.all('SELECT project_name, project_status, allocated_amount FROM water_projects LIMIT 3')
console.log('sample:', JSON.stringify(sample, null, 1))

const cols = db.all('PRAGMA table_info(water_projects)')
console.log('col count:', cols.length)

// confirm writes are rejected
try {
  db.run("INSERT INTO water_projects (project_name) VALUES ('x')")
  console.log('WRITE SUCCEEDED - BAD')
} catch (e) {
  console.log('write rejected:', e.message)
}

db.close()
