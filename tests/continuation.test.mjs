import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fixture } from './edge-fixture.mjs'
import { readiness } from '../src/readiness.js'
import { candidates, reviewedGroups, marksReport } from '../src/paper-matches.js'
const post = (data) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(data),
})
test('mock attempts save answers, enforce ownership and deadlines, and record negative marking once', async (t) => {
  const w = fixture()
  t.after(() => w.db.close())
  const a = w.client('alpha'),
    b = w.client('beta')
  for (const call of [a, b]) await call('/api/start', post({}))
  const m = await (
    await a('/api/materials?title=Cells&subject=Biology', {
      method: 'POST',
      body: await readFile('shared/pdfs/sample-0.pdf'),
    })
  ).json()
  const cfg = { material: m.id, minutes: 10, count: 10, penalty: 0.5 }
  assert.equal((await b('/api/ai/mock/start', post(cfg))).status, 404)
  const first = await (await a('/api/ai/mock/start', post(cfg))).json()
  assert.ok(first.items.length >= 4)
  assert.ok(!first.items.some((q) => 'key' in q || 'explanation' in q))
  assert.equal((await a('/api/ai/mock/start', post(cfg))).status, 409)
  assert.deepEqual(await (await a('/api/ai/mock/current')).json(), first)
  const raw = JSON.parse(w.db.prepare("select value from entries where kind='mock'").get().value)
  let version = 0,
    correct = 0,
    wrong = 0
  for (const [i, q] of raw.items.entries()) {
    const update = { id: first.id, index: i, version, answer: q.key }
    if (i === 0) {
      update.answer = (q.key + 1) % 4
      wrong++
    } else if (i === 1) {
      update.answer = null
    } else {
      correct++
    }
    const r = await a('/api/ai/mock/answer', post(update))
    assert.equal(r.status, 200)
    assert.equal((await a('/api/ai/mock/answer', post(update))).status, 409)
    version++
  }
  const info = { id: first.id, version }
  assert.equal((await b('/api/ai/mock/finish', post(info))).status, 404)
  const result = (await (await a('/api/ai/mock/finish', post(info))).json()).result
  assert.equal(result.correctCount, correct)
  assert.equal(result.marks, correct - wrong * 0.5)
  assert.deepEqual((await (await a('/api/ai/mock/finish', post(info))).json()).result, result)
  assert.equal((await (await a('/api/workspace')).json()).result.length, 1)
  const again = await (await a('/api/ai/mock/start', post(cfg))).json()
  w.db.prepare("update entries set value=json_set(value,'$.deadline',0) where kind='mock'").run()
  const expired = await (
    await a('/api/ai/mock/answer', post({ id: again.id, index: 0, version: 0, answer: 0 }))
  ).json()
  assert.equal(expired.result.correctCount, 0)
  assert.equal(
    expired.result.review.every((q) => q.outcome === null),
    true,
  )
})
test('literature search uses only the consented topic, verifies DOI links and retries a transient service response', async (t) => {
  const w = fixture(),
    a = w.client('research')
  t.after(() => w.db.close())
  await a('/api/start', post({}))
  let calls = 0
  const original = globalThis.fetch
  t.after(() => (globalThis.fetch = original))
  globalThis.fetch = async (u) => {
    const url = new URL(u)
    assert.equal(url.hostname, 'api.crossref.org')
    assert.equal(url.searchParams.get('query.bibliographic'), 'semiconductors')
    calls++
    return calls === 1
      ? new Response('', { status: 503 })
      : Response.json({
          message: {
            items: [
              {
                title: ['Source title'],
                DOI: '10.1234/example',
                abstract: '<jats:p>Publisher abstract</jats:p>',
              },
              { title: ['Bad DOI'], DOI: 'unsafe' },
            ],
          },
        })
  }
  const ask = { engine: 'literature', sources: [], question: 'semiconductors' }
  assert.equal((await a('/api/ai/ask', post(ask))).status, 422)
  assert.equal(calls, 0)
  const r = await (await a('/api/ai/ask', post({ ...ask, literatureConsent: true }))).json()
  assert.equal(calls, 2)
  assert.equal(r.turn.sources.length, 1)
  assert.equal(r.turn.sources[0].url, 'https://doi.org/10.1234/example')
  assert.match(r.turn.sources[0].quote, /Publisher abstract/)
})
test('only accepted paraphrases merge, repeated papers count once, and unmarked questions remain unknown', () => {
  const a = { question: 'Describe the function of capacitors', papers: [{ id: 'A', year: '2022' }] }
  const b = {
    question: 'Explain the role of capacitors',
    papers: [
      { id: 'B', year: '2023' },
      { id: 'A', year: '2022' },
    ],
  }
  const rows = [a, b]
  assert.equal(candidates(rows).length, 1)
  assert.equal(reviewedGroups(rows, []).length, 2)
  assert.equal(reviewedGroups(rows, [[a.question, b.question]])[0].papers.length, 2)
  assert.deepEqual(
    marksReport({ questions: ['List components (3 marks)', 'Explain resistance'] }),
    { counts: [[3, 1]], unknown: 1 },
  )
})
test('readiness uses actual answering accuracy, supplied target and pending subject tasks', () => {
  const exam = { subject: 'Math', totalMarks: 80, targetMarks: 48 }
  assert.equal(readiness(exam, [], []).percent, null)
  const r = readiness(
    exam,
    [{ subject: 'Math', correctCount: 2, total: 4, created: '2026-11-24' }],
    [{ kind: 'Revision task', subject: 'Math', completed: false, title: 'Integrals' }],
  )
  assert.deepEqual(r, {
    percent: 50,
    targetPercent: 60,
    attempts: 1,
    total: 4,
    correct: 2,
    remaining: ['Integrals'],
  })
})
test('private exact-context cache honors consent, addresses quota and erases data on revocation', async (t) => {
  const w = fixture({ AI_OPENAI_MODEL: 'test', AI_OPENAI_KEY: 'fixture' }),
    a = w.client('a'),
    b = w.client('b')
  t.after(() => w.db.close())
  for (const f of [a, b]) {
    await f('/api/start', post({}))
    await f('/api/ai/memory', post({ enabled: true, language: 'English', preferences: '' }))
  }
  const request = {
    engine: 'model',
    sources: [],
    share: true,
    save: true,
    question: 'Why is this a cache test?',
    providers: ['openai'],
  }
  let calls = 0
  const original = globalThis.fetch
  t.after(() => (globalThis.fetch = original))
  globalThis.fetch = async () => {
    calls++
    return Response.json({ choices: [{ message: { content: 'Private test response' } }] })
  }
  for (const f of [a, a, b]) {
    const r = await f('/api/ai/ask', post(request))
    assert.equal(r.status, 200, await r.clone().text())
  }
  assert.equal(calls, 2)
  const v = w.db.prepare("select value from entries where kind='ai-cache'").get().value
  assert.ok(!v.includes('Private test response'))
  await a('/api/ai/ask', post({ ...request, fresh: true }))
  assert.equal(calls, 3)
  await a('/api/ai/memory', post({ enabled: false }))
  assert.equal(w.db.prepare("select count(*) n from entries where kind='ai-cache'").get().n, 1)
})
test('only configured and consented vision routes receive the page; transient reviews are not stored', async (t) => {
  const w = fixture({
      AI_OPENAI_MODEL: 'text',
      AI_OPENAI_KEY: 'fixture',
      AI_OPENAI_VISION_MODEL: 'vision-test',
    }),
    a = w.client('reader')
  t.after(() => w.db.close())
  await a('/api/start', post({}))
  const status = await (await a('/api/ai/status')).json()
  assert.deepEqual(status.visionProviders, ['openai'])
  const original = globalThis.fetch
  t.after(() => (globalThis.fetch = original))
  globalThis.fetch = async (u, r) => {
    const p = JSON.parse(r.body)
    assert.equal(p.model, 'vision-test')
    assert.equal(p.messages.at(-1).content[0].type, 'image_url')
    return Response.json({ choices: [{ message: { content: 'Transport verified' } }] })
  }
  const jpeg = (await readFile('tests/fixtures/study-page.jpg')).toString('base64')
  const req = {
    image: jpeg,
    engine: 'model',
    share: true,
    providers: ['openai'],
    sources: [],
    question: 'Transcribe this page.',
  }
  assert.equal((await a('/api/ai/vision', post({ ...req, image: 'abc' }))).status, 422)
  assert.equal((await a('/api/ai/vision', post({ ...req, save: true }))).status, 422)
  const result = await a('/api/ai/vision', post(req))
  assert.equal(result.status, 200, await result.clone().text())
  assert.equal((await result.json()).turn.provider, 'openai')
  assert.equal(w.db.prepare('select count(*) n from ai_chats').get().n, 0)
})
test('owner tier settings govern backend upload and mock limits', async (t) => {
  const w = fixture({ STUDYWELL_ADMIN_IDS: 'owner' }),
    a = w.client('owner'),
    b = w.client('student')
  t.after(() => w.db.close())
  for (const f of [a, b]) await f('/api/start', post({}))
  const settings = (await (await a('/api/ai/admin')).json()).settings
  settings.plans.free.mockQuestions = 2
  settings.plans.free.uploadMB = 1
  assert.equal((await a('/api/ai/admin', post(settings))).status, 200)
  const plan = (await (await b('/api/ai/status')).json()).plan
  assert.equal(plan.mockQuestions, 2)
  assert.equal(plan.uploadMB, 1)
  assert.equal(
    (
      await b('/api/materials?title=Large&subject=English', {
        method: 'POST',
        body: new Uint8Array(1024 ** 2 + 1),
      })
    ).status,
    413,
  )
  assert.equal(
    (
      await b(
        '/api/ai/mock/start',
        post({ material: 'unknown', count: 5, minutes: 10, penalty: 0 }),
      )
    ).status,
    422,
  )
})
test('on-device tutor works without cloud credentials, separates temporary runs and consented saves', async (t) => {
  const w = fixture(),
    a = w.client('local-user')
  t.after(() => w.db.close())
  await a('/api/start', post({}))
  const data = {
    engine: 'device',
    mode: 'Tutor',
    question: 'Explain a derivative',
    sources: [],
    language: 'English',
  }
  const first = await a('/api/ai/ask', post(data))
  assert.equal(first.status, 200)
  const ready = await first.json()
  assert.equal(ready.messages[0].role, 'system')
  assert.equal(w.db.prepare('select count(*) n from ai_usage').get().n, 0)
  await a('/api/ai/memory', post({ enabled: true, preferences: '', language: 'English' }))
  const context = await (await a('/api/ai/ask', post({ ...data, save: true }))).json()
  const saved = await (
    await a(
      '/api/ai/ask',
      post({
        ...data,
        save: true,
        consentVersion: context.consentVersion,
        deviceAnswer: 'Device transport fixture.',
      }),
    )
  ).json()
  assert.ok(saved.id)
  assert.equal(saved.turn.provider, 'On device')
  await a('/api/ai/memory', post({ enabled: false }))
  assert.equal(
    (
      await a(
        '/api/ai/ask',
        post({
          ...data,
          save: true,
          consentVersion: context.consentVersion,
          deviceAnswer: 'Late reply',
        }),
      )
    ).status,
    409,
  )
})
test('academic knowledge base respects audience and immediately withdraws archived sources', async (t) => {
  const w = fixture({ STUDYWELL_ADMIN_IDS: 'owner' }),
    a = w.client('student'),
    b = w.client('other'),
    admin = w.client('owner')
  t.after(() => w.db.close())
  for (const f of [a, b, admin]) await f('/api/start', post({}))
  for (const [f, handle, institution] of [
    [a, 'UserOne', 'Board A'],
    [b, 'UserTwo', 'Board B'],
  ])
    await f(
      '/api/community/profile',
      post({ handle, institution, course: 'Science', level: 'Standard 11', graduation: 2028 }),
    )
  const resource = {
    kind: 'Study material',
    title: 'Capacitors',
    institution: 'Board A',
    course: 'Science',
    level: 'Standard 11',
    subject: 'Physics',
    module: '',
    body: 'A capacitor stores energy in an electric field between two conducting surfaces.',
    answer: '',
    source: '',
    status: 'Published',
    position: 0,
  }
  await admin('/api/community/save-content', post(resource))
  const id = w.db.prepare('select id from managed_content').get().id,
    query = { engine: 'sources', sources: ['course:' + id], question: 'energy' }
  const r = await a('/api/ai/ask', post(query))
  assert.equal(r.status, 200)
  assert.match((await r.json()).turn.sources[0].quote, /electric field/)
  assert.equal((await b('/api/ai/ask', post(query))).status, 404)
  w.db.prepare("update managed_content set status='Archived' where id=?").run(id)
  assert.equal((await a('/api/ai/ask', post(query))).status, 404)
})
test('deletion is requested by the account, cancellable, owner-approved and scoped to that account', async (t) => {
  const w = fixture({ STUDYWELL_ADMIN_IDS: 'owner' })
  t.after(() => w.db.close())
  const admin = w.client('owner'),
    a = w.client('a'),
    b = w.client('b')
  for (const f of [admin, a, b]) await f('/api/start', post({}))
  const bytes = await readFile('shared/pdfs/sample-0.pdf')
  for (const f of [a, b])
    await f('/api/materials?title=Notes&subject=Science', { method: 'POST', body: bytes })
  const phrase = { confirm: 'DELETE MY STUDYWELL ACCOUNT' }
  assert.equal((await a('/api/ai/privacy/request', post({ confirm: 'delete' }))).status, 422)
  let id = (await (await a('/api/ai/privacy/request', post(phrase))).json()).request.id
  assert.equal((await a('/api/ai/privacy/request', { method: 'DELETE' })).status, 200)
  assert.equal((await admin('/api/ai/privacy/approve', post({ id, confirm: true }))).status, 404)
  id = (await (await a('/api/ai/privacy/request', post(phrase))).json()).request.id
  assert.equal((await a('/api/ai/privacy/approve', post({ id, confirm: true }))).status, 403)
  assert.equal((await admin('/api/ai/privacy/approve', post({ id, confirm: true }))).status, 200)
  assert.equal((await admin('/api/ai/privacy/approve', post({ id, confirm: true }))).status, 200)
  assert.equal((await a('/api/start', post({}))).status, 403)
  assert.equal((await (await b('/api/workspace')).json()).material.length, 1)
  assert.equal(w.files.size, 1)
})
test('the last configured model retries a temporary failure once and respects longer retry-after limits', async (t) => {
  const { generate } = await import('../edge/ai-providers.mjs'),
    old = globalThis.fetch
  t.after(() => (globalThis.fetch = old))
  const options = {
    env: { AI_OPENAI_MODEL: 'transport', AI_OPENAI_KEY: 'fixture' },
    models: {},
    order: ['openai'],
    messages: [{ role: 'user', content: 'Retry test' }],
    observe: () => {},
  }
  let calls = 0
  globalThis.fetch = async () =>
    ++calls === 1
      ? new Response(null, { status: 503, headers: { 'Retry-After': '0' } })
      : Response.json({ choices: [{ message: { content: 'ok' } }] })
  assert.equal((await generate(options)).answer, 'ok')
  assert.equal(calls, 2)
  calls = 0
  globalThis.fetch = async () => {
    calls++
    return new Response(null, { status: 429, headers: { 'Retry-After': '90' } })
  }
  await assert.rejects(generate(options))
  assert.equal(calls, 1)
})

test('diagram validation accepts bounded linked concepts and rejects unknown or repeated nodes', async () => {
  const { parseDiagram } = await import('../src/diagram-data.js')
  const nodes = [
    { id: 'a', label: 'Input' },
    { id: 'b', label: 'Output' },
  ]
  const parse = (nodes, edges) => parseDiagram(JSON.stringify({ nodes, edges }))
  assert.deepEqual(parse(nodes, [['a', 'b']]).edges, [['a', 'b']])
  assert.equal(parse(nodes, [['a', 'c']]), null)
  assert.equal(parse([...nodes, nodes[0]], []), null)
  assert.equal(parseDiagram('invalid'), null)
})

test('erasure access stays closed during an object-storage outage and owner retry finishes cleanup', async (t) => {
  let unavailable = true
  const objects = new Set()
  const w = fixture({
    STUDYWELL_ADMIN_IDS: 'owner',
    BUCKET: {
      async put(key) {
        objects.add(key)
      },
      async delete(key) {
        if (unavailable) throw Error('Storage unavailable')
        objects.delete(key)
      },
    },
  })
  t.after(() => w.db.close())
  const account = w.client('learner'),
    admin = w.client('owner')
  await account('/api/start', post({}))
  await admin('/api/start', post({}))
  await account('/api/materials?title=Biology&subject=Biology', {
    method: 'POST',
    body: await readFile('shared/pdfs/sample-0.pdf'),
  })
  assert.equal(objects.size, 1)
  const { request } = await (
    await account('/api/ai/privacy/request', post({ confirm: 'DELETE MY STUDYWELL ACCOUNT' }))
  ).json()
  const approve = () => admin('/api/ai/privacy/approve', post({ id: request.id, confirm: true }))
  assert.equal((await approve()).status, 503)
  assert.equal((await account('/api/workspace')).status, 403)
  assert.equal(objects.size, 1)
  unavailable = false
  assert.equal((await approve()).status, 200)
  assert.equal(objects.size, 0)
})
