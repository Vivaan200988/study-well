import React, { useEffect, useState } from 'react'
import { api } from './data'
import { parseOutline } from './curriculum'
import { SubjectOutline } from './curriculum-editions'
export function SyllabusReader({ materials, term, type, q, open }) {
  const choices = materials.filter((m) => m.purpose === 'Syllabus'),
    [id, choose] = useState(''),
    [doc, set] = useState(null),
    [err, error] = useState('')
  useEffect(() => {
    let alive = true
    set(null)
    error('')
    if (id)
      api('/materials/' + id)
        .then((d) => alive && set(d))
        .catch((e) => alive && error(e.message))
    return () => {
      alive = false
    }
  }, [id])
  if (!choices.length) return null
  const {subjects: rows, scoped} = parseOutline(doc?.text || '', term, type)
  return (
    <section className="panel learn-card">
      <h2>Read a saved syllabus</h2>
      <label>
        Syllabus document{' '}
        <select value={id} onChange={(e) => choose(e.target.value)}>
          <option value="">Choose a saved syllabus</option>
          {choices.map((m) => (
            <option key={m.id} value={m.id}>
              {m.title}
            </option>
          ))}
        </select>
      </label>
      {doc && term > 0 && rows.length > 0 && !scoped && (
        <p>This document has no year or semester headings. Showing its full outline.</p>
      )}
      {doc &&
        (rows.length ? (
          <SubjectOutline subjects={rows} q={q} title={doc.title} />
        ) : (
          <p>
            This copy has no recognized subject headings for this period.{' '}
            <button className="text-link" onClick={() => open('material', doc)}>
              Read the original
            </button>
          </p>
        ))}
      {err && <p role="alert">{err}</p>}
    </section>
  )
}
