// Throwaway inspection script for assets/nairobi_water_projects.db
const fs = require('fs')
const path = require('path')

const file = path.join(process.cwd(), 'assets', 'nairobi_water_projects.db')
const buf = fs.readFileSync(file)
const pageSize = buf.readUInt16BE(16)
const pageCount = buf.readUInt32BE(28)
console.log('file:', file)
console.log('size:', buf.length, 'pageSize:', pageSize, 'pages:', pageCount)

const page1 = buf.slice(0, pageSize).toString('latin1')
const start = page1.indexOf('CREATE TABLE')
const end = page1.indexOf(')', start)
console.log('--- sqlite_master tail after CREATE TABLE ---')
console.log(JSON.stringify(page1.slice(end, end + 160)))
console.log('--- hex ---')
console.log(buf.slice(end, end + 48).toString('hex'))
