// Python authenticates the request before sending it over this private pipe.
import { DatabaseSync } from 'node:sqlite'
import { aiRoute } from '../edge/study-ai.mjs'
import { readFileSync } from 'node:fs'
const { owner, admin, action, method, data, path } = JSON.parse(readFileSync(0, 'utf8'))
const db = new DatabaseSync(path)
db.exec('PRAGMA foreign_keys=ON')
db.exec('PRAGMA busy_timeout=5000')
const sql = (query, ...params) => {
  const statement = db.prepare(query)
  return {
    first: () => statement.get(...params),
    all: () => ({ results: statement.all(...params) }),
    run: () => ({ meta: statement.run(...params) }),
  }
}
const batch = (statements) => {
  db.exec('BEGIN IMMEDIATE')
  try {
    const results = statements.map((s) => s.run())
    db.exec('COMMIT')
    return results
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
const required = (kind, id) => {
  const row = sql(
    'SELECT value FROM records WHERE owner=? AND kind=? AND id=?',
    owner,
    kind,
    id,
  ).first()
  if (!row) throw Object.assign(Error('Study source unavailable.'), { aiStatus: 404 })
  return JSON.parse(row.value)
}
try {
  const result = await aiRoute({
    owner,
    admin,
    action,
    method,
    data,
    sql,
    batch,
    required,
    table: 'records',
    env: process.env,
  })
  if (result.headers.get('content-type') === 'application/x-ndjson') {
    for await (const bytes of result.body) process.stdout.write(bytes)
  } else process.stdout.write(JSON.stringify([result.status, await result.json()]))
} finally {
  db.close()
}
