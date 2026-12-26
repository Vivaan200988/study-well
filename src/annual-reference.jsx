import React, { useState } from 'react'
import { Button } from './ui'

export function AnnualReference({ programme, year, query, review }) {
  const [editionId, setEditionId] = useState('')
  const edition = programme.editions?.find(item => item.id === editionId)
  const subjects = [
    ...programme.subjects[year - 1],
    ...(edition?.additionalSubjects[year - 1] || []),
  ]
  const search = query.trim().toLowerCase()
  const matches = value => value.toLowerCase().includes(search)
  const visibleSubjects = subjects.filter(matches)
  const block = edition?.reading
  const units = block?.year === year
    ? block.units.filter(unit => matches([block.subject, block.title, unit.name, ...unit.topics].join(' ')))
    : []

  return (
    <section className="panel learn-card learn-form">
      <h2>{programme.code} · Year {year} tourism courses</h2>
      <label>
        Curriculum reference
        <select value={editionId} onChange={e => setEditionId(e.target.value)}>
          <option value="">Programme overview</option>
          {programme.editions?.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
      </label>
      <p>{edition
        ? 'Selected courses for this admission session. Check the prospectus for language options and electives.'
        : 'Check your enrolment code and batch handbook for your full course list.'}</p>
      {visibleSubjects.length > 0 && <ul>{visibleSubjects.map(name => <li key={name}>{name}</li>)}</ul>}
      {!visibleSubjects.length && !units.length && <p>No matching courses or readings for this year.</p>}
      {units.length > 0 && <details className="term-subject" open={search ? true : undefined}>
        <summary>{block.subject} · {block.title}</summary>
        <p>Selected readings from IGNOU’s {block.publicationYear} study materials.</p>
        <ul>{units.map(unit => <li key={unit.url}>
          <a className="text-link" href={unit.url} target="_blank" rel="noreferrer">{unit.name}</a>
          <p>{unit.topics.join(' · ')}</p>
        </li>)}</ul>
      </details>}
      <div className="course-actions">
        <a className="text-link" href={edition?.url || programme.source} target="_blank" rel="noreferrer">
          {edition ? 'Read the prospectus · p. 45' : 'Official BTS course structure'}
        </a>
        <Button secondary onClick={() => review(subjects)}>Review for my year list</Button>
      </div>
    </section>
  )
}
