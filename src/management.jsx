import React, { useEffect, useState } from 'react'
import spec from '../shared/content-spec.json'
import { api } from './data'
import { Button, ErrorMsg, Select } from './ui'
const blank = (kind) => ({
  kind,
  status: 'Draft',
  position: 0,
  ...Object.fromEntries(Object.keys(spec.limits).map((k) => [k, ''])),
})
const labels = {
  title: 'Title',
  institution: 'University or institution',
  course: 'Course or branch',
  level: 'Academic level and semester',
  subject: 'Subject',
  module: 'Module or topic',
  body: 'Content or question',
  answer: 'Solution or model answer',
  source: 'Source URL',
}
export function csvFile(rows, name) {
  if (!rows.length) return
  const keys = Object.keys(rows[0])
  const cell = (v) =>
    '"' +
    String(v ?? '')
      .replace(/^[=+@\-\t\r]/, "'$&")
      .replaceAll('"', '""') +
    '"'
  const blob = new Blob(
    [
      [keys, ...rows.map((r) => keys.map((k) => r[k]))]
        .map((r) => r.map(cell).join(','))
        .join('\r\n'),
    ],
    { type: 'text/csv;charset=utf-8' },
  )
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
export function ContentManager({ kind }) {
  const [rows, setRows] = useState([]),
    [draft, setDraft] = useState(() => blank(kind)),
    [q, setQ] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState('')
  async function load() {
    setRows(await api('/community/content', 'POST', {}))
  }
  useEffect(() => {
    load().catch((e) => setError(e.message))
  }, [])
  function edit(k, v) {
    setDraft((d) => ({ ...d, [k]: v }))
  }
  const matches = rows.filter(
    (r) =>
      r.kind === kind &&
      [r.title, r.subject, r.status, r.institution]
        .join(' ')
        .toLowerCase()
        .includes(q.toLowerCase()),
  )
  return (
    <>
      <h2>{kind}</h2>
      <div className="learn-form">
        <label>
          Search records
          <input value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <div className="admin-actions">
          <Button
            secondary
            onClick={() => {
              setDraft(blank(kind))
              setNotice('')
            }}
          >
            New record
          </Button>
          <Button
            secondary
            disabled={!matches.length}
            onClick={() =>
              csvFile(
                matches.map(({ editor, ...r }) => r),
                kind,
              )
            }
          >
            Export matches
          </Button>
        </div>
        <div className="managed-list">
          {matches.map((r) => (
            <button
              className="btn secondary"
              key={r.id}
              onClick={() => {
                setDraft(r)
                setNotice('')
              }}
            >
              {r.title} · {r.status}
            </button>
          ))}
        </div>
        <form
          className="learn-form"
          onSubmit={async (e) => {
            e.preventDefault()
            if (
              draft.status === 'Archived' &&
              !confirm('Archive this record and remove it from student view?')
            )
              return
            setBusy(true)
            setError('')
            setNotice('')
            try {
              await api('/community/save-content', 'POST', draft)
              await load()
              setDraft(blank(kind))
              setNotice('Saved successfully.')
            } catch (e) {
              setError(e.message)
            } finally {
              setBusy(false)
            }
          }}
        >
          <h3>{draft.id ? 'Edit record' : 'Create record'}</h3>
          <p>
            Published records appear in Course syllabuses. Leave audience fields blank to include
            everyone.
          </p>
          <div className="managed-fields">
            {Object.entries(labels).map(([k, label]) => (
              <label key={k}>
                {label}
                {['body', 'answer'].includes(k) ? (
                  <textarea
                    maxLength={spec.limits[k]}
                    required={k === 'body' && draft.status === 'Published'}
                    value={draft[k]}
                    onChange={(e) => edit(k, e.target.value)}
                  />
                ) : (
                  <input
                    type={k === 'source' ? 'url' : 'text'}
                    required={k === 'title'}
                    maxLength={spec.limits[k]}
                    value={draft[k]}
                    onChange={(e) => edit(k, e.target.value)}
                  />
                )}
              </label>
            ))}
          </div>
          <div className="field-row">
            <label>
              Status
              <Select value={draft.status} onChange={(e) => edit('status', e.target.value)}>
                {spec.statuses.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
            </label>
            <label>
              Display order
              <input
                type="number"
                min={0}
                max={9999}
                required
                value={draft.position}
                onChange={(e) => edit('position', Number(e.target.value))}
              />
            </label>
          </div>
          <Button busy={busy}>Save record</Button>
        </form>
        <ErrorMsg error={error} />
        <p role="status">{notice}</p>
      </div>
    </>
  )
}
export function Audit() {
  const [rows, setRows] = useState(null),
    [error, setError] = useState('')
  useEffect(() => {
    api('/community/audit', 'POST', {})
      .then(setRows)
      .catch((e) => setError(e.message))
  }, [])
  return (
    <>
      <h2>Activity and audit log</h2>
      <ErrorMsg error={error} />
      {rows && (
        <>
          <p>{rows.length} recent account and publishing changes</p>
          <Button secondary disabled={!rows.length} onClick={() => csvFile(rows, 'audit')}>
            Export audit log
          </Button>
          {rows.map((r, i) => (
            <div className="study-row" key={i}>
              <span>
                <b>{r.action}</b>
                <small>
                  {new Date(r.created * 1000).toLocaleString()} · Record {r.target}
                </small>
              </span>
            </div>
          ))}
        </>
      )}
    </>
  )
}
export function Published({ items, refresh }) {
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const tasks = items?.filter((r) => r.kind === 'Revision task') || []
  async function toggle(r) {
    setBusy(true)
    setError('')
    try {
      await api('/community/revision', 'POST', { id: r.id, done: !r.completed })
      await refresh()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    items?.length > 0 && (
      <section className="panel learn-card">
        <h2>Published for your course</h2>
        <ErrorMsg error={error} />
        {tasks.length > 0 && (
          <p>
            Revision checklist · {tasks.filter((r) => r.completed).length} of {tasks.length}{' '}
            completed
          </p>
        )}
        {items.map((r) => (
          <details key={r.id} className="qa">
            <summary>
              {r.title} · {r.kind}
            </summary>
            <small>{[r.subject, r.module].filter(Boolean).join(' · ')}</small>
            <p style={{ whiteSpace: 'pre-wrap' }}>{r.body}</p>
            {r.kind === 'Revision task' && (
              <Button secondary busy={busy} onClick={() => toggle(r)}>
                {r.completed ? 'Mark incomplete' : 'Mark completed'}
              </Button>
            )}
            {r.answer && (
              <details>
                <summary>Show solution</summary>
                <p>{r.answer}</p>
              </details>
            )}
            {r.source && (
              <a href={r.source} rel="noreferrer" target="_blank">
                Open source
              </a>
            )}
          </details>
        ))}
      </section>
    )
  )
}

export function SiteSettings({ settings, action, busy }) {
  const [welcome, w] = useState(settings?.welcome || ''),
    [contact, c] = useState(settings?.contact || '')
  return (
    <form
      className="learn-form"
      onSubmit={(e) => {
        e.preventDefault()
        action(() => api('/community/save-settings', 'POST', { welcome, contact }))
      }}
    >
      <h2>Website settings</h2>
      <label>
        Student overview message
        <textarea value={welcome} maxLength={250} onChange={(e) => w(e.target.value)} />
      </label>
      <label>
        Contact information
        <input value={contact} maxLength={150} onChange={(e) => c(e.target.value)} />
      </label>
      <Button busy={busy}>Save settings</Button>
    </form>
  )
}
export function Reply({ ticket, action, busy }) {
  const [reply, set] = useState(ticket.reply || ''),
    [priority, choose] = useState(ticket.priority || 'Normal')
  return (
    <details>
      <summary>Reply to ticket</summary>
      <form
        className="learn-form"
        onSubmit={(e) => {
          e.preventDefault()
          action(() => api('/community/reply', 'POST', { id: ticket.id, reply, priority }))
        }}
      >
        <label>
          Priority
          <Select value={priority} onChange={(e) => choose(e.target.value)}>
            {['Normal', 'High', 'Urgent'].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </Select>
        </label>
        <label>
          Reply
          <textarea required maxLength={1500} value={reply} onChange={(e) => set(e.target.value)} />
        </label>
        <Button busy={busy}>Save reply</Button>
      </form>
    </details>
  )
}
export function Snapshots() {
  const [status, setStatus] = useState('')
  const [rows, set] = useState([]),
    [error, err] = useState(''),
    [busy, b] = useState(false)
  async function load() {
    set(await api('/community/snapshots', 'POST', {}))
  }
  useEffect(() => {
    load().catch((e) => err(e.message))
  }, [])
  async function run(fn) {
    b(true)
    err('')
    try {
      await fn()
    } catch (e) {
      err(e.message)
    } finally {
      b(false)
    }
  }
  return (
    <>
      <h2>Content backups</h2>
      <p role="status">{status}</p>
      <p>Save the managed academic catalog, including drafts and archived records.</p>
      <Button
        busy={busy}
        onClick={() =>
          run(async () => {
            await api('/community/snapshot', 'POST', {})
            await load()
          })
        }
      >
        Create snapshot
      </Button>
      <ErrorMsg error={error} />
      {rows.map((r) => (
        <div className="study-row" key={r.id}>
          <span>
            {new Date(r.created * 1000).toLocaleString()} · {r.records} records · {r.bytes} bytes
          </span>
          <Button
            disabled={busy}
            secondary
            onClick={() =>
              run(async () => {
                const data = await api('/community/download-snapshot', 'POST', { id: r.id })
                const a = document.createElement('a')
                a.href = URL.createObjectURL(
                  new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
                )
                a.download = 'studywell-content-' + r.id + '.json'
                a.click()
                setTimeout(() => URL.revokeObjectURL(a.href), 30000)
              })
            }
          >
            Download JSON
          </Button>
          <Button
            secondary
            disabled={busy || !r.records}
            onClick={() => {
              if (
                confirm(
                  'Restore these records as new drafts? Existing content will remain available.',
                )
              )
                run(async () => {
                  const result = await api('/community/restore-snapshot', 'POST', { id: r.id })
                  setStatus(result.records + ' drafts restored.')
                })
            }}
          >
            Restore as drafts
          </Button>
        </div>
      ))}
    </>
  )
}

export function SubmitContent({ profile }) {
  const [message, set] = useState(''),
    [busy, b] = useState(false)
  return (
    <details className="panel learn-card">
      <summary>Submit a resource for publication</summary>
      <form
        className="learn-form"
        onSubmit={async (e) => {
          e.preventDefault()
          const form = e.currentTarget
          const fields = Object.fromEntries(new FormData(form))
          b(true)
          set('')
          try {
            await api('/community/submit-content', 'POST', {
              ...blank(fields.kind),
              institution: profile.university || profile.institution,
              course: profile.course,
              ...fields,
              status: 'Pending',
            })
            set('Submitted for owner review.')
            form.reset()
          } catch (e) {
            set(e.message)
          } finally {
            b(false)
          }
        }}
      >
        <label>
          Resource type
          <Select name="kind">
            {['Study material', 'Practice question', 'Previous year question'].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </Select>
        </label>
        <label>
          Title
          <input required name="title" maxLength={150} />
        </label>
        <label>
          Subject
          <input required name="subject" maxLength={100} />
        </label>
        <label>
          Content
          <textarea required name="body" maxLength={6000} />
        </label>
        <label>
          Solution
          <textarea name="answer" maxLength={3000} />
        </label>
        <label>
          Source URL
          <input name="source" type="url" maxLength={500} />
        </label>
        <Button busy={busy}>Submit for review</Button>
        <span role="status">{message}</span>
      </form>
    </details>
  )
}

export function BannerSettings({ config, action, busy }) {
  const [v, set] = useState(config || { enabled: false, title: '', url: '', page: 'overview' })
  return (
    <form
      className="learn-form"
      onSubmit={(e) => {
        e.preventDefault()
        action(() => api('/community/save-banner', 'POST', { ...v, enabled: !!v.enabled }))
      }}
    >
      <h2>Sponsored placement</h2>
      <p>Show a school-appropriate text banner to free accounts on one selected page.</p>
      <label>
        Banner text
        <input
          required
          maxLength={120}
          value={v.title}
          onChange={(e) => set({ ...v, title: e.target.value })}
        />
      </label>
      <label>
        HTTPS destination
        <input
          type="url"
          required
          value={v.url}
          maxLength={500}
          onChange={(e) => set({ ...v, url: e.target.value })}
        />
      </label>
      <label>
        Placement
        <Select value={v.page} onChange={(e) => set({ ...v, page: e.target.value })}>
          <option value="overview">Overview</option>
          <option value="materials">Study materials</option>
        </Select>
      </label>
      <label className="checkline">
        <input
          type="checkbox"
          checked={!!v.enabled}
          onChange={(e) => set({ ...v, enabled: e.target.checked })}
        />
        Enable placement
      </label>
      <Button busy={busy}>Save banner</Button>
    </form>
  )
}
