import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import worker from '../dist/server/index.js'
export function fixture(config = {}) {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync('drizzle/0000_studywell.sql', 'utf8'))
  db.exec(readFileSync('drizzle/0001_learning.sql', 'utf8'))
  db.exec(readFileSync('drizzle/0002_classes.sql', 'utf8'))
  db.exec(readFileSync('drizzle/0003_gradebook.sql','utf8'))
  db.exec(readFileSync('drizzle/0004_support.sql','utf8'))
  db.exec(readFileSync('drizzle/0005_activity.sql','utf8'))
  db.exec(readFileSync('drizzle/0006_management.sql','utf8'))
  db.exec(readFileSync("drizzle/0007_study_ai.sql","utf8"))
  db.exec(readFileSync("drizzle/0008_privacy.sql","utf8"))
  db.exec(readFileSync("drizzle/0009_study_tools.sql","utf8"))
  db.exec(readFileSync("drizzle/0010_monetization.sql","utf8"))
  db.exec('PRAGMA foreign_keys=ON')
  const files = new Map()
  const DB = {
    prepare(query) {
      return {
        bind(...params) {
          const stmt = db.prepare(query)
          return {
            first: () => stmt.get(...params),
            all: () => ({ results: stmt.all(...params) }),
            run: () => ({ meta: stmt.run(...params) }),
          }
        },
      }
    },
    async batch(list) {
      db.exec('BEGIN')
      try {
        const res = list.map((s) => s.run())
        db.exec('COMMIT')
        return res
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    },
  }
  const BUCKET = {
    async put(k, data, metadata={}) {
      files.set(k, {body:data,...metadata})
    },
    async get(k) {
      return files.get(k) || null
    },
    async delete(k) {
      files.delete(k)
    },
  }
  function client(user = null) {
    let cookie = ''
    return async function fetchAPI(path, options = {}) {
      const headers = new Headers(options.headers)
      if (cookie) headers.set('cookie', cookie)
      if (user) headers.set('oai-authenticated-user-id', user)
      const request = new Request(new URL(path, 'https://studywell.test'), { ...options, headers })
      const response = await worker.fetch(request, { DB, BUCKET, AI_MEMORY_KEY:'12'.repeat(32), ...config })
      if (response.headers.get('set-cookie'))
        cookie = response.headers.get('set-cookie').split(';')[0]
      return response
    }
  }
  return { db, files, client }
}
