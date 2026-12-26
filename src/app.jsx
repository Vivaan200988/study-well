import React, { useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Bell,
  BookOpen,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Columns2,
  Ellipsis,
  FolderOpen,
  GraduationCap,
  House,
  LayoutDashboard,
  Menu,
  Moon,
  Search,
  Settings2,
  Sparkles,
  Sun,
  UsersRound,
  Trophy,
  X,
} from 'lucide-react'
import { api, dateKey, printDate, daysUntil } from './data'
import { Brand, Button, Empty, IconBtn, Modal } from './ui'
import { Dashboard } from './dashboard'
import { Library, Performance, Planner, Students, Studio } from './pages'
import {
  Finder,
  ItemDialog,
  MaterialDialog,
  QuizDialog,
  ResultDialog,
  Settings,
  UploadDialog,
} from './dialogs'
import { Login, Profile } from './account'
import { Community, Leaderboard } from './community'
import { Catalog } from './catalog'
import { Timetable } from './timetable'
import { Tutor } from './tutor'
import { Classes } from './classes'
import { Admin } from './admin'
import { Notifications } from './notifications'
import './styles.css'
import './release-design.css'
import './owner-console.css'
const nav = [
  ['overview', 'Overview', LayoutDashboard],
  ['materials', 'Study materials', FolderOpen],
  ['studio', 'Quiz studio', Sparkles],
  ['performance', 'Performance', ChartNoAxesColumnIncreasing],
  ['planner', 'Exam planner', CalendarDays],
  ['students', 'Students', UsersRound],
  ['tutor', 'Studywell AI', Sparkles],
  ['syllabuses', 'Course syllabuses', BookOpen],
  ['circle', 'Study circle', UsersRound],
  ['leaderboard', 'Leaderboard', Trophy],
  ['classes', 'Classes', BookOpen],
  ['profile', 'My profile', GraduationCap],
]
const adminRoute = location.pathname === '/admin'
const currentPage = () => nav.find(([key]) => key === location.hash.slice(1))?.[0] || 'overview'
function storedTheme() {
  try {
    return localStorage.getItem('studywell-theme') || 'light'
  } catch {
    return 'light'
  }
}
function App() {
  const [state, setState] = useState(null),
    [requestedPage, setPage] = useState(currentPage),
    [theme, setTheme] = useState(storedTheme),
    [dialog, setDialog] = useState(null),
    [drawer, setDrawer] = useState(false),
    [toast, setToast] = useState(''),
    [fatal, setFatal] = useState('')
  const [maintenance, setMaintenance] = useState(false)
  const [session, setSession] = useState(null),
    [community, setCommunity] = useState(null)
  const preferences = community?.profile
  useEffect(() => {
    const rose = preferences?.accent === 'rose' || (preferences?.accent === 'auto' && preferences?.gender === 'female')
    document.documentElement.dataset.accent = rose && !adminRoute ? 'rose' : 'classic'
  }, [preferences?.gender, preferences?.accent])
  const teacher = community?.profile?.role === 'teacher'
  const teacherPages = ['classes', 'syllabuses', 'profile']
  const page = teacher && !teacherPages.includes(requestedPage) ? 'classes' : requestedPage
  useEffect(() => {
    if (!adminRoute && session?.authenticated && community?.profile)
      api('/community/visit', 'POST', { page }).catch(() => {})
  }, [page, session?.authenticated, Boolean(community?.profile)])
  const refresh = useCallback(async () => {
    const [data, c] = await Promise.all([api('/workspace'), api('/community')])
    setCommunity(c)
    if (c.profile) data.user.name = c.profile.handle
    setState(data)
  }, [])
  const load = useCallback(async () => {
    setFatal('')
    setMaintenance(false)
    try {
      const status = await api('/start', 'POST', {})
      setSession(status)
      if (status.authenticated) await refresh()
      else {
        setState(null)
        setCommunity(null)
      }
    } catch (e) {
      setMaintenance(!!e.maintenance)
      setFatal(e.message)
    }
  }, [refresh])
  useEffect(() => {
    load()
  }, [load])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem('studywell-theme', theme)
    } catch {}
  }, [theme])
  useEffect(() => {
    const onHash = () => {
      setPage(currentPage())
      setDrawer(false)
      setDialog(null)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  useEffect(() => {
    function key(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setDialog({ type: 'find' })
      }
      if (e.key === 'Escape') setDrawer(false)
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [])
  useEffect(() => {
    document.title =
      (adminRoute ? 'Admin dashboard' : nav.find((n) => n[0] === page)[1]) + ' · Studywell'
  }, [page])
  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(''), 4200)
    return () => clearTimeout(id)
  }, [toast])
  const navigate = (p) => {
    setDrawer(false)
    setDialog(null)
    if (p === page) return
    location.hash = p
  }
  const open = (type, item) => {
      setDrawer(false)
      setDialog({ type, item })
    },
    close = () => setDialog(null)
  async function done(message) {
    await refresh()
    close()
    setToast(message)
  }
  const first = state?.user.name || 'Studywell',
    initials = first
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((x) => x[0])
      .join('')
  function navGroup(from, to) {
    return nav
      .slice(from, to)
      .filter(([key]) => !teacher || teacherPages.includes(key))
      .map(([key, label, Icon]) => (
        <a
          key={key}
          href={'#' + key}
          onClick={() => setDrawer(false)}
          className={'nav-link ' + (page === key ? 'active' : '')}
          aria-current={page === key ? 'page' : undefined}
        >
          <Icon size={19} />
          <span>{label}</span>
        </a>
      ))
  }
  const [activity, setActivity] = useState({ items: [], unread: 0 })
  const [feedError, setFeedError] = useState('')
  const generation = useRef(0)
  const fetchActivity = useCallback(async () => {
    const id = ++generation.current
    try {
      const feed = await api('/community/activity')
      if (id === generation.current) {
        setActivity(feed)
        setFeedError('')
      }
    } catch (e) {
      if (id === generation.current) setFeedError(e.message)
    }
  }, [])
  useEffect(() => {
    if (!session?.authenticated) return
    const update = () => {
      if (!document.hidden) fetchActivity()
    }
    update()
    const timer = setInterval(update, 45000)
    window.addEventListener('focus', update)
    return () => {
      generation.current++
      clearInterval(timer)
      window.removeEventListener('focus', update)
    }
  }, [session?.authenticated, fetchActivity, dialog?.type === 'notifications'])
  const common = { state, open, navigate, close, done, refresh, community }
  if (maintenance) return <main className="owner-shell"><Brand/><section className="panel learn-card"><h1>Studywell maintenance</h1><p>{fatal}</p><button className="btn secondary" onClick={load}>Check again</button></section></main>
  if (session && !session.authenticated) return <Login session={session} load={load} />
  const profileForm = (
    <Profile
      profile={community?.profile}
      refresh={refresh}
      finish={(message, destination) => {
        setToast(message)
        navigate(destination)
      }}
      hasSyllabus={(c) =>
        state?.material.some((m) => m.purpose === 'Syllabus' && m.title === c.course + ' syllabus')
      }
    />
  )
  if (adminRoute)
    return (
      <main className="console-shell">
        <header className="console-top">
          <div className="console-wordmark"><GraduationCap size={25}/>Studywell</div>
          <div className="admin-actions">
            <a className="btn secondary" href="/">
              Back to Studywell
            </a>
            <IconBtn
              label="Switch color theme"
              icon={theme === 'light' ? Moon : Sun}
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            />
          </div>
        </header>
        {community?.admin ? (
          <Admin />
        ) : (
          <section className="panel learn-card" role="status">
            {fatal ? (
              <>
                <p>{fatal}</p>
                <Button onClick={load}>Retry</Button>
              </>
            ) : community ? (
              'Site owner access required.'
            ) : (
              'Opening dashboard…'
            )}
          </section>
        )}
      </main>
    )
  if (state && community && !community.profile)
    return (
      <main className="onboard">
        <Brand />
        {profileForm}
      </main>
    )
  return (
    <div className="app">
      <a
        className="skip"
        href="#main-content"
        onClick={(e) => {
          e.preventDefault()
          document.getElementById('main-content').focus()
        }}
      >
        Skip to content
      </a>
      {drawer && (
        <button
          className="drawer-shade"
          aria-label="Close navigation"
          onClick={() => setDrawer(false)}
        />
      )}
      <aside className={'sidebar ' + (drawer ? 'shown' : '')}>
        <a className="brand-link" href="#overview" aria-label="Studywell overview">
          <Brand />
        </a>
        <div className="nav-section">
          <p>Workspace</p>
          <nav aria-label="Workspace">{teacher ? navGroup(0, nav.length) : navGroup(0, 4)}</nav>
        </div>
        <div hidden={teacher} className="nav-section management">
          <p>Management</p>
          <nav aria-label="Management">{navGroup(4, nav.length)}</nav>
        </div>
        <div className="side-bottom">
          <button className="nav-link" onClick={() => open('settings')}>
            <Settings2 size={18} /> Settings
          </button>
          <button className="profile" onClick={() => open('settings')}>
            <span className="avatar">{initials}</span>
            <span>
              <b>{first}</b>
              <small>
                {community?.profile?.role === 'teacher' ? 'Teacher workspace' : 'Student workspace'}
              </small>
            </span>
            <ChevronDown size={15} />
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              className="mobile-menu icon-btn"
              onClick={() => setDrawer(true)}
              aria-label="Open navigation"
            >
              <Menu size={21} />
            </button>
            <b aria-current="page">{nav.find((n) => n[0] === page)[1]}</b>
          </div>
          <div className="header-actions">
            <button
              style={teacher ? { display: 'none' } : undefined}
              className="search-shortcut"
              aria-label="Search materials"
              onClick={() => open('find')}
            >
              <Search size={17} />
              <span>Search</span>
              <kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}</kbd>
            </button>

            <IconBtn
              label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              icon={theme === 'light' ? Sun : Moon}
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            />
            <button
              className="icon-btn bell"
              aria-label="Notifications"
              onClick={() => {
                open('notifications')
                api('/community')
                  .then(setCommunity)
                  .catch((e) => setToast(e.message))
              }}
            >
              <Bell size={18} />
              {(activity.unread > 0 ||
                state?.exam.some((e) => daysUntil(e.date) >= 0 && daysUntil(e.date) <= 7) ||
                community?.friends.some((f) => !f.accepted && f.direction === 'received')) && <i />}
            </button>
          </div>
        </header>
        <main id="main-content" tabIndex={-1}>
          {community?.banner?.page === page && !dialog && (
            <aside className="form-note">
              <small>Sponsored</small> ·{' '}
              <a href={community.banner.url} target="_blank" rel="sponsored noreferrer">
                {community.banner.title}
              </a>
            </aside>
          )}
          {!state ? (
            fatal ? (
              <div className="panel loading">
                <h2>Workspace unavailable</h2>
                <p>{fatal}</p>
                <Button onClick={load}>Retry</Button>
              </div>
            ) : (
              <div className="panel loading" role="status">
                Opening your study workspace…
              </div>
            )
          ) : page === 'overview' ? (
            <>
              {community.settings?.welcome && (
                <p className="form-note">{community.settings.welcome}</p>
              )}
              <Dashboard {...common} />
            </>
          ) : page === 'materials' ? (
            <Library {...common} />
          ) : page === 'performance' ? (
            <Performance {...common} />
          ) : page === 'studio' ? (
            <Studio {...common} />
          ) : page === 'planner' ? (
            <>
              <Planner {...common} />
              <Timetable {...common} />
            </>
          ) : page === 'tutor' ? (
            <Tutor {...common} />
          ) : page === 'syllabuses' ? (
            <Catalog {...common} />
          ) : page === 'circle' ? (
            <Community {...common} />
          ) : page === 'leaderboard' ? (
            <Leaderboard {...common} />
          ) : page === 'classes' ? (
            <Classes {...common} />
          ) : page === 'profile' ? (
            profileForm
          ) : (
            <Students {...common} />
          )}
        </main>
      </div>
      {dialog &&
        state &&
        (dialog.type === 'upload' ? (
          <UploadDialog {...common} item={dialog.item} />
        ) : dialog.type === 'material' ? (
          <MaterialDialog item={dialog.item} {...common} />
        ) : dialog.type === 'quiz' ? (
          <QuizDialog key={dialog.item?.materialId || 'new'} item={dialog.item} {...common} />
        ) : ['exam', 'student'].includes(dialog.type) ? (
          <ItemDialog key={dialog.type} kind={dialog.type} item={dialog.item} {...common} />
        ) : dialog.type === 'settings' ? (
          <Settings {...common} theme={theme} setTheme={setTheme} />
        ) : dialog.type === 'find' ? (
          <Finder {...common} />
        ) : dialog.type === 'result' ? (
          <ResultDialog result={dialog.item} close={close} />
        ) : (
          <Notifications
            {...common}
            activity={activity}
            feedError={feedError}
            fetchActivity={fetchActivity}
          />
        ))}
      {toast && (
        <div className="toast" role="status">
          <Check size={16} />
          {toast}
          <button aria-label="Dismiss message" onClick={() => setToast('')}>
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')).render(<App />)
