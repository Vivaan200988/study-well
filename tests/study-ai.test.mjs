import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fixture } from './edge-fixture.mjs'
import { generate } from '../edge/ai-providers.mjs'
import { passages } from '../edge/ai-retrieval.mjs'
import { officeSections } from '../src/office.js'
import { zipSync, strToU8 } from 'fflate'
import { JSDOM } from 'jsdom'
const post = (data) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(data),
})
test('assistant is account-scoped, citations survive encryption, and memory is opt-in and erasable', async (t) => {
  const w = fixture({ STUDYWELL_ADMIN_IDS: 'owner' })
  t.after(() => w.db.close())
  const a = w.client('student'),
    b = w.client('other'),
    admin = w.client('owner')
  for (const call of [a, b, admin]) await call('/api/start', post({}))
  assert.equal((await w.client()('/api/ai/status')).status, 401)
  assert.deepEqual((await (await a('/api/ai/status')).json()).available, [])
  assert.equal((await a('/api/ai/admin')).status, 403)
  const report = await (await admin('/api/ai/admin')).json()
  assert.equal((await admin('/api/ai/admin', post({ ...report.settings, free: 2 }))).status, 200)
  assert.equal(
    w.db.prepare("SELECT count(*) n FROM owner_audit WHERE action='Updated AI settings'").get().n,
    1,
  )
  const m = await (
    await a('/api/materials?title=Cell+notes&subject=Biology', {
      method: 'POST',
      body: await readFile('shared/pdfs/sample-0.pdf'),
    })
  ).json()
  const ask = { engine: 'sources', question: 'summarize', sources: [m.id], save: true }
  assert.equal((await b('/api/ai/ask', post(ask))).status, 404)
  const first = await (await a('/api/ai/ask', post(ask))).json()
  assert.equal(first.turn.sources[0].page, 1)
  assert.equal(first.id, undefined)
  assert.equal((await a('/api/ai/ask', post({ ...ask, engine: 'model', share: true }))).status, 503)
  await a(
    '/api/ai/memory',
    post({ enabled: true, preferences: 'My private study goal', language: 'Hinglish' }),
  )
  const saved = await (await a('/api/ai/ask', post(ask))).json()
  assert.ok(saved.id)
  assert.equal(saved.version, 1)
  assert.ok(!JSON.stringify(w.db.prepare('select * from ai_chats').get()).includes('summarize'))
  assert.ok(!JSON.stringify(w.db.prepare('select * from ai_memory').get()).includes('My private'))
  assert.deepEqual(await (await b('/api/ai/chats')).json(), [])
  for (const method of ['GET', 'DELETE'])
    assert.equal((await b('/api/ai/chats/' + saved.id, { method })).status, 404)
  await a('/api/ai/chats/' + saved.id, post({ title: 'Chapter 1' }))
  const reopened = await (await a('/api/ai/chats/' + saved.id)).json()
  assert.equal(reopened.title, 'Chapter 1')
  assert.deepEqual(reopened.turns, [saved.turn])
  assert.equal((await a('/api/ai/ask', post({ ...ask, chat: saved.id, version: 0 }))).status, 409)
  await a('/api/ai/memory', post({ enabled: false }))
  assert.equal((await a('/api/ai/chats/' + saved.id)).status, 404)
  assert.equal((await (await a('/api/ai/status')).json()).memory, null)
})
test('preserves actual page locations and leaves unmapped legacy pages unspecified', () => {
  const m = {
    id: 'x',
    title: 'Paper',
    text: 'nothing here\fAcceleration changes velocity.',
    pageMapped: true,
    pages: 2,
  }
  assert.equal(passages([m], 'velocity')[0].page, 2)
  assert.equal(passages([{ ...m, pageMapped: false }], 'velocity')[0].page, null)
  assert.deepEqual(passages([m], 'zoology'), [])
})
test('provider transport falls back and decodes split streaming events with real usage fields', async (t) => {
  const original = globalThis.fetch
  t.after(() => (globalThis.fetch = original))
  const seen = [],
    events = []
  globalThis.fetch = async (url) => {
    if (url.includes('openai.com')) return new Response('', { status: 503 })
    const encoder = new TextEncoder()
    return new Response(
      new ReadableStream({
        start(c) {
          for (const s of [
            'data: {"choices":[{"delta":{"content":"वे',
            'ग"}}]}\n\n',
            'data: {"choices":[],"usage":{"prompt_tokens":11,"completion_tokens":2}}\n\ndata: [DONE]\n\n',
          ])
            c.enqueue(encoder.encode(s))
          c.close()
        },
      }),
      { headers: { 'content-type': 'text/event-stream' } },
    )
  }
  const result = await generate({
    env: {
      AI_OPENAI_KEY: 'fixture',
      AI_OPENAI_MODEL: 'a',
      AI_GROQ_KEY: 'fixture',
      AI_GROQ_MODEL: 'b',
    },
    order: ['openai', 'groq'],
    models: {},
    messages: [{ role: 'system', content: 'Tutor' }],
    emit: (s) => events.push(s),
    observe: (...x) => seen.push(x),
  })
  assert.equal(result.answer, 'वेग')
  assert.deepEqual(events, ['वेग'])
  assert.equal(seen[0][2], 'failed')
  assert.deepEqual(seen[1].slice(-2), [11, 2])
})
test('daily quota is enforced without consent bypass and configuration stays private', async (t) => {
  const w = fixture({
    AI_OPENAI_MODEL: 'test-model',
    AI_OPENAI_KEY: 'secret-not-visible',
    STUDYWELL_ADMIN_IDS: 'owner',
  })
  t.after(() => w.db.close())
  const a = w.client('learner'),
    admin = w.client('owner')
  await a('/api/start', post({}))
  await admin('/api/start', post({}))
  const cfg = await (await admin('/api/ai/admin')).json()
  await admin('/api/ai/admin', post({ ...cfg.settings, free: 0 }))
  const ask = {
    providers: ['openai'],
    engine: 'model',
    question: 'Teach me',
    sources: [],
    mode: 'Tutor',
  }
  assert.equal((await a('/api/ai/ask', post(ask))).status, 422)
  assert.equal((await a('/api/ai/ask', post({ ...ask, share: true }))).status, 429)
  assert.ok(!(await (await a('/api/ai/status')).text()).includes('secret-not-visible'))
})
test('Office extraction preserves multilingual document text and slide ordering, rejects empty inputs', () => {
  const d = new JSDOM()
  const parse = (s) => new d.window.DOMParser().parseFromString(s, 'application/xml')
  const xml = (t) => strToU8('<root xmlns:a="test"><a:p><a:t>' + t + '</a:t></a:p></root>')
  try {
    assert.deepEqual(
      officeSections(zipSync({ 'word/document.xml': xml('वेग v = d/t') }), 'docx', parse),
      ['वेग v = d/t'],
    )
    assert.deepEqual(
      officeSections(
        zipSync({ 'ppt/slides/slide10.xml': xml('Beta'), 'ppt/slides/slide2.xml': xml('Alpha') }),
        'pptx',
        parse,
      ),
      ['Alpha', 'Beta'],
    )
    assert.throws(
      () => officeSections(zipSync({ junk: xml('irrelevant') }), 'docx', parse),
      /No readable/,
    )
  } finally {
    d.window.close()
  }
})
test('adaptive quiz uses real prior mistakes and reaches advanced after a high score', async (t) => {
  const w = fixture(),
    a = w.client('adaptive')
  t.after(() => w.db.close())
  await a('/api/start', post({}))
  const m = await (
    await a('/api/materials?title=Biology&subject=Biology', {
      method: 'POST',
      body: await readFile('shared/pdfs/sample-0.pdf'),
    })
  ).json()
  const create = async () =>
    await (
      await a('/api/quizzes', post({ difficulty: 'Adaptive', materialId: m.id, count: 3 }))
    ).json()
  const first = await create()
  assert.equal(first.difficulty, 'Foundational')
  const stored = JSON.parse(
    w.db.prepare("select value from entries where kind='quiz' and id=?").get(first.id).value,
  )
  const missed = stored.questions[0]
  await a(
    '/api/quizzes/' + first.id + '/submit',
    post({ answers: stored.questions.map((s, i) => (i ? s.correct : (s.correct + 1) % 4)) }),
  )
  const again = await create()
  assert.equal(again.questions[0].prompt, missed.prompt)
  const second = JSON.parse(
    w.db.prepare("select value from entries where kind='quiz' and id=?").get(again.id).value,
  )
  await a(
    '/api/quizzes/' + again.id + '/submit',
    post({ answers: second.questions.map((s) => s.correct) }),
  )
  assert.equal((await create()).difficulty, 'Advanced')
})
test('mixed PDFs merge OCR only into sparse pages and retrieve the matching page', async (t) => {
  const { PDFDocument } = await import('pdf-lib'),
    doc = await PDFDocument.create()
  doc
    .addPage()
    .drawText(
      'Thermal equilibrium means bodies in contact no longer exchange net heat. Temperature is measured with a thermometer.',
    )
  doc.addPage()
  const raw = await doc.save(),
    w = fixture(),
    a = w.client('mixed-scan')
  t.after(() => w.db.close())
  await a('/api/start', post({}))
  const path = '/api/materials?title=Lecture&subject=Physics'
  assert.equal((await a(path, { method: 'POST', body: raw })).status, 422)
  const recovered = Buffer.from(
      'discard this duplicate native page\fInduction generates a voltage when magnetic flux changes in a coil.',
    ),
    prefix = Buffer.alloc(4)
  prefix.writeUInt32BE(recovered.length)
  const m = await (
    await a(path, {
      method: 'POST',
      headers: { 'content-type': 'application/vnd.studywell.ocr' },
      body: Buffer.concat([prefix, recovered, raw]),
    })
  ).json()
  const answer = await (
    await a('/api/ai/ask', post({ engine: 'sources', sources: [m.id], question: 'induction' }))
  ).json()
  assert.equal(answer.turn.sources[0].page, 2)
  const material = await (await a('/api/materials/' + m.id)).json()
  assert.match(material.text, /Thermal equilibrium/)
  assert.doesNotMatch(material.text, /discard this/)
  assert.equal(w.db.prepare('SELECT count(*) n FROM ai_vectors').get().n, 1)
  await a('/api/items/material/' + m.id, { method: 'DELETE' })
  assert.equal(w.db.prepare('SELECT count(*) n FROM ai_vectors').get().n, 0)
})
test('Anthropic text and Gemini compatible transport use their respective authentication headers', async (t) => {
  const original = globalThis.fetch
  t.after(() => (globalThis.fetch = original))
  for (const provider of ['anthropic', 'gemini', 'ollama']) {
    let called = false
    globalThis.fetch = async (url, request) => {
      called = true
      const sent = JSON.parse(request.body)
      assert.equal(sent.model, 'advanced-id')
      if (provider === 'anthropic') {
        assert.equal(request.headers['x-api-key'], 'test')
        assert.equal(sent.system, 'teach')
        return Response.json({
          content: [{ type: 'text', text: 'transport result' }],
          usage: { input_tokens: 5, output_tokens: 2 },
        })
      }
      assert.equal(request.headers.Authorization, 'Bearer test')
      if (provider === 'gemini') assert.match(url, /generativelanguage.googleapis.com/)
      if (provider === 'ollama') assert.equal(url, 'http://localhost:11434/v1/chat/completions')
      return Response.json({ choices: [{ message: { content: 'transport result' } }] })
    }
    const prefix = 'AI_' + provider.toUpperCase()
    const result = await generate({
      env: {
        [prefix + '_MODEL']: 'standard',
        [prefix + '_KEY']: 'test',
        AI_OLLAMA_URL: 'http://localhost:11434',
      },
      order: [provider],
      models: { [provider]: { advanced: 'advanced-id' } },
      deep: true,
      messages: [
        { role: 'system', content: 'teach' },
        { role: 'user', content: 'practice' },
      ],
      observe: () => {},
    })
    assert.ok(called)
    assert.equal(result.provider, provider)
    assert.equal(result.answer, 'transport result')
  }
})
