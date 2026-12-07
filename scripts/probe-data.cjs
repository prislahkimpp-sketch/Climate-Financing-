// Throwaway: inspect real data distribution to ground the prompt design.
const path = require('path')
const { Database } = require('node-sqlite3-wasm')

const db = new Database(path.join(process.cwd(), 'assets', 'nairobi_water_projects.db'), { readOnly: true })

const q = (label, sql) => {
  try {
    console.log(label, JSON.stringify(db.all(sql)))
  } catch (e) {
    console.log(label, 'ERROR', e.message)
  }
}

q('status:', 'SELECT project_status AS k, COUNT(*) AS c FROM water_projects GROUP BY 1 ORDER BY c DESC')
q('type:', 'SELECT project_type AS k, COUNT(*) AS c FROM water_projects GROUP BY 1 ORDER BY c DESC LIMIT 10')
q('allocated_not_null:', 'SELECT COUNT(*) AS n FROM water_projects WHERE allocated_amount IS NOT NULL')
q('budget_not_null:', 'SELECT COUNT(*) AS n FROM water_projects WHERE budget_amount IS NOT NULL')
q('contract_not_null:', 'SELECT COUNT(*) AS n FROM water_projects WHERE contract_amount IS NOT NULL')
q('spent_not_null:', 'SELECT COUNT(*) AS n FROM water_projects WHERE amount_spent IS NOT NULL')
q('allocated_samples:', 'SELECT allocated_amount FROM water_projects WHERE allocated_amount IS NOT NULL LIMIT 5')
q('approved_samples:', 'SELECT approved_amount FROM water_projects WHERE approved_amount IS NOT NULL LIMIT 5')
q('fy:', 'SELECT financial_year AS k, COUNT(*) AS c FROM water_projects GROUP BY 1 ORDER BY c DESC LIMIT 10')
q('funding:', 'SELECT funding_source AS k, COUNT(*) AS c FROM water_projects GROUP BY 1 ORDER BY c DESC LIMIT 10')
q('scraped:', 'SELECT date_scraped AS k, COUNT(*) AS c FROM water_projects GROUP BY 1 ORDER BY c DESC')
q('climate_risk:', 'SELECT climate_risk AS k, COUNT(*) AS c FROM water_projects GROUP BY 1 ORDER BY c DESC LIMIT 10')
q('locations:', 'SELECT project_location AS k, COUNT(*) AS c FROM water_projects GROUP BY 1 ORDER BY c DESC LIMIT 10')

db.close()
