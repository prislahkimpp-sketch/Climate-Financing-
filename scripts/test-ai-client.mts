import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { complete } from '../lib/ai/client.ts'

const config = { baseUrl: 'http://localhost', apiKey: 'test', model: 'test' }
const messages = [{ role: 'user' as const, content: 'test' }]

test('reports when reasoning exhausts the output budget without text', async () => {
  const fetchMock = mock.method(globalThis, 'fetch', async () =>
    Response.json({ choices: [{ finish_reason: 'length', message: { content: '' } }] })
  )
  try {
    await assert.rejects(complete(config, messages), /output token limit/)
  } finally {
    fetchMock.mock.restore()
  }
})

test('rejects whitespace-only responses and preserves valid text', async () => {
  const fetchMock = mock.method(globalThis, 'fetch', async () =>
    Response.json({ choices: [{ finish_reason: 'stop', message: { content: '  ' } }] })
  )
  try {
    await assert.rejects(complete(config, messages), /empty model response/)
    fetchMock.mock.mockImplementation(async () =>
      Response.json({ choices: [{ finish_reason: 'stop', message: { content: ' IN_SCOPE ' } }] })
    )
    assert.equal(await complete(config, messages), 'IN_SCOPE')
  } finally {
    fetchMock.mock.restore()
  }
})
