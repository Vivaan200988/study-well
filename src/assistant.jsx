import {deviceAvailable,deviceReply} from './device-tutor'
import {Handwriting} from './handwriting'
import { Dictate } from './dictate'
import { FormattedAnswer } from './answer-format'
import React, { useEffect, useState, useRef } from 'react'
import { BookOpen, MessageCircle, Plus, Send, Sparkles, FileText, Settings2 } from 'lucide-react'
import { api } from './data'
import { Button, Select, ErrorMsg } from './ui'
import modes from '../shared/ai-modes.json'
import { localTutor } from './local-tutor'

export function Assistant({ state, open, catalog=[] }) {
  const [status, setStatus] = useState(null),
    [engine, setEngine] = useState('sources'),
    [mode, setMode] = useState('Auto')
  const [localReady,setLocalReady]=useState(false)
  const chatMode=engine==='model'||engine==='device'||engine==='local'
  useEffect(()=>{let live=true;deviceAvailable(window.LanguageModel).then(ready=>live&&setLocalReady(ready));return()=>{live=false}},[])
  const [sources, setSources] = useState(() => state.material.slice(0, 1).map((m) => m.id)),
    [question, setQuestion] = useState('')
  const [turns, setTurns] = useState([]),
    [chat, setChat] = useState(null),
    [version, setVersion] = useState(0),
    [library, setLibrary] = useState([])
  const [topic,setTopic]=useState(''),[literatureConsent,consentLiterature]=useState(false)
  const [share, setShare] = useState(false),
    [personal, setPersonal] = useState(false),
    [language, setLanguage] = useState('English'),
    [preferences, setPrefs] = useState('')
  const [busy, setBusy] = useState(false),
    [issue, setIssue] = useState(''),
    [notice, setNotice] = useState(''),
    [name, setName] = useState('')
  const [partial, setPartial] = useState('')
  const abort = useRef(null),
    alive = useRef(true)
  const clear = () => {
    setChat(null)
    setVersion(0)
    setTurns([])
    setName('')
    setQuestion('')
    setIssue('')
    setNotice('')
  }
  async function reload() {
    const [s, h] = await Promise.all([api('/ai/status'), api('/ai/chats')])
    if (!alive.current) return
    setStatus(s)
    setLibrary(h)
    if (s.memory) {
      setLanguage(s.memory.language)
      setPrefs(s.memory.preferences)
    }
  }
  useEffect(() => {
    alive.current = true
    reload().catch((e) => setIssue(e.message))
    return () => {
      alive.current = false
      abort.current?.abort()
      window.speechSynthesis?.cancel()
    }
  }, [])
  const perform = async (fn) => {
    setIssue('')
    setNotice('')
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      if (alive.current) setIssue(e.message)
    } finally {
      if (alive.current) setBusy(false)
    }
  }
  async function send(retryQuestion = question,fresh=false) {
    const controller = new AbortController()
    abort.current = controller
    setPartial('')
    try {
      if (engine === 'local') {
        const selected = await Promise.all(
          sources.map(async (id) => {
            const response = await fetch('/api/materials/' + encodeURIComponent(id))
            return response.ok ? response.json() : null
          }),
        )
        const answer = localTutor(retryQuestion, selected.filter(Boolean))
        if (!alive.current) return
        setTurns((ts) => [...ts, { question: retryQuestion, answer: answer.answer, sources: answer.sources, engine: 'local', mode: 'Local tutor', provider: 'Browser', model: 'Studywell local tutor' }])
        setQuestion('')
        return
      }
      const payload={
          fresh,stream: engine === 'model',
          question: retryQuestion,
          mode,
          language,
          engine,
          sources:engine==='literature'?[]:sources,
          share,
          providers: status.available,
          topic:mode==='Research'&&literatureConsent?topic:undefined,literatureConsent,
          personalize: engine==='model'&&personal,
          save: !!status?.memory,
          chat,
          version,
          context: chat
            ? []
            : turns
                .slice(-2)
                .map((t) => ({ question: t.question, answer: t.answer.slice(0, 1000) })),
      }
      const submit=body=>fetch('/api/ai/ask',{method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,body:JSON.stringify(body)})
      const r=await submit(payload)
      let result
      if (r.headers.get('content-type')?.includes('application/x-ndjson')) {
        const reader = r.body.getReader(),
          decoder = new TextDecoder()
        let pending = ''
        try {
          while (true) {
            const { done, value } = await reader.read()
            pending += decoder.decode(value, { stream: !done })
            const lines = pending.split('\n')
            pending = lines.pop()
            for (const line of lines) {
              if (!line) continue
              const event = JSON.parse(line)
              if (event.error) throw Error(event.error)
              if (event.delta && alive.current) setPartial((p) => p + event.delta)
              if (event.result) result = event.result
            }
            if (done) break
          }
        } finally {
          await reader.cancel().catch(() => {})
        }
        if (!result) throw Error('The answer was interrupted. Please try again.')
      } else result = await r.json()
      if (!r.ok) throw Error(result.detail || 'The assistant could not answer.')
      if(engine==='device'){
        const text=await deviceReply(window.LanguageModel,result.messages,controller.signal,p=>{if(alive.current)setPartial(p)})
        if(payload.save){
          const saved=await submit({...payload,deviceAnswer:text,consentVersion:result.consentVersion})
          result=await saved.json();if(!saved.ok)throw Error(result.detail||'Unable to save the device answer.')
        }else result={turn:{...result.turn,provider:'On device',model:'Browser model',answer:text}}
      }
      if (!alive.current) return
      setTurns((ts) => [...ts, result.turn])
      setQuestion('')
      if (result.id) {
        setChat(result.id)
        setVersion(result.version)
        if (!chat) setName(retryQuestion.slice(0, 75))
        await reload()
      }
    } catch (e) {
      if (e.name === 'AbortError') {
        if (alive.current) setNotice('Stopped waiting for this answer.')
        return
      }
      throw e
    } finally {
      abort.current = null
      if (alive.current) setPartial('')
    }
  }
  async function choose(id) {
    if (!id) {
      clear()
      return
    }
    const c = await api('/ai/chats/' + id)
    setChat(id)
    setTurns(c.turns)
    setName(c.title)
    setVersion(c.version)
    setQuestion('')
  }
  async function memory(enabled) {
    if (!enabled && !window.confirm('Delete all saved AI conversations and learning preferences?'))
      return
    await api('/ai/memory', 'POST', { enabled, language, preferences })
    if (!enabled) {
      clear()
      setPrefs('')
    }
    await reload()
    setNotice(enabled ? 'Learning preferences saved.' : 'AI memory deleted.')
  }
  function download(t) {
    const content = [
      t.question,
      t.answer,
      ...t.sources.map(
        (s, i) =>
          '[' + (i + 1) + '] ' + s.title + (s.url?' · '+s.url:'') + (s.page ? ' · Page ' + s.page : '') + '\n' + s.quote,
      ),
    ].join('\n\n')
    const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' })),
      a = document.createElement('a')
    a.href = url
    a.download = 'Studywell revision notes.txt'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <section className="panel ai-room" aria-label="Study assistant">
      <div className="ai-heading">
        <span className="tile">
          <Sparkles />
        </span>
        <div>
          <h2>Study conversation</h2>
          <p>
            {status?.available.length
              ? 'Ask a tutor or look up a passage in your notes.'
              : 'Find and check passages in your own notes.'}
          </p>
        </div>
        <Button secondary icon={Plus} disabled={busy} onClick={clear}>
          New chat
        </Button>
      </div>
      {status && (
        <fieldset disabled={busy} className="ai-options">
          <label>
            Answer with
            <Select value={engine} onChange={(e) => setEngine(e.target.value)}>
              <option value="local">Local tutor · no AI key</option><option value="sources">Source search</option><option value="literature">Academic literature</option>
              {localReady&&status.enabled&&<option value="device">On-device tutor</option>}
              <option value="model" disabled={!status.available.length}>
                Model chat{status.available.length ? '' : ' · unavailable'}
              </option>
            </Select>
          </label>
          {chatMode && (
            <>
              <label>
                Study mode
                <Select value={mode} onChange={(e) => setMode(e.target.value)}>
                  {Object.keys(modes).map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </Select>
              </label>
              <label>
                Answer language
                <input
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  maxLength={45}
                />
              </label>
            </>
          )}
        </fieldset>
      )}
      <details className="ai-details">
        <summary>
          <BookOpen size={17} /> Study sources · {sources.length} selected
        </summary>
        <fieldset disabled={busy}>
          {[...state.material,...catalog.filter(c=>c.body||c.answer).map(c=>({id:'course:'+c.id,title:c.title+' · course resource'}))].map((m) => (
            <label className="ai-check" key={m.id}>
              <input
                type="checkbox"
                checked={sources.includes(m.id)}
                disabled={!sources.includes(m.id) && sources.length >= (status?.plan?.sources||5)}
                onChange={(e) =>
                  setSources((s) => (e.target.checked ? [...s, m.id] : s.filter((x) => x !== m.id)))
                }
              />
              {m.title}
            </label>
          ))}
          <Button secondary type="button" icon={FileText} onClick={() => open('upload')}>
            Upload study files
          </Button>
        </fieldset>
      </details>
      <details className="ai-details">
        <summary>
          <Settings2 size={17} /> Memory and chat history
        </summary>
        <fieldset className="learn-form" disabled={busy || !status}>
          <p>
            {status?.memory
              ? 'Your conversations and preferences are saved to your account.'
              : 'Chats are temporary. Enable memory to reopen them across devices.'}
          </p>
          <label>
            Preferred language
            <input value={language} maxLength={45} onChange={(e) => setLanguage(e.target.value)} />
          </label>
          <label>
            Learning goals and preferences
            <textarea
              value={preferences}
              maxLength={600}
              onChange={(e) => setPrefs(e.target.value)}
              placeholder="For example, teach me circuits in Hinglish with worked examples."
            />
          </label>
          <div className="chips">
            <Button secondary onClick={() => perform(() => memory(true))}>
              {status?.memory ? 'Save preferences' : 'Enable memory'}
            </Button>
            {status?.memory && (
              <Button secondary onClick={() => perform(() => memory(false))}>
                Disable and erase memory
              </Button>
            )}
          </div>
          {library.length > 0 && (
            <label>
              Saved conversations
              <Select value={chat || ''} onChange={(e) => perform(() => choose(e.target.value))}>
                <option value="">Choose a chat</option>
                {library.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </Select>
            </label>
          )}
          {chat && (
            <>
              <label>
                Conversation name
                <input value={name} maxLength={90} onChange={(e) => setName(e.target.value)} />
              </label>
              <div className="chips">
                <Button
                  secondary
                  onClick={() =>
                    perform(async () => {
                      await api('/ai/chats/' + chat, 'POST', { title: name })
                      await reload()
                      setNotice('Conversation renamed.')
                    })
                  }
                >
                  Rename
                </Button>
                <Button
                  secondary
                  onClick={() =>
                    perform(async () => {
                      if (!window.confirm('Delete this conversation?')) return
                      await api('/ai/chats/' + chat, 'DELETE')
                      clear()
                      await reload()
                    })
                  }
                >
                  Delete chat
                </Button>
              </div>
            </>
          )}
        </fieldset>
      </details>
      <Handwriting providers={status?.visionProviders||[]}/>
      <div className="ai-transcript" aria-live="polite">
        {turns.map((t, i) => (
          <article key={i}>
            <div className="ai-question">{t.question}</div>
            <small>
              {t.engine === 'sources'
                ? 'Source search'
                : t.engine==='local'?'Local tutor · browser only':t.engine==='literature'?'Crossref literature search':t.mode + ' · ' + t.provider + ' · ' + t.model}
            </small>
            {t.cached&&<small> · reused saved answer</small>}
            <div className="ai-answer">
              {['model','device','local'].includes(t.engine) ? <FormattedAnswer>{t.answer}</FormattedAnswer> : t.answer}
            </div>
            {t.sources.map((s, j) => (
              <details key={j} className="ai-citation" open={t.engine !== 'model'}>
                <summary>
                  [{j + 1}] {s.title}
                  {s.page ? ' · Page ' + s.page : ''}
                </summary>
                <blockquote>{s.quote}</blockquote>
                <a
                  href={
                    s.id.startsWith('course:')?'/#syllabuses':s.url?.startsWith('https://doi.org/')?s.url:'/api/materials/' +
                    encodeURIComponent(s.id) +
                    '/file?view=1' +
                    (s.page ? '#page=' + s.page : '')
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  {s.id.startsWith('course:')?'View course resources':s.url ? 'Open publication' : 'View study file'}
                </a>
              </details>
            ))}
            <div className="ai-actions">
              <button disabled={busy} onClick={() => setQuestion(t.question)}>
                Edit question
              </button>
              <button
                onClick={() =>
                  perform(async () => {
                    await navigator.clipboard.writeText(
                      [t.answer, ...t.sources.map((s) => s.quote)].join('\n\n'),
                    )
                    setNotice('Copied.')
                  })
                }
              >
                Copy
              </button>
              <button onClick={() => download(t)}>Download</button>
              <button
                onClick={() => {
                  const frame = document.createElement('iframe')
                  frame.hidden = true
                  document.body.appendChild(frame)
                  const doc = frame.contentDocument
                  doc.title = 'Studywell study guide'
                  const body = doc.createElement('pre')
                  body.style.whiteSpace = 'pre-wrap'
                  body.style.font = '14px/1.6 sans-serif'
                  body.textContent = [
                    t.question,
                    t.answer,
                    ...t.sources.map(
                      (s) => s.title + (s.url?' · '+s.url:'') + (s.page ? ' · Page ' + s.page : '') + '\n' + s.quote,
                    ),
                  ].join('\n\n')
                  doc.body.appendChild(body)
                  frame.contentWindow.print()
                  setTimeout(() => frame.remove(), 60000)
                }}
              >
                Print / PDF
              </button>
              {i === turns.length - 1 && engine === 'model' && share && (
                <button disabled={busy} onClick={() => perform(() => send(t.question,true))}>
                  Regenerate
                </button>
              )}
              <button
                disabled={busy}
                onClick={() =>
                  perform(async () => {
                    const message = window.prompt(
                      'Review the text you want to send to the site owner.',
                      ('Studywell AI response report\n' + t.question + '\n' + t.answer).slice(
                        0,
                        1700,
                      ),
                    )
                    if (!message?.trim()) return
                    await api('/community/contact', 'POST', { message: message.slice(0, 2000) })
                    setNotice('Report sent. Replies appear in Settings under Contact us.')
                  })
                }
              >
                Report
              </button>
              {'speechSynthesis' in window && (
                <button
                  onClick={() => {
                    speechSynthesis.cancel()
                    speechSynthesis.speak(
                      new SpeechSynthesisUtterance(
                        [
                          t.answer,
                          ...(t.engine === 'sources' ? t.sources.map((s) => s.quote) : []),
                        ].join('\n'),
                      ),
                    )
                  }}
                >
                  Read aloud
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
      {partial && (
        <div className="ai-answer" aria-label="Answer in progress">
          {partial}
        </div>
      )}
      {engine === 'model' && (
        <div className="ai-consent">
          <label className="ai-check">
            <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} />
            Share this question, recent chat, saved preferences and selected passages with{' '}
            {status.available.join(', ')}.
          </label>
          <label className="ai-check">
            <input
              type="checkbox"
              checked={personal}
              onChange={(e) => setPersonal(e.target.checked)}
            />
            Include my course, exam targets, timetable, completed tasks and quiz scores.
          </label>
        </div>
      )}
      {chatMode && (
        <label className="learn-label">
          Study tool
          <Select
            disabled={busy}
            value=""
            onChange={(e) => {
              setQuestion(e.target.value)
            }}
          >
            <option value="">Choose a starting point</option>
            {[
              'Create chapter-wise revision notes',
              'Create flashcards with a question and answer on each card',
              'Create a mind map as a nested outline',
              'Make a formula sheet with units and worked examples',
              'Create a practice paper with an answer key',
              'Create a revision checklist',
              'Draft slides for a presentation',
              'Make a comparison table',
              'Draw a flowchart showing the steps',
            ].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </label>
      )}
      {(engine==='literature'||engine==='model'&&mode==='Research')&&<div className="ai-consent">{engine==='model'&&<label className="learn-form">Literature search topic<input value={topic} maxLength={180} onChange={e=>setTopic(e.target.value)}/></label>}<label className="ai-check"><input type="checkbox" checked={literatureConsent} onChange={e=>consentLiterature(e.target.checked)}/>Send my search topic to Crossref to find academic publications.</label></div>}
      <form
        className="ai-compose"
        onSubmit={(e) => {
          e.preventDefault()
          perform(send)
        }}
      >
        <label>
          {chatMode ? 'Your question' : engine==='literature'?'Publication search topic':'Search your notes'}
          <textarea
            value={question}
            disabled={busy}
            maxLength={engine==='literature'?180:1600}
            rows="2"
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={
              engine === 'model'
                ? 'What would you like to work through?'
                : engine==='literature'?'e.g. operational amplifier design':'Enter a topic or phrase from your material…'
            }
          />
        </label>
        <div>
          <Dictate
            language={language}
            disabled={busy}
            onError={setIssue}
            onText={(text) => setQuestion((q) => (q + ' ' + text).trim().slice(0, 1600))}
          />{' '}
          {busy && abort.current ? (
            <Button type="button" secondary onClick={() => abort.current?.abort()}>
              Stop
            </Button>
          ) : (
            <Button
              icon={engine === 'model' ? Send : MessageCircle}
              disabled={
                busy ||
                !question.trim() ||
                !status ||
                (engine === 'sources' ? !sources.length : engine==='literature'?!literatureConsent:engine==='model'&&!share)
              }
            >
              {chatMode ? 'Ask Studywell' : engine==='literature'?'Search publications':'Find passages'}
            </Button>
          )}
        </div>
      </form>
      <ErrorMsg error={issue} />
      {notice && <p role="status">{notice}</p>}
      {busy && <p role="status">Working…</p>}
    </section>
  )
}
