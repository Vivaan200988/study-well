import {PracticeBlock} from './mistakes'
import {MockExam} from './mock-exam'
import {StudyProgress} from './study-progress'
import React, { useState } from 'react'
import {
  BookOpen,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronRight,
  Clock3,
  FileText,
  GraduationCap,
  Layers3,
  ListChecks,
  Pencil,
  Plus,
  Sparkles,
  Upload,
  UsersRound,
} from 'lucide-react'
import { api, avg, byNewest, dateKey, daysUntil, dayDate, printDate, subjectColor } from './data'
import { Button, Empty, ErrorMsg, IconBtn, PageHead, SearchBox, Select, SubjectIcon, Badge } from './ui'
import { MaterialList, Metrics, PerformanceChart } from './dashboard'
export function Library({ state, open }) {
  const [search, setSearch] = useState(''),
    [subject, setSubject] = useState('All subjects')
  const list = state.material
    .filter(
      (m) =>
        (subject === 'All subjects' || m.subject === subject) &&
        (m.title + ' ' + m.subject).toLowerCase().includes(search.toLowerCase()),
    )
    .sort(byNewest)
  return (
    <>
      <PageHead
        title="Study materials"
        description="Your PDF library, summaries, and key concepts."
      >
        <Button icon={Upload} onClick={() => open('upload')}>
          Upload PDF
        </Button>
      </PageHead>
      <section className="panel">
        <div className="list-tools">
          <SearchBox value={search} onChange={setSearch} />
          <Select
            aria-label="Filter by subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          >
            <option>All subjects</option>
            {[...new Set(state.material.map((m) => m.subject))].sort().map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </div>
        <MaterialList items={list} onOpen={(m) => open('material', m)} />
      </section>
    </>
  )
}
export function History({ results, open }) {
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Quiz history</h2>
          <p>Your completed practice sessions</p>
        </div>
        <span className="count">{results.length}</span>
      </div>
      {results.length ? (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Quiz</th>
                <th>Score</th>
                <th>Completed</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {[...results].sort(byNewest).map((r) => (
                <tr key={r.id}>
                  <td>
                    <button className="material-name" onClick={() => open('result', r)}>
                      <SubjectIcon subject={r.subject} />
                      <span>
                        <b>{r.title}</b>
                        <small>{r.total} questions</small>
                      </span>
                    </button>
                  </td>
                  <td>
                    <b className="score-pill">{r.score}%</b>
                  </td>
                  <td>{printDate(r.created)}</td>
                  <td>
                    <IconBtn
                      icon={ChevronRight}
                      label={'Review ' + r.title}
                      onClick={() => open('result', r)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty icon={ListChecks} title="No completed quizzes">
          Start your first practice quiz to track your results.
        </Empty>
      )}
    </section>
  )
}
export function Studio({ state, community, open, refresh }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const hidden = new Set(community.hiddenCards || [])
  const materials = [...state.material].sort(byNewest)
  const visible = materials.filter(m => !hidden.has(m.id))
  async function changeVisibility(id, hidden) {
    setBusy(true)
    setError('')
    try {
      await api('/community/practice-card', 'POST', {id, hidden})
      await refresh()
    } catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }
  return (
    <>
      <PageHead title="Quiz studio" description="Practice the concepts in your own study materials.">
        <Button icon={Sparkles} disabled={!visible.length && materials.length > 0} onClick={() => open('quiz', {fromStudio: true})}>Start a quiz</Button>
      </PageHead>
      <h2 className="subhead">Practice by material</h2>
      <ErrorMsg error={error}/>
      <div className="practice-grid">
        {visible.slice(0,3).map(m => (
          <div key={m.id} className="studio-material">
            <button className="practice-card" onClick={() => open('quiz', { materialId: m.id, fromStudio: true })}>
              <SubjectIcon subject={m.subject}/><h3>{m.title}</h3><span>{m.subject}</span>
              <b>Generate quiz <Sparkles size={15}/></b>
            </button>
            <button className="text-link" disabled={busy} aria-label={'Hide ' + m.title + ' from practice'} onClick={() => changeVisibility(m.id,true)}>Hide from practice</button>
          </div>
        ))}
      </div>
      {!visible.length && <p className="muted">Upload a material or restore a hidden card to practise here.</p>}
      {hidden.size > 0 && <details className="panel learn-card"><summary>Hidden practice cards ({hidden.size})</summary>
        {materials.filter(m => hidden.has(m.id)).map(m => <div className="study-row" key={m.id}><span>{m.title}</span>
          <Button secondary disabled={busy} onClick={() => changeVisibility(m.id,false)}>Restore</Button>
        </div>)}
      </details>}
      <MockExam state={{...state, material: visible}} refresh={refresh}/>
      <History results={state.result} open={open} />
    </>
  )
}
export function Performance({ state,community,open,navigate }) {
  const groups = [...new Set(state.result.map((r) => r.subject))]
    .map((subject) => ({
      subject,
      score: avg(state.result.filter((r) => r.subject === subject)),
      count: state.result.filter((r) => r.subject === subject).length,
    }))
    .sort((a, b) => b.score - a.score)
  return (
    <>
      <PageHead
        title="Performance"
        description="Explore your quiz scores, study habits, and progress by subject."
      />
      <Metrics state={state} />
      <StudyProgress {...{state,community,open,navigate}}/><PracticeBlock {...{state,community,open}}/>
      <div className="space-top">
        <PerformanceChart results={state.result} large />
      </div>
      <section className="panel space-top">
        <div className="panel-head">
          <h2>Scores by subject</h2>
        </div>
        {groups.length ? (
          groups.map((g) => (
            <div className="subject-score" key={g.subject}>
              <SubjectIcon subject={g.subject} />
              <span>
                <b>{g.subject}</b>
                <small>{g.count} quizzes</small>
              </span>
              <progress value={g.score} max="100" />
              <strong>{g.score}%</strong>
            </div>
          ))
        ) : (
          <Empty title="No scores yet">Complete a quiz to compare subjects.</Empty>
        )}
      </section>
    </>
  )
}
export function Planner({ state, open }) {
  const [filter, setFilter] = useState('Upcoming')
  const rows = state.exam
    .filter(
      (e) =>
        filter === 'All exams' ||
        (filter === 'Upcoming' ? e.date >= dateKey() : e.date < dateKey()),
    )
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
  return (
    <>
      <PageHead title="Exam planner" description="Keep exam dates and subjects in one place.">
        <Button icon={Plus} onClick={() => open('exam')}>
          Add exam
        </Button>
      </PageHead>
      <section className="panel">
        <div className="list-tools">
          <h2>Your exams</h2>
          <Select
            aria-label="Exam date filter"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            {['Upcoming', 'Past exams', 'All exams'].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </Select>
        </div>
        {rows.length ? (
          rows.map((e) => (
            <button className="planner-row" key={e.id} onClick={() => open('exam', e)}>
              <span className={'date-tile ' + subjectColor(e.subject)}>
                <small>{printDate(e.date, { month: 'short' })}</small>
                <b>{dayDate(e.date).getDate()}</b>
              </span>
              <span className="exam-text">
                <strong>{e.title}</strong>
                {e.totalMarks!=null&&<small>{e.totalMarks} marks{e.passMarks!=null?' · Pass '+e.passMarks:''}{e.targetMarks!=null?' · Target '+e.targetMarks:''}</small>}
                <small>
                  {e.subject} ·{' '}
                  {printDate(e.date, {
                    weekday: 'long',
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                  })}
                </small>
              </span>
              <span className="exam-time">
                <Clock3 size={15} />
                {e.time}
              </span>
              <Pencil size={16} />
            </button>
          ))
        ) : (
          <Empty icon={CalendarDays} title="No exams here">
            Add an exam or select another date filter.
          </Empty>
        )}
      </section>
    </>
  )
}
export function Students({ state, open }) {
  const [search, setSearch] = useState('')
  const rows = state.student
    .filter((s) =>
      (s.name + ' ' + s.course + ' ' + s.email).toLowerCase().includes(search.toLowerCase()),
    )
    .sort((a, b) => a.name.localeCompare(b.name))
  return (
    <>
      <PageHead title="Students" description="Manage student profiles and course enrollments.">
        <Button icon={Plus} onClick={() => open('student')}>
          Add student
        </Button>
      </PageHead>
      <section className="panel">
        <div className="list-tools">
          <h2>
            Student roster <span className="count">{state.student.length}</span>
          </h2>
          <SearchBox placeholder="Search students…" value={search} onChange={setSearch} />
        </div>
        {rows.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Course or class</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <button className="material-name" onClick={() => open('student', s)}>
                        <span className="student-circle">{s.name.slice(0, 1)}</span>
                        <span>
                          <b>{s.name}</b>
                          <small>{s.email}</small>
                        </span>
                      </button>
                    </td>
                    <td>{s.course}</td>
                    <td>
                      <IconBtn
                        label={'Edit ' + s.name}
                        icon={Pencil}
                        onClick={() => open('student', s)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            icon={UsersRound}
            title={search ? 'No matching students' : 'Your student roster is empty'}
          >
            {search
              ? 'Try a different name or course.'
              : 'Add a student to save their contact details and course.'}
          </Empty>
        )}
      </section>
    </>
  )
}
