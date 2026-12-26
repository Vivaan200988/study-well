import React, { useState, useEffect } from 'react'
import { api } from './data'
import { Button, ErrorMsg } from './ui'
export function OfflinePack({ materials }) {
  const [ids, set] = useState([]),
    [msg, note] = useState(''),
    [err, error] = useState(''),
    [busy, b] = useState(false),
    [done, mark] = useState([])
  useEffect(() => {
    api('/study/offline')
      .then(mark)
      .catch((e) => error(e.message))
  }, [])
  const chosen = materials.filter((m) => ids.includes(m.id)),
    size = chosen.reduce((t, m) => t + (m.bytes || 0), 0)
  async function run(op) {
    b(true)
    note('')
    error('')
    try {
      await op()
    } catch (e) {
      error(e.message)
    } finally {
      b(false)
    }
  }
  return (
    <details className="panel learn-card space-top">
      <summary>Offline study pack</summary>
      <p>Select readings, then extract the ZIP and open index.html to study offline.</p>
      {materials.map((m) => (
        <label className="study-row" key={m.id}>
          <span>
            <input
              type="checkbox"
              checked={ids.includes(m.id)}
              onChange={(e) =>
                set(e.target.checked ? [...ids, m.id] : ids.filter((i) => i !== m.id))
              }
            />{' '}
            {m.title}
          </span>
          <small>{done.includes(m.id) ? 'Reviewed offline' : m.subject}</small>
        </label>
      ))}
      <Button
        secondary
        disabled={!chosen.length || busy || size > 60 * 1024 * 1024 || chosen.length > 30}
        onClick={() =>
          run(async () => {
            const path = '/assets/offline-pack.mjs'
            await (await import(path)).makePack(chosen)
            note('Pack downloaded.')
          })
        }
      >
        Download selected readings · {(size / 1048576).toFixed(1)} MB
      </Button>
      {(size > 60 * 1024 * 1024 || chosen.length > 30) && (
        <p>Split this pack into groups of up to 30 readings and 60 MB.</p>
      )}
      <label>
        Import completed readings
        <input
          disabled={busy}
          type="file"
          accept=".json"
          onChange={(e) => {
            const f = e.target.files[0]
            e.target.value = ''
            if (f)
              run(async () => {
                if (f.size > 16000) throw Error('Choose a Studywell progress file.')
                const data = JSON.parse(await f.text())
                const r = await api('/study/offline', 'POST', data)
                mark(r)
                note('Offline progress synced.')
              })
          }}
        />
      </label>
      <ErrorMsg error={err} />
      <span role="status">{msg}</span>
    </details>
  )
}
