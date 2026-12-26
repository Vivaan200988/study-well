import React, { useState } from 'react'
import {
  Activity,
  BookMarked,
  BookOpen,
  ChartColumn,
  ChevronDown,
  ClipboardList,
  Files,
  GraduationCap,
  Inbox,
  LayoutDashboard,
  Menu,
  MessageSquare,
  Search,
  Settings,
  Users,
} from 'lucide-react'
import spec from '../shared/content-spec.json'
import { Select } from './ui'

const groups = [
  ['Insights', ChartColumn, ['Performance', 'Website analytics', 'Audit log']],
  ['People', Users, ['Students', 'Teachers', 'Classes']],
  [
    'Academics',
    BookOpen,
    ['Courses', 'Publish curriculum', 'Academic hierarchy', ...spec.kinds, 'Paper analyzer'],
  ],
  ['Inbox', Inbox, ['Support', 'Syllabus issues', 'Announcements']],
  [
    'Settings',
    Settings,
    [
      'Plans and availability',
      'Studywell AI settings',
      'Website settings',
      'Content backups',
      'Advertisements',
      'Account deletion requests',
    ],
  ],
]

export function OwnerNav({ tab, select }) {
  const [query, setQuery] = useState('')
  const [menu, setMenu] = useState(false)
  const group = groups.find(([, , items]) => items.includes(tab))?.[0]
  const [expanded, expand] = useState(null)
  const filter = query.trim().toLowerCase()
  function go(section) {
    select(section)
    expand(groups.find(([, , items]) => items.includes(section))?.[0] || null)
    setMenu(false)
    setQuery('')
  }
  const matches = groups
    .map(([label, Icon, items]) => [
      label,
      Icon,
      items.filter((item) => (label + ' ' + item).toLowerCase().includes(filter)),
    ])
    .filter(([, , items]) => items.length)
  return (
    <nav className="console-rail" aria-label="Administration">
      <button
        className="console-menu-toggle"
        aria-expanded={menu}
        aria-controls="console-sections"
        onClick={() => setMenu(!menu)}
      >
        <Menu size={18} /> Sections <span>{tab}</span>
      </button>
      <div className="console-sections" id="console-sections" data-open={menu}>
        <label className="console-search">
          <Search size={17} />
          <input
            aria-label="Find a section"
            placeholder="Find a section"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {'overview'.includes(filter) && (
          <button
            className="console-home"
            aria-current={tab === 'Overview' ? 'page' : undefined}
            onClick={() => go('Overview')}
          >
            <LayoutDashboard size={18} />
            Overview
          </button>
        )}
        {matches.map(([label, Icon, items]) => {
          const open = !!filter || (expanded ?? group) === label
          return (
            <div key={label} className="console-group">
              <button
                aria-expanded={open}
                aria-controls={'nav-' + label}
                onClick={() => expand(open ? '' : label)}
              >
                <Icon size={18} />
                {label}
                <ChevronDown size={15} className={open ? 'turned' : ''} />
              </button>
              <div id={'nav-' + label} hidden={!open}>
                {items.map((item) => (
                  <button
                    key={item}
                    aria-current={tab === item ? 'page' : undefined}
                    onClick={() => go(item)}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
          )
        })}
        {!matches.length && !'overview'.includes(filter) && (
          <p role="status">No matching sections.</p>
        )}
      </div>
    </nav>
  )
}

export function ReportRange({ days, setDays }) {
  return (
    <Select
      aria-label="Report period"
      value={days}
      onChange={(e) => setDays(Number(e.target.value))}
    >
      {[1, 7, 30, 90, 365].map((n) => (
        <option key={n} value={n}>
          Last {n} {n === 1 ? 'day' : 'days'}
        </option>
      ))}
    </Select>
  )
}

function ActivityChart({ rows, days }) {
  const count = Math.min(days, 7)
  const now = new Date()
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const day = 86400000
  const bins = Array.from({ length: count }, (_, i) => {
    const first = today - (days - 1 - Math.floor((i * days) / count)) * day
    const last = today - (days - Math.floor(((i + 1) * days) / count)) * day
    const start = new Date(first).toISOString().slice(0, 10)
    const end = new Date(last).toISOString().slice(0, 10)
    return {
      start,
      end,
      value: rows.filter((r) => r.day >= start && r.day <= end).reduce((s, r) => s + r.attempts, 0),
    }
  })
  const peak = Math.max(1, ...bins.map((b) => b.value))
  const total = bins.reduce((s, b) => s + b.value, 0)
  return (
    <div>
      <p className="console-stat">
        <strong>{total.toLocaleString()}</strong> completed quizzes
      </p>
      {total ? (
        <ol className="console-plot" aria-label="Completed quizzes by UTC date range">
          {bins.map((b) => (
            <li key={b.start} aria-label={b.start + ' to ' + b.end + ', ' + b.value + ' completed'}>
              <div title={b.start + ' to ' + b.end}>
                <span style={{ height: (100 * b.value) / peak + '%' }} />
                <b>{b.value}</b>
              </div>
              <small>
                {new Date(b.start + 'T12:00Z').toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  timeZone: 'UTC',
                })}
              </small>
            </li>
          ))}
        </ol>
      ) : (
        <p className="console-empty">
          <ChartColumn size={23} />
          Completed quizzes will appear here for this period.
        </p>
      )}
    </div>
  )
}

export function OwnerOverview({ report, days, setDays, select }) {
  return (
    <>
      <div className="console-metrics owner-metrics">
        {[
          ['students', 'Students', GraduationCap],
          ['teachers', 'Teachers', Users],
          ['classes', 'Classes', BookOpen],
          ['materials', 'Study files', Files],
        ].map(([key, label, Icon]) => (
          <article key={key}>
            <i>
              <Icon size={21} />
            </i>
            <div>
              <span>{label}</span>
              <strong>{report.overview[key].toLocaleString()}</strong>
            </div>
          </article>
        ))}
      </div>
      <div className="console-grid">
        <section className="console-card">
          <header>
            <h2>Learning activity</h2>
            <ReportRange days={days} setDays={setDays} />
          </header>
          <ActivityChart rows={report.performance} days={days} />
          <button className="console-link" onClick={() => select('Performance')}>
            View performance
          </button>
        </section>
        <section className="console-card">
          <header>
            <h2>Owner actions</h2>
          </header>
          {[
            [Inbox, 'Support', 'Support inbox', report.overview.open_tickets + ' open'],
            [BookMarked, 'Publish curriculum', 'Publish curriculum', ''],
            [MessageSquare, 'Announcements', 'Send an announcement', ''],
          ].map(([Icon, tab, label, detail]) => (
            <button className="console-action" key={tab} onClick={() => select(tab)}>
              <i>
                <Icon size={19} />
              </i>
              <b>{label}</b>
              {detail && <small>{detail}</small>}
            </button>
          ))}
        </section>
      </div>
      <section className="console-card">
        <header>
          <h2>Course enrolment</h2>
          <button className="console-link" onClick={() => select('Courses')}>
            View courses
          </button>
        </header>
        {report.courses.length ? (
          <div className="console-courses">
            {report.courses.slice(0, 4).map((c, i) => (
              <div key={i}>
                <i>
                  <ClipboardList size={18} />
                </i>
                <span>
                  <b>{c.course || 'Course unspecified'}</b>
                  <small>{[c.institution, c.level].filter(Boolean).join(' · ')}</small>
                </span>
                <strong>
                  {c.students} <small>{c.students === 1 ? 'student' : 'students'}</small>
                </strong>
              </div>
            ))}
          </div>
        ) : (
          <p className="console-empty">
            <Activity size={22} />
            Course enrolment appears when students complete their profiles.
          </p>
        )}
      </section>
    </>
  )
}
