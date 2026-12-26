import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
const base = 'http://127.0.0.1:18437',
  tmp = await mkdtemp(join(tmpdir(), 'ai-browser-'))
const mock = createServer(async (req, res) => {
  let raw = ''
  for await (const c of req) raw += c
  const input = JSON.parse(raw)
  assert.equal(input.model, 'transport-fixture')
  assert.equal(input.stream, true)
  res.writeHead(200, { 'Content-Type': 'text/event-stream' })
  res.end(
    'data: ' +
      JSON.stringify({
        choices: [
          {
            delta: {
              content:
                '**Transport check** $x^2$\n\n```study-diagram\n' +
                JSON.stringify({
                  nodes: [
                    { id: 'a', label: 'Cells' },
                    { id: 'b', label: 'Tissues' },
                  ],
                  edges: [['a', 'b']],
                }) +
                '\n```',
            },
          },
        ],
      }) +
      '\n\ndata: [DONE]\n\n',
  )
}).listen(18439, '127.0.0.1')
const server = spawn(
  process.env.STUDYWELL_TEST_PYTHON || 'python3',
  ['scripts/serve.py', '--port', '18437'],
  {
    stdio: 'ignore',
    env: {
      ...process.env,
      STUDYWELL_DB: tmp + '/study.sqlite',
      AI_MEMORY_KEY: '2c'.repeat(32),
      AI_OLLAMA_URL: 'http://127.0.0.1:18439',
      AI_OLLAMA_MODEL: 'transport-fixture',
    },
  },
)
const chrome = spawn(
  'chromium',
  [
    '--headless',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-background-networking',
    '--disable-dev-shm-usage',
    '--remote-debugging-port=18438',
    '--user-data-dir=' + tmp + '/chrome',
    'about:blank',
  ],
  { stdio: 'ignore' },
)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function wait(fn) {
  for (let i = 0; i < 120; i++) {
    try {
      const v = await fn()
      if (v) return v
    } catch {}
    await sleep(130)
  }
  throw Error('Timed out: ' + fn.toString().slice(0, 180))
}
try {
  await wait(async () => (await fetch(base + '/api/health')).ok)
  const info = await wait(async () =>
    (await (await fetch('http://127.0.0.1:18438/json')).json()).find((x) => x.type === 'page'),
  )
  const ws = new WebSocket(info.webSocketDebuggerUrl),
    queue = new Map()
  let id = 0
  await new Promise((r) => (ws.onopen = r))
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data)
    if (m.id) {
      queue.get(m.id)?.(m)
      queue.delete(m.id)
    }
  }
  const cmd = (method, params = {}) =>
    new Promise((resolve, reject) => {
      queue.set(++id, (m) => (m.error ? reject(Error(m.error.message)) : resolve(m.result)))
      ws.send(JSON.stringify({ id, method, params }))
    })
  const ev = async (expression) => {
    const r = await cmd('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    })
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description)
    return r.result.value
  }
  await cmd('Page.enable')
  await cmd('Page.navigate', { url: base })
  await wait(() => ev("document.querySelector('.brand')?.textContent"))
  const upload = (await readFile('shared/pdfs/sample-0.pdf')).toString('base64')
  const status = await ev(
    `(async()=>{const post=(u,x)=>fetch(u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(x)});return [(await post('/api/auth/register',{name:'Browser QA',email:'browser@example.org',password:'private test password'})).status,(await post('/api/community/profile',{handle:'BrowserQA',level:'Standard 11',course:'Biology',institution:'QA school',graduation:2028})).status,(await fetch('/api/materials?title=Cell+notes&subject=Biology',{method:'POST',headers:{'content-type':'application/pdf'},body:Uint8Array.from(atob('${upload}'),c=>c.charCodeAt(0))})).status]})()`,
  )
  assert.deepEqual(status, [200, 200, 200])
  await cmd('Page.navigate', { url: base + '/?qa=1#tutor' })
  await wait(() => ev("document.querySelector('.ai-room .ai-options select')?.value"))
  const click = (s) =>
    ev(
      `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(s)})?.click()`,
    )
  const input = (s) =>
    ev(
      `(()=>{const el=document.querySelector('.ai-compose textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,${JSON.stringify(s)});el.dispatchEvent(new Event('input',{bubbles:true}))})()`,
    )
  await ev("document.querySelectorAll('.ai-room .ai-details')[1].open=true")
  await click('Enable memory')
  await wait(() =>
    ev("document.querySelector('.ai-room').textContent.includes('Disable and erase memory')"),
  )
  await input('summarize')
  await click('Find passages')
  await wait(() => ev("document.querySelector('.ai-citation blockquote')?.textContent"))
  assert.match(await ev("document.querySelector('.ai-citation summary').textContent"), /Page 1/)
  await cmd('Page.reload', { ignoreCache: true })
  await wait(() => ev("document.querySelector('.ai-room .ai-options select')?.value"))
  await ev("document.querySelectorAll('.ai-room .ai-details')[1].open=true")
  await ev(
    "(()=>{const s=[...document.querySelectorAll('.ai-room select')].find(s=>s.textContent.includes('Choose a chat'));s.selectedIndex=1;s.dispatchEvent(new Event('change',{bubbles:true}))})()",
  )
  await wait(() => ev("document.querySelector('.ai-question')?.textContent==='summarize'"))
  for (const width of [1440, 390]) {
    await cmd('Emulation.setDeviceMetricsOverride', {
      width,
      height: 900,
      mobile: width === 390,
      deviceScaleFactor: 1,
    })
    await sleep(150)
    const sizes = await ev(
      "({width:document.documentElement.clientWidth,body:document.documentElement.scrollWidth,room:document.querySelector('.ai-room').getBoundingClientRect().right})",
    )
    assert.ok(sizes.body <= sizes.width + 1 && sizes.room <= sizes.width + 1, JSON.stringify(sizes))
    console.log(width + 'px: signed-in assistant, saved history and citations fit viewport.')
  }
  await ev(
    "(()=>{const s=document.querySelector('.ai-options select');s.value='model';s.dispatchEvent(new Event('change',{bubbles:true}))})()",
  )
  await wait(() => ev("document.querySelector('.ai-consent input')!=null"))
  await ev("document.querySelector('.ai-consent input').click()")
  await input('Check formatting')
  await click('Ask Studywell')
  await wait(() => ev("document.querySelector('.ai-markdown .katex')?.textContent"))
  assert.equal(
    await ev("document.querySelector('.ai-markdown strong').textContent"),
    'Transport check',
  )
  console.log(
    'Verified streaming transport, follow-up, lazy Markdown and LaTeX rendering with a local test provider.',
  )
  await cmd('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: tmp })
  await wait(() => ev("document.querySelector('.ai-markdown .study-diagram svg')!==null"))
  const studySheet = await ev(
    "(()=>{const el=[...document.querySelectorAll('label')].find(l=>l.textContent.trim().startsWith('Study sheet'))?.querySelector('textarea');if(!el)return false;Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'जीवविज्ञान Biology study guide. A cell contains organelles that carry out different functions.');el.dispatchEvent(new Event('input',{bubbles:true}));return true})()",
  )
  assert.equal(studySheet, true)
  await click('Save to study materials')
  await wait(() => ev("document.body.textContent.includes('Saved to study materials')"))
  assert.ok(
    await ev(
      "(async()=>{const w=await(await fetch('/api/workspace')).json();const m=w.material.find(m=>m.title.includes('Revision notes'));return m && (await (await fetch('/api/materials/'+m.id)).json()).text.includes('जीवविज्ञान')})()",
    ),
  )
  await click('Download PDF')
  await wait(async () => (await readdir(tmp)).some((f) => f.endsWith('.pdf')))
  console.log(
    'Rendered a generated diagram and saved an edited multilingual sheet to private materials and PDF.',
  )
  await click('Download recall slides')
  const filename = await wait(async () => (await readdir(tmp)).find((f) => f.endsWith('.pptx')))
  const deck = (await readFile(join(tmp, filename))).toString('base64')
  const check = await ev(
    `(async()=>{const f=new File([Uint8Array.from(atob('${deck}'),c=>c.charCodeAt(0))],'recall.pptx');const copy=await (await import('/ocr/documents.mjs')).officePdf(f);const r=await fetch('/api/materials?title=Imported+recall+deck&subject=Biology',{method:'POST',body:copy});const m=await r.json();return {status:r.status,pages:m.pages}})()`,
  )
  assert.equal(check.status, 200)
  assert.ok(check.pages >= 2)
  console.log('Downloaded an editable .pptx and imported its slides as a searchable multipage PDF.')
  await cmd('Page.navigate', { url: base + '/?test=exam#studio' })
  await wait(() => ev("document.body.textContent.includes('Start timed mock')"))
  await wait(() =>
    ev(
      "[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Start timed mock'&&!b.disabled)",
    ),
  )
  await click('Start timed mock')
  await wait(() => ev("document.querySelector('[role=timer]')?.textContent")).catch(async (e) => {
    console.log(await ev('document.body.innerText.slice(-2100)'))
    throw e
  })
  await ev("document.querySelector('input[name=mock-option]')?.click()")
  await click('Save and continue')
  await wait(() => ev("document.body.textContent.includes('Question 2 of')"))
  await cmd('Page.reload', { ignoreCache: true })
  await wait(() => ev("document.body.textContent.includes('1 answers saved')"))
  await ev('window.confirm=()=>true')
  await click('Finish mock')
  await wait(() => ev("document.body.textContent.includes('Mock exam review')"))
  console.log('Timed mock saved, resumed after refresh and submitted on the mobile layout.')
  ws.close()
} finally {
  mock.close()
  chrome.kill()
  server.kill()
  await sleep(250)
  await rm(tmp, { recursive: true, force: true, maxRetries: 3 })
}
