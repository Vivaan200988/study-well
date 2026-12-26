import {CurriculumEditor} from './curriculum-editions'
import {SiteControls} from './site-controls'
import {AccountPrivacy} from './privacy'
import {AISettings} from './ai-settings'
import { Hierarchy } from './hierarchy'
import { BannerSettings } from './management'
import { Analyzer } from './analyzer'
import { ContentManager, Audit, csvFile, SiteSettings, Reply, Snapshots } from './management'
import spec from '../shared/content-spec.json'
import React, { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { OwnerNav, OwnerOverview } from './owner-overview'
import { api } from './data'
import { Button, ErrorMsg, Select } from './ui'

function Directory({ rows, columns, query }) {
  const matches = rows.filter((row) =>
    columns.some(([key]) => String(row[key]).toLowerCase().includes(query.trim().toLowerCase())),
  )
  return matches.length ? (
    <div className="owner-table">
      <table>
        <thead>
          <tr>
            {columns.map(([key, label]) => (
              <th key={key}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matches.map((row, i) => (
            <tr key={i}>
              {columns.map(([key]) => (
                <td key={key}>{row[key]}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <p className="muted">No matching records.</p>
  )
}
function Accounts({ role }) {
  const [query, setQuery] = useState('')
  const [expiry, setExpiry] = useState('')
  const [result, setResult] = useState(null)
  const [revision, bump] = useState(0),
    [issue, setIssue] = useState(''),
    [selected, select] = useState(''),
    [changing, setChanging] = useState(false)
  useEffect(() => {
    let active = true
    const timer = setTimeout(() => {
      api('/community/accounts', 'POST', { role, query })
        .then((rows) => active && setResult({ rows }))
        .catch((error) => active && setResult({ error: error.message }))
    }, 200)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [role, query, revision])
  return (
    <>
      <h2>{role === 'student' ? 'Student' : 'Teacher'} directory</h2>
      <label className="learn-form">
        Search by username, institution or course
        <input
          value={query}
          maxLength={150}
          onChange={(e) => {
            setResult(null)
            setQuery(e.target.value)
          }}
        />
      </label>
      {result?.error ? (
        <ErrorMsg error={result.error} />
      ) : result ? (
        <>
          <p>Showing up to 100 matching accounts.</p>
          <Button
            secondary
            disabled={!result.rows.length}
            onClick={() =>
              csvFile(
                result.rows.map(({ account_id, ...fields }) => fields),
                'accounts',
              )
            }
          >
            Export matching accounts
          </Button>
          <div className="learn-form">
            <label>
              Manage account
              <Select value={selected} onChange={(e) => select(e.target.value)}>
                <option value="">Choose an account</option>
                {result.rows.map((r) => (
                  <option key={r.account_id} value={r.account_id}>
                    {r.handle} · {r.suspended ? 'Suspended' : 'Active'}
                  </option>
                ))}
              </Select>
            </label>
            {result.rows.some((r) => r.account_id === selected) && (
              <form
                className="learn-form"
                onSubmit={async (e) => {
                  e.preventDefault()
                  if (
                    !confirm(
                      expiry ? 'Grant premium access until ' + expiry + '?' : 'End premium access?',
                    )
                  )
                    return
                  setChanging(true)
                  setIssue('')
                  try {
                    await api('/community/premium', 'POST', {
                      account_id: selected,
                      expires: expiry,
                    })
                    bump((x) => x + 1)
                  } catch (e) {
                    setIssue(e.message)
                  } finally {
                    setChanging(false)
                  }
                }}
              >
                <label>
                  Complimentary premium expiry (blank to revoke)
                  <input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
                </label>
                <Button secondary busy={changing}>
                  Update premium access
                </Button>
              </form>
            )}
            {result.rows.some((r) => r.account_id === selected) && (
              <Button
                secondary
                disabled={changing}
                onClick={async () => {
                  const row = result.rows.find((r) => r.account_id === selected)
                  const suspend = !row.suspended
                  if (!confirm((suspend ? 'Suspend ' : 'Restore ') + row.handle + '?')) return
                  setChanging(true)
                  setIssue('')
                  try {
                    await api('/community/control', 'POST', {
                      account_id: selected,
                      suspended: suspend,
                    })
                    select('')
                    bump((x) => x + 1)
                  } catch (e) {
                    setIssue(e.message)
                  } finally {
                    setChanging(false)
                  }
                }}
              >
                {result.rows.find((r) => r.account_id === selected)?.suspended
                  ? 'Restore account'
                  : 'Suspend account'}
              </Button>
            )}
            <ErrorMsg error={issue} />
          </div>
          <Directory
            rows={result.rows}
            query=""
            columns={[
              ['handle', 'Username'],
              ['institution', 'Institution'],
              ['course', 'Course'],
              ['level', 'Level'],
              ['premium_until', 'Premium until'],
              ['last_activity', 'Last recorded activity (UTC)'],
              role === 'student' ? ['hours', 'Study hours'] : ['classes', 'Classes'],
            ]}
          />
        </>
      ) : (
        <p role="status">Loading accounts…</p>
      )}
    </>
  )
}
export function Admin() {
  const [days, setDays] = useState(30),
    [report, setReport] = useState(null),
    [tab, setTab] = useState('Overview'),
    [version, setVersion] = useState(0),
    [query, setQuery] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [message, setMessage] = useState(''),
    [audience, setAudience] = useState('student')
  useEffect(() => {
    let active = true
    setError('')
    setReport(null)
    api('/community/report', 'POST', { days })
      .then((r) => active && setReport(r))
      .catch((e) => active && setError(e.message))
    return () => {
      active = false
    }
  }, [days, version])
  async function action(work) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await work()
      setVersion((v) => v + 1)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  const [targets, setTargets] = useState({})
  const total = report?.performance.reduce((sum, r) => sum + r.attempts, 0) || 0
  function select(section) {
    setTab(section)
    setQuery('')
    setNotice('')
  }
  return (
    <div className="console-body">
      <OwnerNav tab={tab} select={select}/>
      <div className="console-content">
        <header className="console-title">
          <div><p>Owner workspace</p><h1>{tab}</h1></div>
          <Button secondary icon={RefreshCw} onClick={() => setVersion(v=>v+1)}>Refresh report</Button>
        </header>
        <ErrorMsg error={error}/>
        {notice && <p role="status">{notice}</p>}
        {report ? tab === 'Overview' ? (
          <OwnerOverview report={report} days={days} setDays={setDays} select={select}/>
        ) : (
            <section className="console-card console-tool">
              {spec.kinds.includes(tab) && <ContentManager key={tab} kind={tab} />}
              {tab === 'Publish curriculum' && <CurriculumEditor/>}
              {tab === 'Paper analyzer' && <Analyzer />}
              {tab === 'Website analytics' && (
                <>
                  <h2>Signed-in website activity</h2>
                  <label>
                    Report period
                    <Select value={days} onChange={(e) => setDays(Number(e.target.value))}>
                      {[1, 7, 30, 90, 365].map((d) => (
                        <option key={d} value={d}>
                          Last {d} days
                        </option>
                      ))}
                    </Select>
                  </label>
                  <Button
                    secondary
                    disabled={!report.traffic?.length}
                    onClick={() => csvFile(report.traffic, 'daily-activity')}
                  >
                    Export daily activity
                  </Button>
                  <Directory
                    rows={report.traffic || []}
                    query=""
                    columns={[
                      ['day', 'Date (UTC)'],
                      ['visitors', 'Unique accounts'],
                      ['views', 'Page views'],
                    ]}
                  />
                  <h3>Popular pages</h3>
                  <Directory
                    rows={report.popular_pages || []}
                    query=""
                    columns={[
                      ['page', 'Page'],
                      ['views', 'Page views'],
                      ['visitors', 'Unique accounts'],
                    ]}
                  />
                </>
              )}
              {tab === 'Advertisements' && (
                <BannerSettings config={report.banner} action={action} busy={busy} />
              )}{' '}
              {tab === 'Academic hierarchy' && <Hierarchy />}
              {tab === 'Audit log' && <Audit />}
              {tab === 'Account deletion requests' && <AccountPrivacy manage/>}
              {tab === 'Plans and availability' && <SiteControls owner/>}
              {tab === 'Studywell AI settings' && <AISettings/>}
              {tab === 'Website settings' && (
                <SiteSettings settings={report.settings} action={action} busy={busy} />
              )}{' '}
              {tab === 'Content backups' && <Snapshots />}
              {tab === 'Performance' && (
                <>
                  <div className="owner-heading">
                    <h2>Learning performance</h2>
                    <label>
                      Report period{' '}
                      <Select value={days} onChange={(e) => setDays(Number(e.target.value))}>
                        {[1, 7, 30, 90, 365].map((d) => (
                          <option key={d} value={d}>
                            Last {d} days
                          </option>
                        ))}
                      </Select>
                    </label>
                  </div>
                  <p>
                    {total} completed quizzes
                    {total > 0
                      ? ' · ' +
                        Math.round(
                          report.performance.reduce((s, r) => s + r.attempts * r.score, 0) / total,
                        ) +
                        '% average score'
                      : ''}{' '}
                    · {(report.overview.seconds / 3600).toFixed(1)} lifetime study hours
                  </p>
                  {total > 0 ? (
                    <div className="owner-chart" aria-label="Daily average quiz score">
                      {report.performance.map((r) => (
                        <div key={r.day}>
                          <span>{r.day}</span>
                          <progress max="100" value={r.score} />
                          <b>{r.score}%</b>
                          <small>{r.attempts} quizzes</small>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="muted">Completed quizzes will appear here.</p>
                  )}
                  <Button
                    secondary
                    disabled={!total}
                    onClick={() => csvFile(report.performance, 'quiz-performance')}
                  >
                    Export performance CSV
                  </Button>
                  <h3>Attendance in this period</h3>
                  {report.attendance.length ? (
                    <div className="chips">
                      {report.attendance.map((r) => (
                        <span key={r.status}>
                          {r.status} · {r.n}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p>No attendance recorded for these dates.</p>
                  )}
                </>
              )}
              {['Students', 'Teachers'].includes(tab) && (
                <Accounts key={tab} role={tab === 'Students' ? 'student' : 'teacher'} />
              )}
              {['Courses', 'Classes'].includes(tab) && (
                <>
                  <h2>{tab === 'Courses' ? 'Course enrolment' : 'Class directory'}</h2>
                  <label className="learn-form">
                    Search {tab.toLowerCase()}
                    <input value={query} onChange={(e) => setQuery(e.target.value)} />
                  </label>
                  <Directory
                    rows={tab === 'Courses' ? report.courses : report.classes}
                    columns={
                      tab === 'Courses'
                        ? [
                            ['course', 'Course'],
                            ['institution', 'Institution'],
                            ['level', 'Level'],
                            ['students', 'Students'],
                          ]
                        : [
                            ['name', 'Class'],
                            ['subject', 'Subject'],
                            ['teacher', 'Teacher'],
                            ['students', 'Students'],
                          ]
                    }
                    query={query}
                  />
                </>
              )}
              {(tab === 'Support'||tab==='Syllabus issues') && (
                <>
                  <h2>{tab==='Support'?'Open support requests':'Syllabus issues'}</h2>
                  {!report.tickets.filter(t=>tab==='Support'||t.message.startsWith('Syllabus issue\n')).length && <p>No open requests.</p>}
                  {report.tickets.filter(t=>tab==='Support'||t.message.startsWith('Syllabus issue\n')).map((t) => (
                    <div className="study-row" key={t.id}>
                      <span>
                        <b>{t.message}</b>
                        <Reply ticket={t} busy={busy} action={action} />
                        <small>{new Date(t.created * 1000).toLocaleDateString()}</small>
                      </span>
                      <Button
                        secondary
                        busy={busy}
                        onClick={() =>
                          action(async () => {
                            await api('/community/resolve', 'POST', { id: t.id })
                            setNotice('Request resolved.')
                          })
                        }
                      >
                        Mark resolved
                      </Button>
                    </div>
                  ))}
                </>
              )}
              {tab === 'Announcements' && (
                <form
                  className="learn-form"
                  onSubmit={(e) => {
                    e.preventDefault()
                    action(async () => {
                      const r = await api('/community/announce', 'POST', {
                        message,
                        audience,
                        ...targets,
                      })
                      setNotice('Delivered to ' + r.recipients + ' notification inboxes.')
                      setMessage('')
                    })
                  }}
                >
                  <h2>Send an announcement</h2>
                  <details>
                    <summary>Narrow the audience</summary>
                    {Object.entries({
                      institution: 'University or institution',
                      course: 'Course or branch',
                      level: 'Level and semester',
                      handle: 'Individual username',
                    }).map(([k, label]) => (
                      <label key={k}>
                        {label}
                        <input
                          maxLength={150}
                          placeholder="All"
                          value={targets[k] || ''}
                          onChange={(e) => setTargets({ ...targets, [k]: e.target.value })}
                        />
                      </label>
                    ))}
                  </details>
                  <label>
                    Audience
                    <Select value={audience} onChange={(e) => setAudience(e.target.value)}>
                      <option value="student">Students</option>
                      <option value="teacher">Teachers</option>
                      <option value="everyone">Everyone with a profile</option>
                    </Select>
                  </label>
                  <label>
                    Message
                    <textarea
                      maxLength={500}
                      required
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                    />
                  </label>
                  <Button disabled={!message.trim() || busy}>Send announcement</Button>
                </form>
              )}
            </section>
      ) : (
        !error && <p role="status">Loading site report…</p>
      )}
      </div>
    </div>
  )
}
