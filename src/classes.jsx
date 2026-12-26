import {LiveSessions} from './live-sessions'
import { SubmitContent } from './management'
import React, { useEffect, useState } from 'react'
import { BookOpen, School, UsersRound } from 'lucide-react'
import { api, dateKey } from './data'
import { Button, Empty, ErrorMsg, PageHead, Select } from './ui'

export function Classes({ state, community, open }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState('')
  const [day, setDay] = useState(dateKey())
  const role = community.profile.role || 'student'
  const load = async () => {
    try {
      setData(await api('/classes'))
    } catch (e) {
      setError(e.message)
    }
  }
  useEffect(() => {
    load()
  }, [])
  async function act(action, payload, message) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await api('/classes/' + action, 'POST', payload)
      await load()
      setNotice(message)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  if (!data) return <section className="panel loading">{error || 'Loading classes…'}</section>
  const groups = role === 'teacher' ? data.teaching : data.joined
  return (
    <>
      <PageHead
        title={role === 'teacher' ? 'Teaching workspace' : 'My classes'}
        description={
          role === 'teacher'
            ? 'Create invitation-only classes, publish your own resources, and record attendance.'
            : 'Join a teacher’s class with a code and access shared resources.'
        }
      />
      {role === 'teacher' && <SubmitContent profile={community.profile} />}
      <section className="panel learn-card">
        <h2>{role === 'teacher' ? 'Create a class' : 'Join a class'}</h2>
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault()
            const v = Object.fromEntries(new FormData(e.currentTarget))
            act(
              role === 'teacher' ? 'create' : 'join',
              v,
              role === 'teacher' ? 'Class created.' : 'Class joined.',
            )
            e.currentTarget.reset()
          }}
        >
          {role === 'teacher' ? (
            <>
              <input name="name" required maxLength="80" placeholder="Class name" />
              <input name="subject" required maxLength="80" placeholder="Subject" />
            </>
          ) : (
            <input name="code" required maxLength="16" placeholder="Teacher’s class code" />
          )}
          <Button disabled={busy}>{role === 'teacher' ? 'Create' : 'Join'}</Button>
        </form>
        <ErrorMsg error={error} />
        {notice && (
          <p className="form-note" role="status">
            {notice}
          </p>
        )}
      </section>
      <LiveSessions groups={groups} teacher={role==="teacher"} resources={data.resources||[]}/>
      {!groups.length && (
        <section className="panel learn-card space-top">
          <Empty icon={School} title="No classes yet">
            {role === 'teacher'
              ? 'Create a class and share its code with your students.'
              : 'Ask your teacher for a class code.'}
          </Empty>
        </section>
      )}
      {groups.map((room) => {
        const members = data.members.filter((x) => x.class_id === room.id),
          marks = data.attendance.filter((x) => x.class_id === room.id),
          resources = data.resources.filter((x) => x.class_id === room.id)
        return (
          <details className="panel learn-card space-top" key={room.id}>
            <summary>
              <b>{room.subject}</b> · {room.name}
            </summary>
            <div className="study-row">
              <span>
                <small>{room.subject}</small>
                <h2>{room.name}</h2>
                {room.join_code && <code className="invite-code">{room.join_code}</code>}
              </span>
              <Button
                secondary
                disabled={busy}
                onClick={() =>
                  act(
                    role === 'teacher' ? 'delete' : 'leave',
                    { classId: room.id },
                    role === 'teacher' ? 'Class deleted.' : 'You left the class.',
                  )
                }
              >
                {role === 'teacher' ? 'Delete' : 'Leave'}
              </Button>
            </div>
            {role === 'teacher' && (
              <>
                <h3>
                  <UsersRound size={17} /> Students and attendance
                </h3>
                <label>
                  Attendance date{' '}
                  <input
                    type="date"
                    required
                    value={day}
                    onChange={(e) => setDay(e.target.value)}
                  />
                </label>
                <Button
                  disabled={busy || !members.length || !day}
                  onClick={() =>
                    act('bulk', { classId: room.id, day }, 'Unmarked students marked present.')
                  }
                >
                  Mark all unmarked present
                </Button>
                {!members.length && <p>No students have joined yet.</p>}
                {members.map((student) => {
                  const latest = marks.find((x) => x.code === student.code && x.day === day)
                  return (
                    <form
                      className="attendance-row"
                      key={[student.code, day, latest?.status].join('-')}
                      onSubmit={(e) => {
                        e.preventDefault()
                        const v = Object.fromEntries(new FormData(e.currentTarget))
                        act(
                          'attendance',
                          { ...v, classId: room.id, studentCode: student.code },
                          'Attendance saved.',
                        )
                      }}
                    >
                      <b>{student.handle}</b>
                      <input name="day" type="hidden" value={day} />
                      <Select name="status" required defaultValue={latest?.status || ''}>
                        <option disabled value="">
                          Unmarked
                        </option>
                        <option value="bunked">Bunked</option>
                        <option value="present">Present</option>
                        <option value="absent">Absent</option>
                        <option value="late">Late</option>
                        <option value="excused">Excused</option>
                      </Select>
                      <Button secondary disabled={busy}>
                        Save
                      </Button>
                    </form>
                  )
                })}
                {!!members.length && (
                  <form
                    className="learn-form"
                    onSubmit={(e) => {
                      e.preventDefault()
                      const v = Object.fromEntries(new FormData(e.currentTarget))
                      act(
                        'grade',
                        {
                          ...v,
                          classId: room.id,
                          semester: Number(v.semester),
                          score: Number(v.score),
                          total: Number(v.total),
                        },
                        'Grade saved.',
                      )
                    }}
                  >
                    <h3>Semester gradebook</h3>
                    <label>
                      Student
                      <Select name="studentCode">
                        {members.map((m) => (
                          <option key={m.code} value={m.code}>
                            {m.handle}
                          </option>
                        ))}
                      </Select>
                    </label>
                    <div className="field-row">
                      {[
                        ['semester', 'Semester', 1, 20],
                        ['score', 'Marks earned', 0],
                        ['total', 'Maximum marks', 1],
                      ].map(([name, label, min, max]) => (
                        <label key={name}>
                          {label}
                          <input
                            name={name}
                            type="number"
                            step={name === 'semester' ? 1 : 'any'}
                            min={min}
                            max={max}
                            required
                          />
                        </label>
                      ))}
                    </div>
                    <label>
                      Backlog status
                      <Select name="kt">
                        <option>None</option>
                        <option value="Live">Live KT · outstanding</option>
                        <option value="Dead">Dead KT · cleared</option>
                      </Select>
                    </label>
                    <Button disabled={busy}>Save semester marks</Button>
                  </form>
                )}
                <Button secondary onClick={() => open('upload')}>
                  Upload teaching file
                </Button>
                <form
                  className="inline-form space-top"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const v = Object.fromEntries(new FormData(e.currentTarget))
                    act('publish', { ...v, classId: room.id }, 'Resource published.')
                  }}
                >
                  <Select name="material" required defaultValue="">
                    <option value="" disabled>
                      Choose uploaded syllabus or notes
                    </option>
                    {state.material.map((m) => (
                      <option value={m.id} key={m.id}>
                        {m.title}
                      </option>
                    ))}
                  </Select>
                  <Button disabled={busy}>Publish</Button>
                </form>
              </>
            )}
            <h3>
              <BookOpen size={17} /> Class resources
            </h3>
            {!resources.length && <p>No resources published yet.</p>}
            {resources.map((r) => (
              <div className="study-row" key={r.id}>
                <span>
                  <b>{r.title}</b>
                  <small>{r.purpose}</small>
                </span>
                <a
                  className="btn secondary"
                  href={
                    role === 'teacher'
                      ? '/api/materials/' + r.material + '/file?view=1'
                      : '/api/materials/' + r.material + '/file?view=1&class=' + r.id
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  View PDF
                </a>
              </div>
            ))}
            {(data.grades || [])
              .filter((g) => g.class_id === room.id)
              .map((g) => (
                <p key={g.handle + g.semester}>
                  {g.handle} · Semester {g.semester} · {g.score}/{g.total} ·{' '}
                  {g.kt === 'None' ? 'No KT' : g.kt + ' KT'}
                </p>
              ))}
            {(data.notes || [])
              .filter((n) => n.class_id === room.id)
              .map((n) => (
                <p key={n.handle + n.day}>
                  <b>
                    {n.handle} · {n.day}
                  </b>{' '}
                  {n.note}
                </p>
              ))}
            {role === 'student' && (
              <>
                <h3>My attendance</h3>
                {marks.some((m) => ['absent', 'bunked', 'excused'].includes(m.status)) && (
                  <form
                    className="learn-form"
                    onSubmit={(e) => {
                      e.preventDefault()
                      act(
                        'reason',
                        { classId: room.id, ...Object.fromEntries(new FormData(e.currentTarget)) },
                        'Reason sent to your teacher.',
                      )
                    }}
                  >
                    <label>
                      Absence date
                      <Select name="day">
                        {marks
                          .filter((m) => ['absent', 'bunked', 'excused'].includes(m.status))
                          .map((m) => (
                            <option key={m.day}>{m.day}</option>
                          ))}
                      </Select>
                    </label>
                    <label>
                      Reason for your teacher
                      <input name="note" required maxLength={300} />
                    </label>
                    <Button disabled={busy}>Send reason</Button>
                  </form>
                )}
                {!marks.length ? (
                  <p>No attendance has been recorded.</p>
                ) : (
                  <div className="chips">
                    {marks.slice(0, 20).map((m) => (
                      <span key={m.day}>
                        {m.day} · {m.status}
                      </span>
                    ))}
                  </div>
                )}
              </>
            )}
          </details>
        )
      })}
      <p className="muted space-top">
        Teacher accounts are self-declared. Only join classes run by teachers you know.
      </p>
    </>
  )
}
