import {SaveMistake} from './mistakes'
import {MockReview} from './mock-exam'
import {Support} from './support'
import { fileTitle, uploadMaterial } from './uploads'
import React, { useEffect, useRef, useState } from 'react'
import {
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  CloudUpload,
  Download,
  FileText,
  GraduationCap,
  LogIn,
  LogOut,
  Monitor,
  Moon,
  Plus,
  Save,
  Sparkles,
  Sun,
  Trash2,
  Trophy,
  Upload,
  UserRound,
  X,
} from 'lucide-react'
import { api, dateKey, printDate, subjects } from './data'
import catalog from '../shared/catalog.json'
import { campusCurriculum } from '../shared/campus-curriculum.js'
import { annualProgramme } from '../shared/annual-programme.js'
import { profileSubjects, semesterOf, yearOfLevel } from './education'
import { useEditions } from './curriculum-editions'
import { readOutline } from './curriculum'
import {
  Badge,
  Button,
  Empty,
  ErrorMsg,
  IconBtn,
  Modal,
  SearchBox,
  Select,
  SubjectIcon,
} from './ui'

const subjectKey = value => String(value || '').trim().toLocaleLowerCase().replace(/\s+/g, ' ')

export function UploadDialog({ close, done, refresh, item }) {
  const [files, setFiles] = useState([]),
    [name, setName] = useState(''),
    [subject, setSubject] = useState('General'),
    [purpose, setPurpose] = useState(item?.purpose || 'Notes')
  const [stage, setStage] = useState(''),
    [error, setError] = useState(''),
    [drag, setDrag] = useState(false)
  const [scanLanguage,setScanLanguage]=useState('eng')
  const [uploadMB,setUploadMB]=useState(8)
  useEffect(()=>{let active=true;api('/ai/status').then(s=>{if(active)setUploadMB(s.plan.uploadMB)}).catch(()=>{});return()=>{active=false}},[])
  const input = useRef(null)
  function choose(list) {
    const next = Array.from(list)
    if (!next.length) return
    if (next.some((f) => !/\.(pdf|docx|pptx|png|jpe?g)$/i.test(f.name) || f.size > uploadMB * 1024 * 1024)) {
      setError('Choose PDF, DOCX, PPTX, JPEG or PNG files up to '+uploadMB+' MB each.')
      return
    }
    setFiles(next)
    setName(fileTitle(next[0]))
    setError('')
  }
  async function submit(e) {
    e.preventDefault()
    if (!files.length) {
      setError('Choose at least one file.')
      return
    }
    setError('')
    let finished = 0,
      visualOnly = 0
    try {
      for (const f of files) {
        const progress = (msg) =>
          setStage((files.length > 1 ? finished + 1 + '/' + files.length + ' · ' : '') + msg)
        progress('Analyzing…')
        const saved = await uploadMaterial(
          f,
          { title: files.length === 1 ? name : fileTitle(f), subject, purpose,language:scanLanguage },
          progress,
        )
        if (saved.imageOnly) visualOnly++
        finished++
      }
      await done(
        visualOnly
          ? visualOnly + ' saved for visual study. Open Studywell AI to read the source pages.'
          : 'Study materials saved.',
      )
    } catch (e) {
      setError(
        (finished ? finished + ' saved. ' : '') + (files[finished]?.name || '') + ' · ' + e.message,
      )
      setFiles(files.slice(finished))
      if (files[finished]) setName(fileTitle(files[finished]))
      if (finished) await refresh()
    } finally {
      setStage('')
    }
  }
  return (
    <Modal
      title="Upload study materials"
      subtitle="Add notes, question papers or syllabuses. Scans are read on your device. Word and PowerPoint text is saved as a PDF reading copy."
      onClose={() => !stage && close()}
    >
      <form onSubmit={submit}>
        <input
          hidden
          multiple
          type="file"
          accept=".pdf,.docx,.pptx,.png,.jpg,.jpeg"
          ref={input}
          onChange={(e) => choose(e.target.files)}
        />
        <button
          type="button"
          disabled={!!stage}
          className={'dropzone ' + (drag ? 'drag' : '')}
          onClick={() => input.current.click()}
          onDragOver={(e) => {
            e.preventDefault()
            setDrag(true)
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDrag(false)
            if (!stage) choose(e.dataTransfer.files)
          }}
        >
          <span className="big-icon sage">
            <CloudUpload />
          </span>
          <b>
            {files.length === 1
              ? files[0].name
              : files.length
                ? files.length + ' files selected'
                : 'Choose files or drag them here'}
          </b>
          <small>PDF, DOCX, PPTX, JPG or PNG · {uploadMB} MB per file</small>
        </button>
        {files.length === 1 && (
          <label>
            Material name
            <input
              required
              maxLength="120"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
        )}
        <div className="field-row">
          <label>
            Subject
            <input
              required
              maxLength="50"
              list="subject-list"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
            <datalist id="subject-list">
              {subjects.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </datalist>
          </label>
          <label>
            Material type
            <Select value={purpose} onChange={(e) => setPurpose(e.target.value)}>
              {['Notes', 'Syllabus', 'Question paper'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          </label>
        </div>
        <label>Language on scanned pages<Select value={scanLanguage} onChange={e=>setScanLanguage(e.target.value)}>{Object.entries({eng:'English',hin:'Hindi and English',mar:'Marathi and English',tam:'Tamil and English',guj:'Gujarati and English'}).map(([key,label])=><option key={key} value={key}>{label}</option>)}</Select></label>
        <ErrorMsg error={error} />
        <div className="form-actions">
          <Button secondary type="button" disabled={!!stage} onClick={close}>
            Cancel
          </Button>
          <Button busy={!!stage} icon={Upload}>
            {stage || 'Upload and analyze'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
export function MaterialDialog({ item, close, open, done }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(''),
    [remove, setRemove] = useState(false),
    [busy, setBusy] = useState(false)
  useEffect(() => {
    let alive = true
    api('/materials/' + item.id)
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(e.message))
    return () => {
      alive = false
    }
  }, [item.id])
  async function destroy() {
    setBusy(true)
    try {
      await api('/items/material/' + item.id, 'DELETE')
      await done('Material removed.')
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }
  return (
    <Modal
      title={item.title}
      subtitle={
        'Added ' + printDate(item.created, { month: 'long', day: 'numeric', year: 'numeric' })
      }
      onClose={close}
    >
      <div className="inline-meta">
        <Badge subject={item.subject} />
        <span>
          {item.pages} {item.pages === 1 ? 'page' : 'pages'}
        </span>
        <span>{data?.words || item.words} words</span>
      </div>
      {data ? (
        <>
          <div className="detail-section">
            <h3>
              <Sparkles size={16} /> Document summary
            </h3>
            <p>{data.summary}</p>
          </div>
          <div className="detail-section">
            <h3>Key concepts</h3>
            <div className="chips">
              {data.keywords.map((k) => (
                <span key={k}>{k}</span>
              ))}
            </div>
          </div>
        </>
      ) : (
        !error && <p className="muted">Loading analysis…</p>
      )}
      <ErrorMsg error={error} />
      {remove ? (
        <div className="confirm-box">
          <p>Delete this material and its PDF? Your past quiz scores will stay in your history.</p>
          <Button secondary disabled={busy} onClick={() => setRemove(false)}>
            Keep material
          </Button>{' '}
          <Button busy={busy} onClick={destroy} className="danger">
            Delete material
          </Button>
        </div>
      ) : (
        <div className="form-actions spread">
          <IconBtn label="Delete material" icon={Trash2} onClick={() => setRemove(true)} />
          <div>
            <a href={'/api/materials/' + item.id + '/file'} className="btn secondary" download>
              <Download size={16} /> PDF
            </a>{' '}
            <Button icon={Sparkles} onClick={() => open('quiz', { materialId: item.id })}>
              Practice quiz
            </Button>
          </div>
        </div>
      )}
    </Modal>
  )
}
export function ItemDialog({ kind, item, close, done, state, community }) {
  const exam = kind === 'exam'
  const profile = community?.profile
  const semester = semesterOf(profile?.level || '')
  const academicYear = yearOfLevel(profile?.level || '')
  const periodType = academicYear ? 'Year' : 'Semester'
  const period = academicYear || semester
  const editions = useEditions(profile?.university || profile?.institution || '', profile?.course || '')
  const currentEdition = period && editions.find(row => row.period_type === periodType && row.period === period)
  const editionSubjects = currentEdition ? readOutline(currentEdition.outline, 0).map(subject => subject.name) : []
  const syllabusSubjects = [...new Set([
    ...(community?.subjects || []),
    ...(semester ? campusCurriculum(profile || {})?.subjects?.[semester] || [] : []),
    ...(academicYear ? annualProgramme(profile || {})?.subjects?.[academicYear - 1] || [] : []),
    ...(profile ? profileSubjects(catalog, profile).flatMap(row => row.topics?.length ? row.topics : [row.course]) : []),
    ...editionSubjects,
  ].map(subject => String(subject || '').trim()).filter(Boolean))]
  const [v, setV] = useState(
      item ||
        (exam
          ? { title: '', subject: syllabusSubjects.length === 1 ? syllabusSubjects[0] : '', date: dateKey(), time: '09:00' }
          : { name: '', email: '', course: '' }),
    ),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [removing, setRemoving] = useState(false)
  const put = (k, x) => setV({ ...v, [k]: x })
  const examMaterials = exam
    ? (state?.material || []).filter(m => subjectKey(m.subject) === subjectKey(v.subject))
    : []
  useEffect(() => {
    if (!exam || !v.materialId) return
    const valid = (state?.material || []).some(m =>
      String(m.id) === String(v.materialId) && subjectKey(m.subject) === subjectKey(v.subject)
    )
    if (!valid) setV(current => ({ ...current, materialId: '' }))
  }, [exam, state?.material, v.materialId, v.subject])
  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api(
        '/items/' + kind + (item ? '/' + item.id : ''),
        removing ? 'DELETE' : item ? 'PUT' : 'POST',
        removing ? undefined : v,
      )
      await done(
        (exam ? 'Exam' : 'Student') + (removing ? ' removed.' : item ? ' updated.' : ' added.'),
      )
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }
  return (
    <Modal
      title={(removing ? 'Delete ' : item ? 'Edit ' : 'Add ') + (exam ? 'exam' : 'student')}
      onClose={() => !busy && close()}
    >
      <form onSubmit={submit}>
        {removing ? (
          <p>Remove {item.title || item.name} from your workspace?</p>
        ) : exam ? (
          <>
            <label>
              Exam name
              <input
                required
                maxLength="100"
                autoFocus
                value={v.title}
                onChange={(e) => put('title', e.target.value)}
                placeholder="e.g. Cell Biology final"
              />
            </label>
            <label>
              Subject
              <input
                required
                maxLength={50}
                list="exam-subjects"
                value={v.subject}
                onChange={(e) => {
                  const subject = e.target.value
                  setV(current => ({ ...current, subject,
                    materialId: (state?.material || []).some(m =>
                      String(m.id) === String(current.materialId) && subjectKey(m.subject) === subjectKey(subject)
                    ) ? current.materialId : ''
                  }))
                }}
              />
              <datalist id="exam-subjects">
                {syllabusSubjects.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </datalist>
              <small className="muted">{syllabusSubjects.length
                ? 'Suggestions come from your selected semester syllabus. You can also type a subject from another course.'
                : 'No indexed subjects found for this period. Type the subject exactly as it appears in your syllabus.'}</small>
            </label>
            <label>
              Preparation material
              <Select
                value={v.materialId || ''}
                onChange={(e) => put('materialId', e.target.value)}
              >
                <option value="">Match by subject</option>
                {examMaterials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))}
              </Select>
              {!examMaterials.length && <small className="muted">No saved material matches {v.subject || 'this subject'} yet. You can add the exam now and upload notes later.</small>}
            </label>
            <details className="ai-details"><summary>Exam marks and target</summary>
              {Object.entries({totalMarks:'Total marks',passMarks:'Passing marks',targetMarks:'Target marks'}).map(([key,label])=><label key={key}>{label}<input type="number" min={key==='totalMarks'?1:0} max={key==='totalMarks'?10000:v.totalMarks||10000} value={v[key]??''} onChange={e=>put(key,e.target.value===''?null:Number(e.target.value))}/></label>)}
            </details>
            <div className="field-row">
              <label>
                Date
                <input
                  type="date"
                  required
                  value={v.date}
                  onChange={(e) => put('date', e.target.value)}
                />
              </label>
              <label>
                Time
                <input
                  type="time"
                  required
                  value={v.time}
                  onChange={(e) => put('time', e.target.value)}
                />
              </label>
            </div>
          </>
        ) : (
          <>
            <label>
              Full name
              <input
                autoFocus
                required
                maxLength="60"
                placeholder="Student name"
                value={v.name}
                onChange={(e) => put('name', e.target.value)}
              />
            </label>
            <label>
              Email
              <input
                type="email"
                required
                maxLength="254"
                placeholder="student@example.edu"
                value={v.email}
                onChange={(e) => put('email', e.target.value)}
              />
            </label>
            <label>
              Course or class
              <input
                required
                maxLength="80"
                value={v.course}
                placeholder="e.g. Biology 101"
                onChange={(e) => put('course', e.target.value)}
              />
            </label>
          </>
        )}
        <ErrorMsg error={error} />
        <div className="form-actions">
          {item && !removing && (
            <button className="plain-danger" type="button" onClick={() => setRemoving(true)}>
              <Trash2 size={16} /> Delete
            </button>
          )}
          <Button type="button" secondary onClick={removing ? () => setRemoving(false) : close}>
            Cancel
          </Button>
          <Button busy={busy} className={removing ? 'danger' : ''}>
            {removing ? 'Delete' : item ? 'Save changes' : exam ? 'Add exam' : 'Add student'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

export function QuizDialog({ state, community, item, close, refresh, open }) {
  const availableMaterials = item?.fromStudio
    ? state.material.filter(m => !community.hiddenCards?.includes(m.id))
    : state.material
  const [material, setMaterial] = useState(
      item?.materialId ||
        [...availableMaterials].sort((a, b) => b.created.localeCompare(a.created))[0]?.id ||
        '',
    ),
    [count, setCount] = useState(5),
    [difficulty, setDifficulty] = useState('Adaptive')
  const [q, setQ] = useState(null),
    [answers, setAnswers] = useState([]),
    [index, setIndex] = useState(0),
    [result, setResult] = useState(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [exiting, setExiting] = useState(false)
  async function start(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const quiz = await api('/quizzes', 'POST', { materialId: material, count, difficulty })
      setQ(quiz)
      setAnswers(Array(quiz.questions.length).fill(null))
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  async function finish() {
    setBusy(true)
    setError('')
    try {
      const score = await api('/quizzes/' + q.id + '/submit', 'POST', { answers })
      setResult(score)
      await refresh()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  const safeClose = () => {
    if (busy) return
    if (q && !result) setExiting(true)
    else close()
  }
  if (result) return <ResultDialog result={result} close={close} />
  return (
    <Modal
      title={exiting ? 'Leave this quiz?' : q ? q.title : 'Start a practice quiz'}
      subtitle={!exiting && !q ? 'Create questions from one of your study materials.' : undefined}
      onClose={safeClose}
    >
      {exiting ? (
        <>
          <p>Your answers in this unfinished quiz will be discarded.</p>
          <div className="form-actions">
            <Button secondary onClick={close}>
              Leave quiz
            </Button>
            <Button onClick={() => setExiting(false)}>Continue quiz</Button>
          </div>
        </>
      ) : q ? (
        <>
          <div className="quiz-progress">
            <span>
              Question {index + 1} of {q.questions.length}
            </span>
            <progress value={index + 1} max={q.questions.length} />
          </div>
          <p className="question">{q.questions[index].prompt}</p>
          <div className="answers" role="radiogroup" aria-label="Answer choices">
            {q.questions[index].options.map((o, i) => (
              <button
                key={i}
                role="radio"
                aria-checked={answers[index] === i}
                className={answers[index] === i ? 'chosen' : ''}
                onClick={() => setAnswers(answers.map((v, n) => (n === index ? i : v)))}
              >
                <span>{String.fromCharCode(65 + i)}</span>
                {o}
                {answers[index] === i && <Check size={18} />}
              </button>
            ))}
          </div>
          <ErrorMsg error={error} />
          <div className="form-actions">
            <Button secondary disabled={!index || busy} onClick={() => setIndex(index - 1)}>
              Previous
            </Button>
            <Button
              busy={busy}
              disabled={answers[index] === null}
              onClick={index === q.questions.length - 1 ? finish : () => setIndex(index + 1)}
            >
              {index === q.questions.length - 1 ? 'Submit quiz' : 'Next question'}
            </Button>
          </div>
        </>
      ) : !state.material.length ? (
        <>
          <Empty title="Add your first material">
            Upload a PDF to generate practice questions.
          </Empty>
          <Button icon={Upload} onClick={() => open('upload')}>
            Upload PDF
          </Button>
        </>
      ) : (
        <form onSubmit={start}>
          <label>
            Study material
            <Select value={material} onChange={(e) => setMaterial(e.target.value)}>
              {[...state.material]
                .sort((a, b) => b.created.localeCompare(a.created))
                .map((m) => (
                  <option value={m.id} key={m.id}>
                    {m.title}
                  </option>
                ))}
            </Select>
          </label>
          <div className="field-row">
            <label>
              Quiz length
              <Select value={count} onChange={(e) => setCount(Number(e.target.value))}>
                <option value="0">All available questions</option>
                {[3, 5, 10].map((n) => (
                  <option value={n} key={n}>
                    Up to {n} questions
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Difficulty
              <Select value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
                <option>Adaptive</option>
                <option>Foundational</option>
                <option>Advanced</option>
              </Select>
            </label>
          </div>
          <div className="form-note">
            <Sparkles size={16} />
            <span>
              Adaptive practice revisits missed passages and raises difficulty after a score of 80% or higher.
            </span>
          </div>
          <ErrorMsg error={error} />
          <div className="form-actions">
            <Button secondary type="button" onClick={close}>
              Cancel
            </Button>
            <Button busy={busy} icon={Sparkles}>
              {busy ? 'Generating…' : 'Generate quiz'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  )
}
export function ResultDialog({ result: initial, close }) {
  const [result, setResult] = useState(initial),
    [error, setError] = useState('')
  useEffect(() => {
    let active = true
    if (!initial.review)
      api('/results/' + initial.id)
        .then((r) => active && setResult(r))
        .catch((e) => active && setError(e.message))
    return () => {
      active = false
    }
  }, [initial])

  return (
    <Modal title="Quiz results" subtitle={result.title} onClose={close}>
      <ErrorMsg error={error} />
      <div className="score-banner">
        <Trophy size={30} />
        <b>{result.score}%</b>
        <span>
          {result.correctCount} of {result.total} correct
        </span>
      </div>
      {result.mock && result.review && <MockReview result={result}/>}
      {!result.mock && result.review && (
        <div className="review">
          <h3>Answer review</h3>
          {result.review.map((q, i) => (
            <details key={i}>
              <summary>
                <span className={q.correct === q.selected ? 'right' : 'wrong'}>
                  {q.correct === q.selected ? <Check size={15} /> : <X size={15} />}
                </span>
                Question {i + 1}
                <span>{q.correct === q.selected ? 'Correct' : 'Review'}</span>
              </summary>
              <p>{q.prompt}</p>
              <p>
                Your answer <b>{q.options[q.selected]}</b>
              </p>
              <p>
                Correct answer <b>{q.options[q.correct]}</b>
              </p>
              <small>{q.explanation}</small>
              {q.correct!==q.selected && <SaveMistake result={result} index={i}/>}
            </details>
          ))}
        </div>
      )}
      <div className="form-actions">
        <Button onClick={close}>Done</Button>
      </div>
    </Modal>
  )
}
export function Settings({ state, community, refresh, navigate, theme, setTheme, close, done }) {
  const [mode, setMode] = useState('account'),
    [name, setName] = useState(''),
    [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const [confirmSamples, setConfirmSamples] = useState(false)
  const hasSamples = [...state.material, ...state.exam, ...state.result].some((item) => item.sample)
  async function clearSamples() {
    setBusy(true)
    try {
      await api('/sample/clear', 'POST', { confirmed: true })
      await done('Sample content removed.')
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }
  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    try {
      await api('/auth/' + mode, 'POST', { name, email, password })
      await done(mode === 'register' ? 'Account created. Your workspace is saved.' : 'Signed in.')
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }
  async function logout() {
    setBusy(true)
    try {
      await api('/auth/logout', 'POST', {})
      location.hash = ''
      location.reload()
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }
  return (
    <Modal
      title={
        mode === 'account'
          ? 'Workspace settings'
          : mode === 'register'
            ? 'Create your account'
            : 'Sign in'
      }
      subtitle={
        mode === 'register' ? 'Keep this workspace and access it across devices.' : undefined
      }
      onClose={close}
    >
      {mode === 'account' ? (
        <>
          <div className="account">
            <span className="avatar">
              {state.user.name
                .split(' ')
                .map((x) => x[0])
                .slice(0, 2)
                .join('')}
            </span>
            <div>
              <b>{state.user.name}</b>
              <small>{state.user.email || 'Sample workspace'}</small>
            </div>
          </div>
          <h3 className="setting-label">Academic profile</h3>
          <p>
            {community.profile.institution} · {community.profile.level} · {community.profile.course}
          </p>
          <Button
            secondary
            onClick={() => {
              close()
              navigate('profile')
            }}
          >
            Edit institution, branch and account preferences
          </Button>
          <Button secondary onClick={()=>{close();navigate('syllabuses')}}>Semester syllabus and resources</Button>
          <Support community={community} refresh={refresh}/>
          <h3 className="setting-label">Appearance</h3>
          <div className="segmented">
            {[
              ['light', Sun],
              ['dark', Moon],
            ].map(([t, I]) => (
              <button key={t} className={theme === t ? 'active' : ''} onClick={() => setTheme(t)}>
                <I size={16} />
                {t === 'light' ? 'Light' : 'Dark'}
              </button>
            ))}
          </div>
          {hasSamples && (
            <div className="sample-setting">
              <h3 className="setting-label">Sample content</h3>
              <p>The example documents, exam dates, and scores let you explore the workspace.</p>
              {confirmSamples ? (
                <div className="sample-buttons">
                  <Button secondary onClick={() => setConfirmSamples(false)}>
                    Cancel
                  </Button>
                  <Button busy={busy} className="danger" onClick={clearSamples}>
                    Confirm removal
                  </Button>
                </div>
              ) : (
                <Button secondary onClick={() => setConfirmSamples(true)}>
                  Remove sample content
                </Button>
              )}
            </div>
          )}
          {state.user.hosted ? (
            <div className="form-actions">
              <a
                className="btn secondary"
                href={
                  state.user.guest
                    ? '/signin-with-chatgpt?return_to=%2F'
                    : '/signout-with-chatgpt?return_to=%2F'
                }
                target="_top"
              >
                {state.user.guest ? 'Sign in with ChatGPT' : 'Sign out'}
              </a>
            </div>
          ) : state.user.guest ? (
            <div className="form-actions">
              <Button secondary onClick={() => setMode('login')}>
                Sign in
              </Button>
              <Button onClick={() => setMode('register')}>Create account</Button>
            </div>
          ) : (
            <div className="form-actions">
              <Button secondary busy={busy} icon={LogOut} onClick={logout}>
                Sign out
              </Button>
            </div>
          )}
        </>
      ) : (
        <form onSubmit={submit}>
          {mode === 'register' && (
            <label>
              Full name
              <input
                required
                autoComplete="name"
                maxLength="60"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          )}
          <label>
            Email
            <input
              required
              type="email"
              autoComplete="email"
              maxLength="254"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label>
            Password
            <input
              required
              type="password"
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              minLength={mode === 'register' ? 12 : 1}
              maxLength="256"
              placeholder={mode === 'register' ? 'At least 12 characters' : ''}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <div className="form-actions">
            <Button
              secondary
              type="button"
              onClick={() => {
                setMode('account')
                setError('')
              }}
            >
              Back
            </Button>
            <Button busy={busy}>{mode === 'register' ? 'Create account' : 'Sign in'}</Button>
          </div>
        </form>
      )}
      <ErrorMsg error={error} />
    </Modal>
  )
}
export function Finder({ state, open, close }) {
  const [term, setTerm] = useState('')
  const found = state.material
    .filter((m) => (m.title + ' ' + m.subject).toLowerCase().includes(term.toLowerCase()))
    .slice(0, 12)
  return (
    <Modal title="Search your materials" onClose={close}>
      <SearchBox autoFocus value={term} onChange={setTerm} />
      <div className="finder">
        {found.map((m) => (
          <button key={m.id} onClick={() => open('material', m)}>
            <SubjectIcon subject={m.subject} />
            <span>
              <b>{m.title}</b>
              <small>{m.subject}</small>
            </span>
            <ChevronRight size={15} />
          </button>
        ))}
        {!found.length && <Empty title="No matches">Try a different title or subject.</Empty>}
      </div>
    </Modal>
  )
}
