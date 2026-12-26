import React, { useId, useState } from 'react'
import {
  Activity,
  ArrowUpRight,
  ArrowDownRight,
  BookOpen,
  CalendarDays,
  ChartNoAxesCombined,
  CheckCheck,
  ChevronRight,
  Clock3,
  FileText,
  Flame,
  FolderOpen,
  Layers3,
  ListChecks,
  MoreHorizontal,
  Plus,
  Sparkles,
  Sun,
  Target,
  Upload,
  TrendingUp,
  Video,
  MessageCircle,
  ShieldCheck,
} from 'lucide-react'
import {
  avg,
  before,
  byNewest,
  dateKey,
  daysUntil,
  printDate,
  subjectColor,
  trends,
  dayDate,
} from './data'
import { Badge, Button, Empty, IconBtn, Select, SubjectIcon, TextLink } from './ui'
import { NextTask } from './next-task.jsx'

export function Metrics({ state }) {
  const m = trends(state)
  const items = [
    {
      label: 'Study materials',
      value: state.material.length,
      unit: '',
      icon: FolderOpen,
      tone: 'sage',
      note: m.material + ' this week',
      change: true,
    },
    {
      label: 'Quizzes completed',
      value: state.result.length,
      icon: ListChecks,
      tone: 'lavender',
      note: m.quizzes + ' this week',
      change: true,
    },
    {
      label: 'Average score',
      value: state.result.length ? m.score : '—',
      unit: state.result.length ? '%' : '',
      icon: Target,
      tone: 'peach',
      note: !state.result.length ? 'Awaiting first quiz' : m.gain === null ? 'Across all quizzes' : Math.abs(m.gain) + ' pts this week',
      change: m.gain !== null,
      down: m.gain < 0,
    },
    {
      label: 'Study streak',
      value: m.streak,
      unit: ' days',
      icon: Flame,
      tone: 'gold',
      note: 'Best of ' + m.best + ' days',
      change: false,
    },
  ]
  return (
    <div className="metrics">
      {items.map(({ label, value, unit, icon: Icon, tone, note, change, down }) => (
        <div className="metric" key={label}>
          <div className="metric-label">
            <span className={'metric-icon ' + tone}>
              <Icon size={18} />
            </span>
            <span>{label}</span>
          </div>
          <strong>
            {value}
            <span className={unit === ' days' ? 'unit' : ''}>{unit}</span>
          </strong>
          <div className={'metric-note ' + (change ? 'positive' : '')}>
            {change ? (
              down ? (
                <ArrowDownRight size={13} />
              ) : (
                <TrendingUp size={13} />
              )
            ) : (
              <Flame size={13} />
            )}{' '}
            {note}
          </div>
        </div>
      ))}
    </div>
  )
}

export function PerformanceChart({ results, large = false }) {
  const [range, setRange] = useState('7'),
    [active, setActive] = useState(null)
  const gid = useId().replace(/:/g, '')
  const n = Number(range),
    bins = Array.from({ length: 7 }, (_, i) => {
      const start = Math.floor(((6 - i) * n) / 7),
        end = Math.floor(((7 - i) * n) / 7) - 1
      const rows = results.filter(
        (r) => r.created.slice(0, 10) >= before(end) && r.created.slice(0, 10) <= before(start),
      )
      return { key: before(start), value: rows.length ? avg(rows) : null }
    })
  const coords = bins.map((b, i) => ({
    ...b,
    x: 43 + i * 82,
    y: b.value === null ? null : 14 + (100 - b.value) * 1.52,
  }))
  const points = coords.filter((b) => b.y !== null)
  function curve(pts) {
    if (!pts.length) return ''
    let d = 'M ' + pts[0].x + ' ' + pts[0].y
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1],
        v = pts[i],
        m = (p.x + v.x) / 2
      d += ' C ' + m + ' ' + p.y + ' ' + m + ' ' + v.y + ' ' + v.x + ' ' + v.y
    }
    return d
  }
  const path = curve(points)
  return (
    <section className={'panel chart-panel ' + (large ? 'large-chart' : '')}>
      <div className="panel-head">
        <div>
          <h2>Study performance</h2>
          <p>Average quiz score over time</p>
        </div>
        <Select
          aria-label="Performance time range"
          value={range}
          onChange={(e) => {
            setRange(e.target.value)
            setActive(null)
          }}
        >
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
        </Select>
      </div>
      {points.length ? (
        <div className="chart">
          <svg
            viewBox="0 0 560 199"
            preserveAspectRatio="none"
            role="img"
            aria-label={'Average quiz scores for the last ' + range + ' days'}
          >
            <defs>
              <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#70aa76" stopOpacity=".29" />
                <stop offset="100%" stopColor="#86b78b" stopOpacity=".025" />
              </linearGradient>
            </defs>
            {[100, 75, 50, 25, 0].map((v) => {
              const y = 14 + (100 - v) * 1.52
              return (
                <g key={v}>
                  <line x1="43" x2="535" y1={y} y2={y} className="grid" />
                  <text x="31" y={y + 4} textAnchor="end">
                    {v}%
                  </text>
                </g>
              )
            })}
            <path
              d={path + ' L ' + points.at(-1).x + ' 166 L ' + points[0].x + ' 166 Z'}
              fill={'url(#' + gid + ')'}
            />
            <path d={path} className="chart-line" />
            {coords.map((p, i) => (
              <g key={p.key}>
                <text x={p.x} y="192" textAnchor="middle">
                  {range === '7' ? printDate(p.key, { weekday: 'short' }) : printDate(p.key)}
                </text>
                {p.y !== null && (
                  <g
                    tabIndex="0"
                    role="button"
                    aria-label={printDate(p.key) + ', ' + p.value + ' percent'}
                    onMouseEnter={() => setActive(i)}
                    onMouseLeave={() => setActive(null)}
                    onFocus={() => setActive(i)}
                    onBlur={() => setActive(null)}
                    onClick={() => setActive(i)}
                    onKeyDown={(e) => {
                      if (['Enter', ' '].includes(e.key)) setActive(i)
                    }}
                  >
                    <circle cx={p.x} cy={p.y} r="13" fill="transparent" />
                    <circle cx={p.x} cy={p.y} r={active === i ? 5 : 3.8} className="chart-dot" />
                  </g>
                )}
              </g>
            ))}
          </svg>
          {active !== null && (
            <span className="chart-tip">
              {printDate(coords[active].key)} · {coords[active].value}%
            </span>
          )}
        </div>
      ) : (
        <Empty icon={TrendingUp} title="Your progress starts here">
          Complete a quiz to see your scores.
        </Empty>
      )}
    </section>
  )
}

export function Upcoming({ exams, open, navigate }) {
  const sorted = exams
    .filter((e) => e.date >= dateKey())
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
    .slice(0, 3)
  return (
    <section className="panel exam-panel">
      <div className="panel-head">
        <div className="title-icon">
          <CalendarDays size={17} />
          <h2>Upcoming exams</h2>
        </div>
        <IconBtn label="Add an exam" icon={Plus} onClick={() => open('exam')} />
      </div>
      <div className="exam-rows">
        {sorted.map((e) => (
          <button className="exam-row" key={e.id} onClick={() => open('exam', e)}>
            <span className={'date-tile ' + subjectColor(e.subject)}>
              <small>{printDate(e.date, { month: 'short' })}</small>
              <b>{dayDate(e.date).getDate()}</b>
            </span>
            <span className="exam-text">
              <strong>{e.title}</strong>
              <small>{e.subject}</small>
            </span>
            <span className="due">
              {daysUntil(e.date) === 0 ? 'Today' : daysUntil(e.date) + 'd left'}
            </span>
          </button>
        ))}
        {!sorted.length && (
          <Empty icon={CalendarDays} title="No upcoming exams">
            Add an exam to start planning.
          </Empty>
        )}
      </div>
      <div className="panel-foot">
        <TextLink onClick={() => navigate('planner')}>Open exam planner</TextLink>
      </div>
    </section>
  )
}

export function MaterialList({ items, onOpen }) {
  return items.length ? (
    <div className="table-scroll">
      <table className="material-table">
        <thead>
          <tr>
            <th>Material name</th>
            <th>Subject</th>
            <th>Date added</th>
            <th aria-label="Open material" />
          </tr>
        </thead>
        <tbody>
          {items.map((m) => (
            <tr key={m.id}>
              <td>
                <button className="material-name" onClick={() => onOpen(m)}>
                  <SubjectIcon subject={m.subject} />
                  <span>
                    <b>{m.title}</b>
                    <small>
                      PDF document · {m.pages} {m.pages === 1 ? 'page' : 'pages'}
                    </small>
                  </span>
                </button>
              </td>
              <td>
                <Badge subject={m.subject} />
              </td>
              <td className="muted">{printDate(m.created)}</td>
              <td>
                <IconBtn
                  label={'View ' + m.title}
                  icon={MoreHorizontal}
                  onClick={() => onOpen(m)}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <Empty title="No materials found">Upload a PDF or change your search.</Empty>
  )
}

export function Dashboard({ state, community, open, navigate }) {
  const today = new Date()
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <div className="hero-date">
            <span className="date-rule" />
            {today.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
          </div>
          <h1>Welcome back, {state.user.name.split(' ')[0]}.</h1>
          <p>Let’s make a little progress on your exam prep today.</p>
          <div className="hero-actions">
            <Button icon={Sparkles} onClick={() => open('quiz')}>
              Start a quiz
            </Button>
            <Button secondary icon={Upload} onClick={() => open('upload')}>
              Upload PDF
            </Button>
          </div>
        </div>
        <div aria-hidden="true" className="hero-art">
          <img src="/study-desk.webp" alt="" />
        </div>
      </section>
      <NextTask {...{state,community,open,navigate}}/>
      <div className="section-heading">
        <h2>At a glance</h2>
        <span className="overview-label">
          <Clock3 size={13} /> All time
        </span>
      </div>
      <Metrics state={state} />
      <section className="dashboard-shortcuts" aria-label="Study shortcuts">
        <article className="panel shortcut-card">
          <span className="shortcut-icon sage"><Sparkles size={18} /></span>
          <div><h3>Studywell AI tutor</h3><p>Ask a doubt, explain a topic, or revise from your uploaded material.</p></div>
          <Button secondary onClick={() => navigate('tutor')}>Open tutor</Button>
        </article>
        <article className="panel shortcut-card">
          <span className="shortcut-icon lavender"><Video size={18} /></span>
          <div><h3>Live classes</h3><p>Join a scheduled teacher lecture or invite-only study group from My Classes.</p></div>
          <Button secondary onClick={() => navigate('classes')}>View classes</Button>
        </article>
        <article className="panel shortcut-card">
          <span className="shortcut-icon peach"><ShieldCheck size={18} /></span>
          <div><h3>Your data stays yours</h3><p>Progress is calculated from your activity. Manage privacy and memory in your profile.</p></div>
          <Button secondary onClick={() => navigate('profile')}>Privacy settings</Button>
        </article>
      </section>
      <div className="overview-panels">
        <PerformanceChart results={state.result} />
        <Upcoming exams={state.exam} open={open} navigate={navigate} />
      </div>
      <section className="panel recent">
        <div className="panel-head">
          <div>
            <h2>Recent materials</h2>
            <p>Your latest study documents</p>
          </div>
          <TextLink onClick={() => navigate('materials')}>View library</TextLink>
        </div>
        <MaterialList
          items={[...state.material].sort(byNewest).slice(0, 3)}
          onOpen={(m) => open('material', m)}
        />
      </section>
    </>
  )
}
