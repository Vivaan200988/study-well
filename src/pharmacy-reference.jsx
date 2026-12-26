import React, { useEffect, useState } from 'react'
import curriculum from '../shared/pharmacy-curriculum.json'
import { SubjectOutline } from './curriculum-editions'
import { api } from './data'
export function PharmacyReference({ term, q, profile }) {
  const [schemeId, set] = useState(''),
    [err, error] = useState(''),
    [busy, b] = useState(false)
  useEffect(() => {
    let active = true
    set('')
    api('/study/scheme')
      .then((v) => active && set(v.scheme || ''))
      .catch((e) => active && error(e.message))
    return () => {
      active = false
    }
  }, [profile.course, profile.institution])
  const scheme = curriculum.schemes.find((s) => s.id === schemeId),
    semester = scheme?.semesters.find((s) => s.semester === term)
  const source = curriculum.sources.find((s) => s.id === scheme?.source)
  return (
    <section className="panel learn-card">
      <h2>Pharmacy Council of India syllabus</h2>
      <p>
        This is a national BPharm reference. Confirm your admission scheme with your college before
        using it to prepare for exams.
      </p>
      <label>
        Curriculum for your batch
        <select
          disabled={busy}
          value={schemeId}
          onChange={async (e) => {
            const scheme = e.target.value
            b(true)
            error('')
            try {
              await api('/study/scheme', 'POST', { scheme })
              set(scheme)
            } catch (e) {
              error(e.message)
            } finally {
              b(false)
            }
          }}
        >
          <option value="">Choose your scheme</option>
          {curriculum.schemes.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      {semester && (
        <>
          <h3>Semester {term} of 8</h3>
          <SubjectOutline
            subjects={semester.subjects}
            source={source?.url}
            q={q}
            title={'BPharm · ' + scheme.label + ' · Semester ' + term}
          />
        </>
      )}
      {scheme && !semester && <p>Choose your current semester in your profile.</p>}
      {err && <p role="alert">{err}</p>}
    </section>
  )
}
