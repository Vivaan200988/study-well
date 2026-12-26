import React, { useEffect, useState } from 'react'
import { api } from './data'
import { Button, ErrorMsg } from './ui'
import { readOutline } from './curriculum'
import { downloadSheet } from './practice'
export function useEditions(institution, course) {
  const [state, set] = useState({ key: '', rows: [] }),
    key = JSON.stringify([institution, course])
  useEffect(() => {
    let alive = true
    const id = setTimeout(() => {
      if (!institution?.trim() || !course?.trim()) return
      api('/study/curriculum', 'POST', { institution, course })
        .then((rows) => alive && set({ key, rows }))
        .catch(() => alive && set({ key, rows: [] }))
    }, 180)
    return () => {
      alive = false
      clearTimeout(id)
    }
  }, [key])
  return state.key === key ? state.rows : []
}
export function CurriculumEditor() {
  const [msg, set] = useState(''),
    [busy, b] = useState(false),
    [err, error] = useState('')
  return (
    <form
      className="learn-form"
      onSubmit={async (e) => {
        e.preventDefault()
        const v = Object.fromEntries(new FormData(e.currentTarget))
        set('')
        error('')
        b(true)
        try {
          await api('/study/publish-curriculum', 'POST', {
            ...v,
            period: Number(v.period),
            periods: Number(v.periods),
          })
          set('Published. Previous editions remain available.')
        } catch (e) {
          error(e.message)
        } finally {
          b(false)
        }
      }}
    >
      <h2>Publish a curriculum edition</h2>
      <p>
        Use the institution and course names on the student profile. Verify the scheme and source
        document before publishing.
      </p>
      {[
        ['institution', 'Awarding institution'],
        ['course', 'Course or branch'],
        ['scheme', 'Scheme or admission cohort'],
        ['source', 'Official curriculum URL'],
      ].map(([k, label]) => (
        <label key={k}>
          {label}
          <input required type={k === 'source' ? 'url' : 'text'} name={k} />
        </label>
      ))}
      <div className="field-row">
        <label>
          Academic structure
          <select name="type">
            <option>Semester</option>
            <option>Year</option>
          </select>
        </label>
        <label>
          Total periods
          <input required name="periods" type="number" min="1" max="24" />
        </label>
        <label>
          This period
          <input required name="period" type="number" min="1" max="24" />
        </label>
      </div>
      <label>
        Subjects, units and topics
        <textarea
          required
          name="outline"
          maxLength="8000"
          rows="9"
          placeholder={'Subject: Subject name\nUnit 1 · Unit title\nTopic covered'}
        />
      </label>
      <Button busy={busy}>Publish edition</Button>
      <ErrorMsg error={err} />
      <p role="status">{msg}</p>
    </form>
  )
}
export function SubjectOutline({ subjects, q = '', source, title, downloadLabel = 'Download topic guide' }) {
  const [error, err] = useState('')
  const filtered = subjects.filter((s) =>
    [s.name, s.code, ...s.units.flatMap((u) => [u.label, ...u.topics])]
      .join(' ')
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  )
  return (
    <div className="curriculum-units">
      {filtered.map((s) => (
        <details className="term-subject" key={s.code || s.name}>
          <summary>
            {s.code && <small>{s.code} · </small>}
            {s.name}
          </summary>
          {s.units.length ? (
            s.units.map((u, i) => (
              <div key={i}>
                <h4>
                  {u.label}{' '}
                  {source && u.page && (
                    <a
                      className="text-link"
                      target="_blank"
                      rel="noreferrer"
                      href={source.split('#')[0] + '#page=' + u.page}
                    >
                      p. {u.page}
                    </a>
                  )}
                </h4>
                <ul>
                  {u.topics.map((t, j) => (
                    <li key={j}>{t}</li>
                  ))}
                </ul>
              </div>
            ))
          ) : (
            <p>Open the source for the detailed outline.</p>
          )}
        </details>
      ))}
      {!filtered.length && <p>No matching subjects in this outline.</p>}
      {source && (
        <p>
          <a className="text-link" target="_blank" rel="noreferrer" href={source}>
            Read official curriculum
          </a>
        </p>
      )}
      {subjects.length > 0 && (
        <Button
          secondary
          onClick={() =>
            downloadSheet(
              [
                title,
                ...subjects.flatMap((s) => [
                  s.code || '',
                  s.name,
                  ...s.units.flatMap((u) => [u.label + (u.page ? ' (PDF p. ' + u.page + ')' : ''), ...u.topics]),
                ]),
                source || '',
              ].join('\n'),
              title,
            ).catch((e) => err(e.message))
          }
        >
          {downloadLabel}
        </Button>
      )}
      <ErrorMsg error={error} />
    </div>
  )
}
export function EditionView({ rows, term, type, q }) {
  const matches = rows.filter((r) => r.period === term && r.period_type === type),
    [id, select] = useState('')
  const edition = matches.find((r) => r.id === id) || matches[0]
  if (!edition) return null
  const previous = matches[matches.indexOf(edition) + 1]
  const labels = (row) =>
    readOutline(row.outline, 0).flatMap((s) => [
      s.name,
      ...s.units.flatMap((u) => [
        s.name + ' · ' + u.label,
        ...u.topics.map((t) => s.name + ' · ' + u.label + ' · ' + t),
      ]),
    ])
  const currentLabels = labels(edition),
    previousLabels = previous ? labels(previous) : []
  const added = currentLabels.filter((s) => !previousLabels.includes(s)),
    removed = previousLabels.filter((s) => !currentLabels.includes(s))
  return (
    <section className="panel learn-card">
      <h2>Published curriculum</h2>
      <label>
        Scheme and version{' '}
        <select value={edition.id} onChange={(e) => select(e.target.value)}>
          {matches.map((r) => (
            <option key={r.id} value={r.id}>
              {r.scheme} · {new Date(r.published * 1000).toLocaleString()}
            </option>
          ))}
        </select>
      </label>
      {previous && (
        <details>
          <summary>Changes since {previous.scheme}</summary>
          {added.length + removed.length === 0 ? (
            <p>The indexed outline is identical.</p>
          ) : (
            <ul>
              {added.map((s, i) => (
                <li key={'a' + i}>Added · {s}</li>
              ))}
              {removed.map((s, i) => (
                <li key={'r' + i}>Removed · {s}</li>
              ))}
            </ul>
          )}
        </details>
      )}
      <SubjectOutline
        subjects={readOutline(edition.outline, 0)}
        q={q}
        source={edition.source}
        title={edition.scheme + ' ' + type + ' ' + term}
      />
    </section>
  )
}
export function SyllabusIssue({ profile, url, refresh }) {
  const [sent, set] = useState(false),
    [busy, b] = useState(false),
    [err, error] = useState('')
  return (
    <details className="learn-card">
      <summary>Report a missing or incorrect syllabus</summary>
      {sent ? (
        <p role="status">Sent to the owner. You can see the reply in Settings → Contact us.</p>
      ) : (
        <form
          className="learn-form"
          onSubmit={async (e) => {
            e.preventDefault()
            const detail = new FormData(e.currentTarget).get('detail')
            b(true)
            try {
              await api('/community/contact', 'POST', {
                message: [
                  'Syllabus issue',
                  profile.institution,
                  profile.university,
                  profile.course,
                  profile.level,
                  url,
                  detail,
                ]
                  .filter(Boolean)
                  .join('\n')
                  .slice(0, 2000),
              })
              set(true)
              await refresh()
            } catch (e) {
              error(e.message)
            } finally {
              b(false)
            }
          }}
        >
          <label>
            What needs correcting?
            <textarea name="detail" required maxLength="1000" />
          </label>
          <Button busy={busy}>Send syllabus issue</Button>
          <ErrorMsg error={err} />
        </form>
      )}
    </details>
  )
}
