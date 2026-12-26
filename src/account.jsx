import { annualCourses, annualProgramme } from '../shared/annual-programme.js'
import { catalogOutline } from './catalog-outlines'
import {lookupInstitutions, useInstitutionLookup, resolveInstitution} from './institution-lookup'
import { campusCurriculum } from '../shared/campus-curriculum.js'
import {useEditions} from './curriculum-editions'
import { isBPharm, termCount } from './curriculum'
import React, { useEffect, useState } from 'react'
import { BookOpen, LogIn, GraduationCap } from 'lucide-react'
import { api } from './data'
import { Brand, Button, ErrorMsg, Select } from './ui'
import catalog from '../shared/catalog.json'
import {
  coursesByLevel,
  educationLevel,
  educationLevels,
  usesSemester,
  semesterOf,
  discoveryRecord,
  profileSubjects,
} from './education'

export function Login({ session, load }) {
  const [register, setRegister] = useState(false),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [role, setRole] = useState(() => {
      const requested = new URLSearchParams(location.search).get('role')
      return ['student', 'teacher'].includes(requested)
        ? requested
        : sessionStorage.getItem('studywell-role') || ''
    })
  const chooseRole = (next) => {
    sessionStorage.setItem('studywell-role', next)
    setRole(next)
  }
  async function submit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    const values = Object.fromEntries(new FormData(e.currentTarget))
    try {
      await api('/auth/' + (register ? 'register' : 'login'), 'POST', values)
      await load()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="signin-page">
      <div className="signin-spread">
        <aside className="signin-cover" aria-hidden="true">
          <div className="signin-cover-frame">
            <Brand />
            <img src="/study-desk.webp" alt="" width="1000" height="667" />
          </div>
        </aside>
        <section className="signin-form" aria-labelledby="signin-title">
          <div className="signin-mobile-brand"><Brand /></div>
          <h1 id="signin-title">{register ? 'Create an account' : 'Sign in to Studywell'}</h1>
          <p className="signin-intro">Choose the workspace you use for learning or teaching.</p>
          <div className="role-choice signin-roles" role="group" aria-label="Choose account type">
            {[
              ['student', 'Student', 'Study materials, practice and exam plans', GraduationCap],
              ['teacher', 'Teacher', 'Classes, attendance and the gradebook', BookOpen],
            ].map(([key, label, hint, Icon]) => (
              <button
                key={key}
                type="button"
                className={role === key ? 'selected' : ''}
                aria-pressed={role === key}
                onClick={() => chooseRole(key)}
              >
                <span className="signin-role-icon" aria-hidden="true"><Icon size={21} /></span>
                <span className="signin-role-label"><b>{label}</b><small>{hint}</small></span>
                <span className="signin-role-indicator" aria-hidden="true" />
              </button>
            ))}
          </div>
          {session.hosted ? (
            <>
              {role ? (
                <a
                  className="btn primary"
                  target="_top"
                  href={'/signin-with-chatgpt?return_to=' + encodeURIComponent('/?role=' + role)}
                >
                  <LogIn size={17} />
                  Continue as {role === 'teacher' ? 'Teacher' : 'Student'}
                </a>
              ) : (
                <button className="btn primary" disabled>
                  <LogIn size={17} /> Choose Student or Teacher first
                </button>
              )}
              <small className="signin-provider">Studywell uses ChatGPT sign-in. You can choose Google on the next screen.</small>
            </>
          ) : (
            <form className="learn-form" onSubmit={submit}>
              {register && (
                <label>
                  Name
                  <input name="name" autoComplete="name" maxLength={60} required />
                </label>
              )}
              <label>
                Email
                <input name="email" type="email" autoComplete="email" required />
              </label>
              <label>
                Password
                <input
                  name="password"
                  type="password"
                  autoComplete={register ? 'new-password' : 'current-password'}
                  required
                  minLength={register ? 12 : 1}
                  placeholder={register ? 'At least 12 characters' : ''}
                />
              </label>
              <Button busy={busy}>{register ? 'Create account' : 'Sign in'}</Button>
              {session.google && (
                <a className="btn secondary" href="/api/google/login">
                  Continue with Google
                </a>
              )}
              <button
                type="button"
                className="text-link"
                onClick={() => {
                  setRegister(!register)
                  setError('')
                }}
              >
                {register ? 'Already registered? Sign in' : 'New to Studywell? Create an account'}
              </button>
            </form>
          )}
          <ErrorMsg error={error} />
          <footer className="signin-footer">
            <a className="text-link" href="/terms.html">Terms and conditions</a>
          </footer>
        </section>
      </div>
    </main>
  )
}

export const matchCourse = (institution, course, level) => {
  const matches = catalog.filter(
    (c) =>
      c.institution.toLowerCase() === institution.trim().toLowerCase() &&
      c.course.toLowerCase() === course.trim().toLowerCase(),
  )
  if (matches.length === 1) return matches[0]
  return matches.find((c) => c.level === level || educationLevel(c.level) === level)
}
export async function importSyllabus(record, progress) {
  if (record.scheme) {
    // Warm the shared official-document cache; the indexed semester sheet also works offline.
    await fetch('/api/syllabus/' + catalog.indexOf(record), { credentials: 'same-origin' })
      .then((r) => r.body?.cancel())
      .catch(() => {})
    const path = '/ocr/documents.mjs'
    const pdf = await (
      await import(path)
    ).notesPdf(
      [
        record.institution,
        record.branch,
        record.level,
        'Semester subject list',
        ...record.topics,
        ...catalogOutline(record).flatMap(subject => [
          subject.code + ' ' + subject.name,
          ...subject.units.flatMap(unit => [unit.label + ' (PDF p. ' + unit.page + ')', ...unit.topics]),
        ]),
        record.url,
      ].join('\n'),
    )
    const { uploadMaterial } = await import('./uploads')
    return uploadMaterial(
      new File([pdf], 'semester-subjects.pdf', { type: 'application/pdf' }),
      {
        title: (record.branch + ' ' + record.course).slice(0, 120),
        subject: record.branch.slice(0, 50),
        purpose: 'Syllabus',
      },
      progress,
    )
  }
  const isCurated = catalog.indexOf(record) >= 0
  const endpoint = isCurated
    ? '/api/syllabus/' + catalog.indexOf(record)
    : '/api/discover/' +
      record.id +
      '?course=' +
      encodeURIComponent(record.course) +
      '&period=' +
      encodeURIComponent(record.period || '')
  const source = await fetch(endpoint, { credentials: 'same-origin' })
  if (!source.ok) {
    const info = await source.json().catch(() => ({}))
    if (source.status === 401) throw new Error('Sign in again to save this syllabus.')
    throw new Error(info.detail || 'The syllabus request failed. Please try again.')
  }
  let provenance = source.headers.get('X-Studywell-Source') || record.url
  let file
  if (source.headers.get('content-type')?.includes('application/pdf')) {
    file = await source.blob()
    const start = Number(record.url.split('#page=')[1])
    if (start) {
      const next = catalog
        .filter((c) => c.url.split('#')[0] === record.url.split('#')[0])
        .map((c) => Number(c.url.split('#page=')[1]))
        .filter((n) => n > start)
        .sort((a, b) => a - b)[0]
      const path = '/ocr/documents.mjs'
      file = await (await import(path)).extractSection(file, start, next)
    }
  } else {
    const result = await source.json()
    const text = result.text
    provenance = result.source || provenance
    const modulePath = '/ocr/documents.mjs'
    const { notesPdf } = await import(modulePath)
    file = await notesPdf([record.course, record.institution, provenance, '', text].join('\n'))
  }
  const { uploadMaterial } = await import('./uploads')
  return uploadMaterial(
    new File([file], 'syllabus.pdf', { type: 'application/pdf' }),
    {
      title: (record.title || record.course + ' syllabus').slice(0, 120),
      subject: record.course.slice(0, 50),
      purpose: 'Syllabus',
    },
    progress,
  )
}

export function Profile({ profile, refresh, finish, hasSyllabus = () => false }) {
  const requestedRole = new URLSearchParams(location.search).get('role')
  const [v, setV] = useState(
    profile
      ? { ...profile, level: educationLevel(profile.level) }
      : {
          handle: '',
          course: '',
          institution: '',
          level: 'Standard 11',
          graduation: new Date().getFullYear() + 1,
          ranked: false,
          hours_visible: false,
          role:
            requestedRole === 'teacher' || sessionStorage.getItem('studywell-role') === 'teacher'
              ? 'teacher'
              : 'student',
        },
  )
  const [busy, setBusy] = useState(''),
    [error, setError] = useState('')
  const set = (k, value) => setV({ ...v, [k]: value })
  const [semester, setSemester] = useState(semesterOf(profile?.level || '') || '')
  const editions=useEditions(v.university||v.institution,v.course)
  const annual = annualProgramme(v)
  const structure = editions[0] || (annual && {id: annual.code, period_type: 'Year', periods: annual.periods})
  const maximum=structure?.period_type==='Semester'?structure.periods:structure?null:termCount(v)
  const [periodType,setPeriodType]=useState(/· Year /.test(profile?.level||'')?'Year':'Semester')
  const [year,setYear]=useState(profile?.level?.match(/· Year (\d+)/)?.[1]||'1')
  useEffect(()=>{if(maximum && Number(semester)>maximum)setSemester('')},[maximum,semester])
  const activePeriod = structure?.period_type || periodType
  useEffect(() => {
    if (structure?.period_type === 'Year' && Number(year) > structure.periods) setYear('')
  }, [structure?.period_type, structure?.periods, year])
  const student = v.role !== 'teacher'
  const school = ['Standard 11', 'Standard 12', 'Secondary school'].includes(v.level)
  const [searching, setSearching] = useState(false)
  const [searchingUniversity, setSearchingUniversity] = useState(false)
  const [pickedCollege, setPickedCollege] = useState(null)
  const [pickedUniversity, setPickedUniversity] = useState(null)
  const suggestions = useInstitutionLookup(v.institution, searching)
  const universities = useInstitutionLookup(school ? '' : v.university || '', searchingUniversity)
  const college = pickedCollege?.name === v.institution ? pickedCollege : resolveInstitution(v.institution, suggestions)
  const awarding = pickedUniversity?.name === v.university ? pickedUniversity : resolveInstitution(v.university || '', universities)
  const official = !school && v.university?.trim() ? awarding : college
  const scoped = {
    ...v,
    institution: college?.name || v.institution.trim(),
    university: school ? '' : awarding?.name || v.university?.trim() || '',
    level:
      student && usesSemester(v.level) ? v.level + (activePeriod==='Year'&&!maximum?' · Year '+year:semester?' · Semester '+semester:'') : v.level,
  }
  const issuer = scoped.university || scoped.institution
  const matchedSubjects = profileSubjects(catalog, scoped)
  const match = student ? matchedSubjects[0] : matchCourse(v.institution, v.course, v.level)
  async function save(e) {
    e.preventDefault()
    setBusy('Saving profile…')
    setError('')
    try {
      // Handle Enter before the debounced suggestions have arrived.
      const resolve = async (value, known) => known || (value && resolveInstitution(value, await lookupInstitutions(value, {localOnly:true}).catch(() => [])))
      const [savedCollege, savedUniversity] = await Promise.all([
        resolve(v.institution, college), resolve(scoped.university, awarding),
      ])
      const savedProfile = { ...scoped, institution: savedCollege?.name || scoped.institution, university: savedUniversity?.name || scoped.university }
      const issuer = savedProfile.university || savedProfile.institution
      const matchedSubjects = profileSubjects(catalog, savedProfile)
      const match = student ? matchedSubjects[0] : matchCourse(savedProfile.institution, v.course, v.level)
      await api('/community/profile', 'POST', {
        ...savedProfile,
        graduation: Number(v.graduation),
        ranked: !!v.ranked,
        hours_visible: !!v.hours_visible,
      })
      let message =
        matchedSubjects.length > 1 && student
          ? 'Profile saved. Your matching subjects are ready in Course syllabuses.'
          : student&&isBPharm(v.course)?'Profile saved. Choose your admission scheme in Course syllabuses.':'Profile saved.'
      const institute = savedProfile.university ? savedUniversity : savedCollege
      const record =
        student && matchedSubjects.some((c) => c.scheme)
          ? matchedSubjects.find((c) => c.scheme)
          : match
            ? !student || matchedSubjects.length === 1
              ? match
              : null
            : discoveryRecord(institute, student ? savedProfile : { ...savedProfile, level: '' })
      if (
        record && !annualProgramme(savedProfile) && !campusCurriculum(savedProfile)?.subjects[semester] && !editions.length && !(isBPharm(v.course)&&/somaiya/i.test(issuer)&&!match) &&
        (student || !hasSyllabus(record)) &&
        (!profile ||
          profile.course !== v.course ||
          profile.university !== savedProfile.university ||
          profile.level !== scoped.level ||
          profile.institution !== savedProfile.institution)
      ) {
        setBusy('Retrieving official syllabus…')
        try {
          await importSyllabus(record, setBusy)
          message = 'Profile and official course material saved.'
        } catch (e) {
          message = 'Profile saved. ' + e.message
        }
      }
      await refresh()
      finish(message, student ? 'syllabuses' : 'overview')
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }
  const levelCatalog = catalog.filter((c) => educationLevel(c.level) === v.level)
  const available = levelCatalog.filter(
    (c) => !v.institution || c.institution.toLowerCase() === issuer.toLowerCase(),
  )
  const institutionOptions = [
    ...new Set([...levelCatalog.map((c) => c.institution), ...suggestions.map((x) => x.name)]),
  ]
  const courseOptions = [
    ...new Set([
      ...annualCourses(v).map(row => row.name),
      ...(coursesByLevel[v.level] || []),
      ...available.map(
        (c) =>
          c.branch ||
          (c.course.startsWith('EXTC ·')
            ? 'Electronics and Telecommunication Engineering'
            : c.course),
      ),
    ]),
  ]
  return (
    <section className="panel learn-card">
      <div className="title-icon">
        <GraduationCap size={22} />
        <h2>{profile ? 'Account profile' : 'Set up your workspace'}</h2>
      </div>
      <p className="muted">
        Your academic details determine which subjects appear in Course syllabuses.
      </p>
      <form className="learn-form" onSubmit={save}>
        <label>
          I am using Studywell as
          <Select
            disabled={!!profile}
            value={v.role || 'student'}
            onChange={(e) => set('role', e.target.value)}
          >
            <option value="student">Student</option>
            <option value="teacher">Teacher</option>
          </Select>
        </label>
        <div className="field-row">
          <label>
            First name
            <input
              autoComplete="given-name"
              maxLength={80}
              value={v.first_name || ''}
              onChange={(e) => set('first_name', e.target.value)}
            />
          </label>
          <label>
            Surname
            <input
              autoComplete="family-name"
              maxLength={80}
              value={v.surname || ''}
              onChange={(e) => set('surname', e.target.value)}
            />
          </label>
        </div>
        <div className="field-row">
          <label>Gender (optional, private)
            <Select value={v.gender || ''} onChange={e => set('gender', e.target.value)}>
              <option value="">Prefer not to say</option><option value="female">Female</option>
              <option value="male">Male</option><option value="other">Another gender</option>
            </Select>
          </label>
          <label>Workspace colours
            <Select value={v.accent || 'auto'} onChange={e => set('accent', e.target.value)}>
              <option value="auto">Profile default</option><option value="rose">Rose and plum</option>
              <option value="classic">Classic blue</option>
            </Select>
          </label>
        </div>
        {!student && (
          <label>
            Verified syllabus for this education level (optional)
            <Select
              value={match ? String(catalog.indexOf(match)) : ''}
              onChange={(e) => {
                const c = catalog[e.target.value]
                if (c)
                  setV({
                    ...v,
                    institution: c.institution,
                    course: c.course,
                    level: educationLevel(c.level),
                  })
              }}
            >
              <option value="">Enter my own course or choose below</option>
              {levelCatalog.map((c) => {
                const i = catalog.indexOf(c)
                return (
                  <option key={i} value={i}>
                    {c.institution} · {c.course} · {c.level}
                  </option>
                )
              })}
            </Select>
          </label>
        )}
        <label>
          Study username
          <input
            value={v.handle}
            onChange={(e) => set('handle', e.target.value)}
            pattern="[A-Za-z][A-Za-z0-9_]{2,23}"
            maxLength={24}
            required
            placeholder="A nickname to share with friends"
          />
        </label>
        <div className="field-row">
          <label>
            Education level
            <Select
              value={v.level}
              onChange={(e) => {
                setSemester('')
                setV({ ...v, level: e.target.value, institution: '', university: '', course: '' })
              }}
            >
              {educationLevels.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </Select>
          </label>
          <label>
            Passing year
            <input
              type="number"
              min="1950"
              max="2100"
              required
              value={v.graduation}
              onChange={(e) => set('graduation', e.target.value)}
            />
          </label>
        </div>
        <label>
          {school ? 'Examination board' : 'College or university'}
          <input
            autoComplete="off"
            required
            maxLength={150}
            value={v.institution}
            onChange={(e) => {
              setPickedCollege(null)
              setSearching(true)
              set('institution', e.target.value)
            }}
            placeholder={school ? 'Type your board name' : 'Type your college or university name'}
          />
        </label>
        {searching && v.institution.trim().length >= 2 && (
          <div className="suggestion-list" aria-label="Matching institutions">
            {institutionOptions
              .filter(
                (n) =>
                  suggestions.some((x) => x.name === n) ||
                  n.toLowerCase().includes(v.institution.trim().toLowerCase()),
              )
              .slice(0, 12)
              .map((name) => (
                <button
                  type="button"
                  key={name}
                  onClick={() => {
                    set('institution', name)
                    setPickedCollege(suggestions.find((x) => x.name === name) || null)
                    setSearching(false)
                  }}
                >
                  <b>{name}</b>
                    <small>{suggestions.find((x) => x.name === name)?.directorySource === 'ROR' ? 'Global directory · ' : ''}{suggestions.find((x) => x.name === name)?.host}</small>
                </button>
              ))}
          </div>
        )}
        {!school && student && (
          <div>
            <label>University that sets your syllabus (if different)
              <input autoComplete="off" maxLength={150} value={v.university || ''}
                onChange={e => { setPickedUniversity(null); setSearchingUniversity(true); set('university', e.target.value) }}
                placeholder="Type a name or abbreviation"/>
            </label>
            {searchingUniversity && universities.length > 0 && <div className="suggestion-list" aria-label="Matching awarding universities">
              {universities.slice(0,12).map(row => <button type="button" key={row.id} onClick={() => {
                set('university', row.name); setPickedUniversity(row); setSearchingUniversity(false)
              }}><b>{row.name}</b><small>{row.directorySource === 'ROR' ? 'Global directory · ' : ''}{row.host}</small></button>)}
            </div>}
          </div>
        )}
        <div className="field-row">
          <label>
            {school ? 'Stream or subject' : 'Branch or course'}
            <input
              list="courses"
              required
              maxLength={120}
              value={v.course}
              onChange={(e) => set('course', e.target.value)}
              placeholder="Select or type your own"
            />
            <datalist id="courses">
              {courseOptions.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </label>
          {student && usesSemester(v.level) && <>
            {!maximum && !structure && <label>Programme structure<Select value={periodType} onChange={e=>setPeriodType(e.target.value)}><option>Semester</option><option>Year</option></Select></label>}
            {activePeriod==='Year'&&!maximum ? <label>Current academic year
              {structure ? <Select required value={year} onChange={e=>setYear(e.target.value)}>
                <option value="">Select year</option>{Array.from({length:structure.periods},(_,i)=><option key={i} value={i+1}>Year {i+1}</option>)}
              </Select> : <input required type="number" min="1" max="20" value={year} onChange={e=>setYear(e.target.value)}/>}
            </label> : <label>Current semester
              {maximum ? <Select required value={semester} onChange={e=>setSemester(e.target.value)}>
                <option value="">Select semester</option>{Array.from({length:maximum},(_,i)=><option key={i} value={i+1}>Semester {i+1}</option>)}
              </Select> : <input type="number" required min="1" max="12" value={semester} placeholder="From your programme handbook" onChange={e=>setSemester(e.target.value)}/>}
            </label>}
          </>}
        </div>
        {student && !!matchedSubjects.length && (
          <p className="form-note">
            Subjects in your syllabus:{' '}
            {matchedSubjects.map((c) => c.course.replace(/^EXTC · /, '')).join(', ')}.
          </p>
        )}
        {official && (
          <p>
            Studywell will look for this course on the institution’s website.{' '}
            <a
              className="text-link"
              href={'https://' + official.host + '/'}
              target="_blank"
              rel="noreferrer"
            >
              Official website
            </a>
          </p>
        )}
        {student && !match && !official && v.institution.trim().length >= 2 && (
          <p className="muted">You can save this institution manually and upload its syllabus.</p>
        )}
        {match && (
          <div className="form-note">
            Official course sources are available in Course syllabuses.
          </div>
        )}
        <label className="checkline">
          <input
            type="checkbox"
            checked={!!v.hours_visible}
            onChange={(e) => set('hours_visible', e.target.checked)}
          />
          Share completed study hours with accepted friends
        </label>
        <label className="checkline">
          <input
            type="checkbox"
            checked={!!v.ranked}
            onChange={(e) => set('ranked', e.target.checked)}
          />
          Show my username and study hours on the worldwide leaderboard
        </label>
        <ErrorMsg error={error} />
        <Button busy={!!busy}>{busy || 'Save profile'}</Button>
      </form>
    </section>
  )
}
