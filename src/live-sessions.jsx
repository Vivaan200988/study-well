import React, { useEffect, useState } from 'react'
import { api } from './data'
import { Button, ErrorMsg, Select } from './ui'
export function LiveSessions({ groups, teacher, resources }) {
  const [room, select] = useState(''),
    [sessions, ss] = useState([]),
    [threads, st] = useState([]),
    [kind, type] = useState(teacher ? 'Lecture' : 'Group study'),
    [err, error] = useState(''),
    [msg, note] = useState(''),
    [busy, b] = useState(false)
  const current = groups.some((g) => g.id === room) ? room : groups[0]?.id
  const load = async () => {
    const [s, t] = await Promise.all([api('/study/sessions'), api('/study/threads')])
    ss(s)
    st(t)
  }
  useEffect(() => {
    if (current) load().catch((e) => error(e.message))
  }, [current])
  async function send(action, values, form) {
    b(true)
    error('')
    note('')
    try {
      await api('/study/' + action, 'POST', { ...values, room: current })
      form?.reset()
      await load()
      note('Saved.')
    } catch (e) {
      error(e.message)
    } finally {
      b(false)
    }
  }
  if (!current) return null
  const questions = threads.filter((t) => t.class_id === current),
    events = sessions.filter((s) => s.class_id === current)
  return (
    <section className="panel learn-card space-top session-list">
      <h2>Live sessions</h2>
      <label>
        Class
        <Select value={current} onChange={(e) => select(e.target.value)}>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name} · {g.subject}
            </option>
          ))}
        </Select>
      </label>
      {events.map((s) => (
        <article key={s.id} className="study-row">
          <span>
            <small>{s.kind}</small>
            <b>{s.title}</b>
            <small>
              {new Date(s.starts * 1000).toLocaleString()} · {s.minutes} minutes
            </small>
            {s.resource &&
              resources.some((r) => r.class_id === current && r.material === s.resource) && (
                <a
                  href={
                    '/api/materials/' +
                    s.resource +
                    '/file?class=' +
                    resources.find((r) => r.class_id === current && r.material === s.resource).id
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  Open class reading
                </a>
              )}
          </span>
          <a className="btn primary" href={s.url} target="_blank" rel="noreferrer">
            Join session
          </a>
          {!!s.manageable && (
            <Button
              secondary
              disabled={busy}
              onClick={() => confirm('Cancel this live session?') && send('cancel', { id: s.id })}
            >
              Cancel session
            </Button>
          )}
        </article>
      ))}
      {!events.length && <p>No upcoming sessions for you in this class.</p>}
      <details>
        <summary>Schedule a session</summary>
        <form
          key={current + kind}
          className="learn-form"
          onSubmit={(e) => {
            e.preventDefault()
            const f = e.currentTarget,
              v = Object.fromEntries(new FormData(f))
            send(
              'schedule',
              {
                ...v,
                kind,
                starts: Math.floor(new Date(v.starts).getTime() / 1000),
                minutes: Number(v.minutes),
                handles: (v.handles || '')
                  .split(',')
                  .map((h) => h.trim())
                  .filter(Boolean),
              },
              f,
            )
          }}
        >
          {teacher && (
            <label>
              Session type
              <Select value={kind} onChange={(e) => type(e.target.value)}>
                <option>Lecture</option>
                <option>Group study</option>
              </Select>
            </label>
          )}
          <label>
            Topic
            <input required name="title" maxLength="100" />
          </label>
          <div className="field-row">
            <label>
              Starts (your local time)
              <input type="datetime-local" required name="starts" />
            </label>
            <label>
              Minutes
              <input required type="number" name="minutes" min="5" max="480" defaultValue="45" />
            </label>
          </div>
          <label>
            Google Meet or Microsoft Teams link
            <input required type="url" name="url" placeholder="https://meet.google.com/…" />
          </label>
          <p>Set admission controls in the meeting service. Share the link only with your class.</p>
          {kind === 'Group study' && (
            <label>
              Invite classmates by Studywell username
              <input required name="handles" placeholder="Separate usernames with commas" />
            </label>
          )}
          <label>
            Class reading
            <Select name="resource">
              <option value="">No attachment</option>
              {resources
                .filter((r) => r.class_id === current)
                .map((r) => (
                  <option key={r.id} value={r.material}>
                    {r.title}
                  </option>
                ))}
            </Select>
          </label>
          <Button busy={busy}>Schedule session</Button>
        </form>
      </details>
      <details>
        <summary>Class questions and teacher answers</summary>
        <form
          className="learn-form"
          onSubmit={(e) => {
            e.preventDefault()
            const f = e.currentTarget
            send('thread', Object.fromEntries(new FormData(f)), f)
          }}
        >
          <label>
            Topic or page reference
            <input required name="topic" maxLength="100" />
          </label>
          <label>
            Question
            <textarea required name="body" maxLength="1200" />
          </label>
          <Button busy={busy}>Ask class teacher</Button>
        </form>
        {questions.map((t) => (
          <article className="learn-card" key={t.id}>
            <strong>
              {t.pinned ? 'Pinned · ' : ''}
              {t.topic}
            </strong>
            <p>{t.body}</p>
            {t.reply && <p>Teacher · {t.reply}</p>}
            {teacher && (
              <form
                className="learn-form"
                onSubmit={(e) => {
                  e.preventDefault()
                  const v = new FormData(e.currentTarget)
                  send('reply', { id: t.id, reply: v.get('reply'), pinned: v.has('pin') })
                }}
              >
                <label>
                  Teacher response
                  <textarea required name="reply" maxLength="1600" defaultValue={t.reply} />
                </label>
                <label>
                  <input name="pin" type="checkbox" defaultChecked={!!t.pinned} /> Pin for this
                  class
                </label>
                <Button secondary busy={busy}>
                  Save answer
                </Button>
              </form>
            )}
          </article>
        ))}
      </details>
      <ErrorMsg error={err} />
      <span role="status">{msg}</span>
    </section>
  )
}
