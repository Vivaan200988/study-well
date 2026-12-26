import React, { useState, useEffect } from 'react'
import { api, dateKey } from './data'
import { Button, ErrorMsg } from './ui'
export function SaveMistake({ result, index }) {
  const [note, set] = useState(''),
    [status, msg] = useState(''),
    [busy, b] = useState(false)
  return (
    <form
      className="learn-form"
      onSubmit={async (e) => {
        e.preventDefault()
        b(true)
        try {
          await api('/study/mistake', 'POST', { result: result.id, index, note })
          msg('Saved to your mistake notebook.')
        } catch (err) {
          msg(err.message)
        } finally {
          b(false)
        }
      }}
    >
      <label>
        What tripped you up?
        <input maxLength="500" required value={note} onChange={(e) => set(e.target.value)} />
      </label>
      <Button busy={busy} secondary>
        Save mistake
      </Button>
      <span role="status">{status}</span>
    </form>
  )
}
export function PracticeBlock({ state, community, open }) {
  const [items, set] = useState([]),
    [minutes, duration] = useState(20),
    [status, msg] = useState(''),
    [error, err] = useState(''),
    [busy, b] = useState(false)
  const load = () => api('/study/mistakes').then(set)
  useEffect(() => {
    load().catch((e) => err(e.message))
  }, [])
  const exam = state.exam
    .filter((e) => e.date >= dateKey())
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0]
  const remaining = items.filter((x) => !x.corrected)
  const subject = exam?.subject || remaining[0]?.subject || state.material[0]?.subject
  const source = state.material.find((m) => m.subject === subject)
  const task = community?.published?.find(
    (t) => !t.completed && t.kind === 'Revision task' && t.subject === subject,
  )
  return (
    <section className="panel learn-card space-top">
      <h2>My next study session</h2>
      <label>
        Time available{' '}
        <select value={minutes} onChange={(e) => duration(Number(e.target.value))}>
          {[10, 20, 45].map((n) => (
            <option key={n} value={n}>
              {n} minutes
            </option>
          ))}
        </select>
      </label>
      {subject ? (
        <>
          <p>
            <b>{subject}</b>
            {exam ? ' · ' + exam.title : ''}
          </p>
          <ol>
            <li>
              {Math.round(minutes * 0.4)} min · Review{' '}
              {task?.title || source?.title || 'your subject notes'}.
            </li>
            <li>
              {Math.round(minutes * 0.4)} min ·{' '}
              {remaining.some((x) => x.subject === subject)
                ? 'Retry a mistake in this subject.'
                : 'Practise recall from your reading.'}
            </li>
            <li>
              {minutes - 2 * Math.round(minutes * 0.4)} min · Summarize the lesson from memory.
            </li>
          </ol>
          {source && (
            <Button secondary onClick={() => open('quiz', { materialId: source.id })}>
              Practise this subject
            </Button>
          )}
        </>
      ) : (
        <p>Add a study material or exam to get a session for your subject.</p>
      )}
      <h3>Mistake notebook</h3>
      {!items.length && <p>Save a missed question from your quiz review to practise it here.</p>}
      {items.map((i) => (
        <details key={i.id}>
          <summary>
            {i.subject} · {i.corrected ? 'Corrected' : 'Review'} · {i.prompt}
          </summary>
          <p>{i.note}</p>
          <form
            className="learn-form"
            onSubmit={async (e) => {
              e.preventDefault()
              const answer = new FormData(e.currentTarget).get('answer')
              b(true)
              try {
                const r = await api('/study/retry', 'POST', { id: i.id, answer })
                msg(
                  r.correct
                    ? 'Correct. Next review in seven days.'
                    : 'Expected answer: ' + i.expected + ' · ' + i.explanation,
                )
                await load()
              } catch (e) {
                err(e.message)
              } finally {
                b(false)
              }
            }}
          >
            <label>
              Try the answer again
              <input required name="answer" maxLength="1200" />
            </label>
            <Button secondary busy={busy}>
              Check answer
            </Button>
          </form>
          <small>Next review · {new Date(i.due).toLocaleDateString()}</small>
        </details>
      ))}
      <p role="status">{status}</p>
      <ErrorMsg error={error} />
    </section>
  )
}
