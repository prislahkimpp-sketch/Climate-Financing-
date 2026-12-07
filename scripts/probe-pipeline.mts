// Throwaway: exercise the full pipeline against the real database.
import { runPipeline, isConversational } from '../lib/ai/pipeline.ts'
import { getSchema } from '../lib/db/schema.ts'

const schema = getSchema()
console.log(
  'tables:',
  schema.tables.map((t) => `${t.name}(${t.rowCount} rows, ${t.columns.length} cols)`).join(', ')
)
console.log('prompt block lines:', schema.promptBlock.split('\n').length)
console.log('prompt block head:\n' + schema.promptBlock.split('\n').slice(0, 4).join('\n'))
console.log()

const conv = ['hi', 'hello there', 'thanks!', 'what can you do', 'ok']
const data = [
  'how many projects are there',
  'total allocated amount',
  'which projects are ongoing',
  'top 5 projects by allocated amount',
]
console.log('conversational classification:')
for (const q of conv) console.log(`  ${isConversational(q) ? 'CHAT ' : 'DATA '} ${q}`)
for (const q of data) console.log(`  ${isConversational(q) ? 'CHAT ' : 'DATA '} ${q}`)
console.log()

const result = await runPipeline('how many projects are there')
console.log('pipeline without key:', JSON.stringify({ answer: result.answer, error: result.error }, null, 1))
