import { AnnualReference } from './annual-reference'
import { annualProgramme } from '../shared/annual-programme.js'
import { campusCurriculum } from '../shared/campus-curriculum.js'
import {useInstitutionLookup, resolveInstitution} from './institution-lookup'
import {OfflinePack} from './offline-pack.jsx'
import { catalogMatches, catalogOutline } from './catalog-outlines'
import {useEditions,EditionView,SyllabusIssue,SubjectOutline} from './curriculum-editions'
import {SyllabusReader} from './syllabus-reader'
import {isBPharm, readOutline} from './curriculum'
import {PharmacyReference} from './pharmacy-reference'
import { Published } from './management'
import { practiceText, downloadSheet } from './practice'
import React, { useEffect, useState } from 'react'
import { Button, ErrorMsg, PageHead, SearchBox } from './ui'
import catalog from '../shared/catalog.json'
import copies from '../shared/syllabus-copies.json'
import { importSyllabus } from './account'
import { profileSubjects, discoveryRecord, usesSemester, semesterOf, yearOfLevel } from './education'
import { api } from './data'
export function Catalog({ open, refresh, community, state }) {
  const [q, setQ] = useState(''),
    [busy, setBusy] = useState(''),
    [notice, setNotice] = useState(''),
    [error, setError] = useState(''),
    [searchGlobal, setSearchGlobal] = useState(false),
    [selectedInstitution, setSelectedInstitution] = useState(null)
  const profile = community.profile
  const issuer = profile.university || profile.institution
  const editions=useEditions(issuer,profile.course)
  const term = semesterOf(profile.level) || yearOfLevel(profile.level)
  const type=profile.level.includes("· Year ")?"Year":"Semester"
  const campus = campusCurriculum(profile)
  const campusSubjects = type === 'Semester' && campus?.subjects[term]
  const periodLabel = type === 'Year' ? 'year' : 'semester'
  const periodTitle = type === 'Year' ? 'Year' : 'Semester'
  const annual = annualProgramme(profile)
  const annualSubjects = type === 'Year' && annual?.subjects[term - 1]
  const pharmacy=isBPharm(profile.course)
  const [subjectsDraft, setSubjectsDraft] = useState(null)
  const [showSubjects, setShowSubjects] = useState(false)
  const matchingCatalog = profileSubjects(catalog, profile)
  const scheme = matchingCatalog.find((c) => c.scheme)
  const personal = community.subjects || []
  const currentEdition = type === 'Semester' && term
    ? editions.find(row => row.period_type === 'Semester' && row.period === term)
    : null
  const indexedSubjects = [...new Set(matchingCatalog.flatMap(row =>
    row.topics?.length ? row.topics : [row.course]
  ))]
  const editionSubjects = currentEdition
    ? readOutline(currentEdition.outline, 0).map(subject => subject.name)
    : []
  const termSubjects = personal.length ? personal
    : campusSubjects?.length ? campusSubjects
      : scheme?.topics?.length ? scheme.topics
        : editionSubjects.length ? editionSubjects : indexedSubjects
  const nextTerm = type === 'Semester' && term ? term + 1 : 0
  const maxSemesters = campus?.periods || editions.find(row => row.period_type === 'Semester')?.periods
  const nextProfile = nextTerm && (!maxSemesters || nextTerm <= maxSemesters)
    ? { ...profile, level: profile.level.replace(/Semester\s+\d+$/i, 'Semester ' + nextTerm) }
    : null
  const nextEdition = nextProfile && editions.find(row => row.period_type === 'Semester' && row.period === nextTerm)
  const nextSubjects = nextTerm && (!maxSemesters || nextTerm <= maxSemesters)
    ? campus?.subjects[nextTerm] ||
      (nextEdition ? readOutline(nextEdition.outline, 0).map(subject => subject.name) : null) ||
      profileSubjects(catalog, nextProfile).map(row => row.course)
    : []
  async function saveSubjects() {
    setBusy('Saving subjects…')
    setError('')
    try {
      await api('/community/subjects', 'POST', {
        subjects: subjectsDraft
          .split('\n')
          .map((n) => n.trim())
          .filter(Boolean),
      })
      await refresh()
      setSubjectsDraft(null)
      setNotice(periodTitle + ' subjects saved.')
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }
  const student = profile.role !== 'teacher'
  const [branch, setBranch] = useState(profile.course)
  const [year, setYear] = useState('')
  const institutionRows = catalog.filter(
    (c) => c.institution.toLowerCase() === profile.institution.toLowerCase(),
  )
  const branchOf = (c) =>
    c.branch ||
    (c.level.startsWith('B.E.') ? 'Electronics and Telecommunication Engineering' : c.course)
  const yearOf = (c) => {
    const sem = c.level.match(/Semester ([IVX]+)/)?.[1]
    return sem
      ? 'Year ' +
          Math.ceil((['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'].indexOf(sem) + 1) / 2)
      : c.level
  }
  const branches = [...new Set(institutionRows.map(branchOf))]
  const effectiveBranch = branches.includes(branch)
    ? branch
    : branch.startsWith('EXTC')
      ? branches.find((b) => b.includes('Telecommunication'))
      : branch
  const subjects = institutionRows.filter((c) => branchOf(c) === effectiveBranch)
  const results = (
    student ? profileSubjects(catalog, profile) : subjects.filter((c) => yearOf(c) === year)
  ).filter(c => catalogMatches(c, q))
  const institutions = useInstitutionLookup(student ? issuer : q, true, student && !searchGlobal)
  const institution = selectedInstitution || resolveInstitution(issuer, institutions)
  const scopedRecord = discoveryRecord(institution, profile)
  const saved =
    scopedRecord &&
    state?.material.find(
      (m) => m.purpose === 'Syllabus' && m.title === scopedRecord.title.slice(0, 120),
    )
  async function save(c) {
    setBusy('Retrieving syllabus…')
    setError('')
    setNotice('')
    try {
      await importSyllabus(c, setBusy)
      await refresh()
      setNotice('Saved ' + c.course + ' to your materials.')
    } catch (e) {
      setError(e.message || 'Could not save this syllabus. Try again or upload a copy.')
    } finally {
      setBusy('')
    }
  }
  const syllabusSearch = (
      <SearchBox
        value={q}
        onChange={setQ}
        placeholder={
          student
            ? 'Search my subjects or topics…'
            : 'Search institution, course, topic or country…'
        }
      />
  )
  return (
    <>
      <PageHead
        title="Course syllabuses"
        description="Find a verified course source, or upload your institution’s own syllabus."
      >
        <Button onClick={() => open('upload', { purpose: 'Syllabus' })}>Upload syllabus</Button>
      </PageHead>
      {student&&pharmacy&&<PharmacyReference term={term} q={q} profile={profile}/>}
      {student && ['somaiya vidyavihar','somaiya vidyavihar university'].includes(issuer.trim().toLowerCase()) && (
        <section className="panel learn-card">
          <h2>Somaiya academic sources</h2>
          <p>Check the programme and campus for your admission year.</p>
          <div className="course-actions">
            <a className="text-link" href="https://www.somaiya.edu/en/programme-finder" target="_blank" rel="noreferrer">Official programme finder</a>
            <a className="text-link" href="https://repository.somaiya.edu/community-list" target="_blank" rel="noreferrer">Past papers by collection</a>
          </div>
        </section>
      )}
      {student && annualSubjects && <AnnualReference
        key={JSON.stringify([issuer, profile.course, term])}
        programme={annual}
        year={term}
        query={q}
        review={subjects => {
          setSubjectsDraft([...new Set([...personal, ...subjects])].join('\n'))
          setShowSubjects(true)
          requestAnimationFrame(() => document.getElementById('semester-subject-editor')?.focus())
        }}
      />}
      {student && campusSubjects && <section className="panel learn-card">
        <h2>{campus.scheme} · Semester {term} subjects</h2>
        <p>{campus.institution} · {campus.campus} · B.Tech {campus.course}</p>
        <p>Use this first-year table if your admission scheme is {campus.scheme}. The source lists subjects and laboratories.</p>
        <ul>{campusSubjects.filter(name => name.toLowerCase().includes(q.trim().toLowerCase())).map(name => <li key={name}>{name}</li>)}</ul>
        {!campusSubjects.some(name => name.toLowerCase().includes(q.trim().toLowerCase())) && <p>No subject matches your search in this table.</p>}
        <a className="text-link" href={campus.source} target="_blank" rel="noreferrer">Official programme curriculum</a>
        <small className="muted"> · Checked {campus.verified}</small>
        <div className="course-actions">
          <Button secondary onClick={() => {
            setSubjectsDraft([...new Set([...personal, ...campusSubjects])].join('\n'))
            setShowSubjects(true)
            requestAnimationFrame(() => document.getElementById('semester-subject-editor')?.focus())
          }}>Review for my semester list</Button>
        </div>
      </section>}
      {student && searchGlobal && institutions.length > 0 && !scopedRecord && (
        <section className="panel learn-card">
          <h2>Institution matches</h2>
          <p>Directory matches can help locate an official source; they do not verify a syllabus.</p>
          {institutions.slice(0,8).map(row => <div className="study-row" key={row.id}>
            <span><b>{row.name}</b><small>{row.directorySource === 'ROR' ? 'Global directory · ' : ''}{[row.country,row.host].filter(Boolean).join(' · ')}</small></span>
            <Button secondary onClick={() => setSelectedInstitution(row)}>Use for syllabus search</Button>
          </div>)}
        </section>
      )}
      {community.hierarchy?.length > 0 && (
        <section className="panel learn-card">
          <h2>{periodTitle} curriculum</h2>
          {community.hierarchy.map((n) => (
            <p key={n.id}>{n.path.split(' / ').slice(5).join(' / ')}</p>
          ))}
        </section>
      )}
      <Published items={community.published} refresh={refresh} />
      <section className="panel learn-card learn-form curriculum-hero">
        <h2>{profile.institution}</h2>
        {student ? (
          <>
            <p>
              {profile.course} · {profile.level}
              {profile.university && ' · ' + profile.university}
            </p>
            <details open={showSubjects} onToggle={e => setShowSubjects(e.currentTarget.open)}>
              <summary>{type === 'Semester' && term ? 'My semester subjects' : 'My ' + periodLabel + ' subjects'}</summary>
              {type === 'Semester' && term ? <div className="semester-subject-columns">
                <section aria-labelledby="current-semester-subjects">
                  <h3 id="current-semester-subjects">Current semester · {term}</h3>
                  {subjectsDraft !== null ? <div className="learn-form">
                    <label>One subject per line<textarea id="semester-subject-editor" rows="8" value={subjectsDraft} onChange={e => setSubjectsDraft(e.target.value)} /></label>
                    <Button disabled={!!busy} onClick={saveSubjects}>Save current-semester subjects</Button>
                    <button className="text-link" onClick={() => setSubjectsDraft(null)}>Cancel</button>
                  </div> : termSubjects.length ? <ul>{termSubjects.map(name => <li key={name}>{name}</li>)}</ul> : <p>No current-semester subjects saved yet.</p>}
                  {subjectsDraft === null && <Button secondary onClick={() => setSubjectsDraft(termSubjects.join('\n'))}>Edit current-semester subjects</Button>}
                  {subjectsDraft === null && termSubjects.length > 0 && <Button secondary onClick={() => downloadSheet(practiceText({institution:profile.institution,course:profile.course,level:profile.level,topics:termSubjects,url:scheme?.url || 'Personal semester subject list'}),'Semester '+term+' study pack').catch(e => setError(e.message))}>Download current-semester study pack</Button>}
                </section>
                <section aria-labelledby="next-semester-subjects">
                  <h3 id="next-semester-subjects">Next semester · {nextTerm || '—'}</h3>
                  {nextTerm && nextSubjects.length ? <ul>{nextSubjects.map(name => <li key={name}>{name}</li>)}</ul> : nextTerm ? <p>No next-semester subjects have been verified yet.</p> : <p>This is the final semester in the published structure.</p>}
                  {nextEdition && <a className="text-link" href={nextEdition.source} target="_blank" rel="noreferrer">Next-semester official outline</a>}
                </section>
              </div> : subjectsDraft === null ? (
                <>
                  <ul>
                    {termSubjects.map((name) => (
                      <li key={name}>{name}</li>
                    ))}
                  </ul>
                  <Button secondary onClick={() => setSubjectsDraft(termSubjects.join('\n'))}>
                    Edit subjects for this {periodLabel}
                  </Button>
                  {termSubjects.length > 0 && (
                    <Button
                      secondary
                      onClick={() =>
                        downloadSheet(
                          practiceText({
                            institution: profile.institution,
                            course: profile.course,
                            level: profile.level,
                            topics: termSubjects,
                            url: scheme?.url || 'Personal ' + periodLabel + ' subject list',
                          }),
                          periodTitle + ' study pack',
                        ).catch((e) => setError(e.message))
                      }
                    >
                      Download {periodLabel} study pack
                    </Button>
                  )}
                </>
              ) : (
                <div className="learn-form">
                  <label>
                    One subject per line
                    <textarea
                      id="semester-subject-editor"
                      rows="8"
                      value={subjectsDraft}
                      onChange={(e) => setSubjectsDraft(e.target.value)}
                    />
                  </label>
                  <Button disabled={!!busy} onClick={saveSubjects}>
                    Save {periodLabel} subjects
                  </Button>
                  <button className="text-link" onClick={() => setSubjectsDraft(null)}>
                    Cancel
                  </button>
                </div>
              )}
            </details>
            {usesSemester(profile.level) && !term ? (
              <p>Select your current academic period in Settings to see matching subjects.</p>
            ) : (
              !annualSubjects && !campusSubjects && !pharmacy && !editions.length && !profileSubjects(catalog, profile).length && (
                <p>Your institution’s curriculum has yet to be indexed for this period. Retrieve a source or choose a saved syllabus below.</p>
              )
            )}
            {student && !scopedRecord && !profileSubjects(catalog, profile).length && (
              <div className="course-actions">
                <Button secondary onClick={() => setSearchGlobal(true)}>Search global institution directory</Button>
                {searchGlobal && <small className="muted">No verified curriculum is shown unless an official source is found. You can also upload your syllabus.</small>}
              </div>
            )}
            {scopedRecord && !profileSubjects(catalog, profile).length && (
              <div className="course-actions">
                <a className="text-link" href={scopedRecord.url} target="_blank" rel="noreferrer">
                  Official website
                </a>
                {saved ? (
                  <Button onClick={() => open('material', saved)}>Open my syllabus</Button>
                ) : (
                  <Button disabled={!!busy} onClick={() => save(scopedRecord)}>Fetch my syllabus</Button>
                )}
              </div>
            )}
          </>
        ) : (
          <>
            <label>
              Branch or course
              <select
                value={effectiveBranch}
                onChange={(e) => {
                  setBranch(e.target.value)
                  setYear('')
                }}
              >
                {[...new Set([profile.course, ...branches, effectiveBranch])]
                  .filter(Boolean)
                  .map((b) => (
                    <option key={b}>{b}</option>
                  ))}
              </select>
            </label>
            <label>
              Year or level
              <select value={year} onChange={(e) => setYear(e.target.value)}>
                <option value="">Select year or level</option>
                {[...new Set(subjects.map(yearOf))].map((y) => (
                  <option key={y}>{y}</option>
                ))}
              </select>
            </label>
            {!subjects.length && (
              <p>
                No indexed subjects for this branch yet. Search your institution below to retrieve
                its course syllabus.
              </p>
            )}
          </>
        )}
      </section>
      {student && issuer === 'University of Mumbai' && (
        <p>
          <a
            className="text-link"
            target="_blank"
            rel="noreferrer"
            href="https://mu.ac.in/old/publication-section-2.html"
          >
            University past question paper archive
          </a>
        </p>
      )}
      {syllabusSearch}
      <p role="status" className="directory-status">
        {busy || notice || (results.length ? results.length + ' matching catalog records' : '')}
      </p>
      <ErrorMsg error={error} />
      {student&&<EditionView rows={editions} term={term} type={type} q={q}/>}
      {student&&<SyllabusReader materials={state?.material||[]} term={term} type={type} q={q} open={open}/>}
      <div className="catalog-grid">
        {results.map((c) => (
          <section key={c.url + c.level + c.course} className="panel learn-card">
            <small>
              {c.region} · {c.institution}
              {(c.branch || (c.course.startsWith('EXTC ·') ? 'Electronics and Telecommunication Engineering' : '')) &&
                ' · ' + (c.branch || 'Electronics and Telecommunication Engineering')}
            </small>
            <h2>{c.course}</h2>
            <p>{c.level}</p>
            <div className="chips">
              {(c.scheme ? c.topics : c.topics.slice(0, 4)).map((t) => (
                <span key={t}>{t}</span>
              ))}
            </div>
            {catalogOutline(c).map(subject => <SubjectOutline key={subject.code} subjects={[subject]}
              source={c.url.split('#')[0]} title={[c.branch, c.level, subject.code].join(' · ')}
              downloadLabel={'Download ' + subject.name + ' guide'} />)}
            <div className="course-actions">
              <a className="text-link" href={c.url} target="_blank" rel="noreferrer">
                Official source
              </a>
              {c.scheme && (
                <a
                  className="text-link"
                  href={'/api/syllabus/' + catalog.indexOf(c) + '#page=' + c.url.split('#page=')[1]}
                  target="_blank"
                  rel="noreferrer"
                >
                  Full branch syllabus
                </a>
              )}
              {copies[c.url.split('#')[0]] && (
                <a
                  className="text-link"
                  href={copies[c.url.split('#')[0]]}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open full syllabus PDF
                </a>
              )}
              <Button
                secondary
                onClick={() =>
                  downloadSheet(practiceText(c), c.course + ' revision').catch((e) =>
                    setError(e.message),
                  )
                }
              >
                Download practice PDF
              </Button>
              <Button secondary disabled={!!busy} onClick={() => save(c)}>
                Add to library
              </Button>
            </div>
          </section>
        ))}
      </div>
      {!student && !!institutions.length && (
        <section className="panel learn-card space-top">
          <h2>Universities, colleges and boards</h2>
          <p>
            Search results from the worldwide institution directory. Use the official site to
            confirm your current course syllabus.
          </p>
          {institutions.slice(0, 12).map((x) => (
            <div className="study-row" key={x.id}>
              <span>
                <b>{x.name}</b>
                <small>{x.country || 'Institution'}</small>
              </span>
              <a
                className="btn secondary"
                href={'https://' + x.host + '/'}
                target="_blank"
                rel="noreferrer"
              >
                Official website
              </a>
              <Button
                disabled={!!busy}
                onClick={() =>
                  save({
                    ...x,
                    course: branch,
                    institution: x.name,
                    url: 'https://' + x.host + '/',
                  })
                }
              >
                Fetch {branch} syllabus
              </Button>
            </div>
          ))}
        </section>
      )}
      {student&&<><SyllabusIssue profile={profile} url={scopedRecord?.url} refresh={refresh}/><OfflinePack materials={state?.material||[]}/></>}
      <p className="muted space-top">
        Verified sources are shown as available; Studywell does not claim every course or board is
        complete. You can upload your current syllabus, notes, images, and question papers at any
        time.
      </p>
    </>
  )
}
