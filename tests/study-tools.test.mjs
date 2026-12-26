import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fixture } from './edge-fixture.mjs'
import { termCount, readOutline } from '../src/curriculum.js'
import { meetingLink } from '../edge/study-tools.mjs'
const post = (data) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(data),
})
async function start(w, name, role = 'student') {
  const api = w.client(name)
  await api('/api/start', post({}))
  const profile = await api(
    '/api/community/profile',
    post({
      handle: name,
      role,
      level: 'Undergraduate · Semester 1',
      institution: 'Somaiya Vidyavihar',
      course: 'Pharmacy · BPharm',
      graduation: 2029,
    }),
  )
  assert.equal(profile.status, 200)
  return api
}
test('published prices, maintenance and reopening use owner access and protect private data', async (t) => {
  const w = fixture({ STUDYWELL_ADMIN_IDS: 'owner' })
  t.after(() => w.db.close())
  const a = await start(w, 'owner'),
    s = await start(w, 'learner')
  const config = {
    ...(await (await s('/api/study/plans')).json()),
    monthly: 115,
    maintenance: true,
    message: 'Upgrading class storage.',
  }
  assert.equal((await s('/api/study/plans', post(config))).status, 403)
  assert.equal((await a('/api/study/plans', post(config))).status, 200)
  assert.equal((await a('/api/study/plans', post(config))).status, 409)
  for (const path of [
    '/api/workspace',
    '/api/classes',
    '/api/ai/status',
    '/api/materials/test/file',
  ])
    assert.equal((await s(path)).status, 503)
  assert.equal((await a('/admin')).status, 200)
  assert.equal(
    (await a('/api/study/plans', post({ ...config, maintenance: false, version: 1 }))).status,
    200,
  )
  assert.equal((await (await s('/api/study/plans')).json()).monthly, 115)
  assert.equal((await s('/api/workspace')).status, 200)
})
test('invited group access, notifications, teacher lectures, class answers and cancellations', async (t) => {
  const w = fixture()
  t.after(() => w.db.close())
  const teacher = await start(w, 'lecturer', 'teacher'),
    a = await start(w, 'learner'),
    b = await start(w, 'classmate'),
    c = await start(w, 'another')
  await teacher('/api/classes/create', post({ name: 'Class A', subject: 'Pharmacy' }))
  const room = (await (await teacher('/api/classes')).json()).teaching[0]
  for (const f of [a, b, c]) await f('/api/classes/join', post({ code: room.join_code }))
  const payload = {
    room: room.id,
    title: 'Pharmacy revision',
    url: 'https://meet.google.com/abc-abcd-abc',
    minutes: 30,
    starts: Math.floor(Date.now() / 1000) + 5000,
    kind: 'Group study',
    handles: ['classmate'],
  }
  let r = await a('/api/study/schedule', post(payload))
  assert.equal(r.status, 200)
  const { id } = await r.json()
  assert.ok((await (await b('/api/study/sessions')).json()).some((s) => s.id === id))
  assert.equal((await (await c('/api/study/sessions')).json()).length, 0)
  assert.ok(w.db.prepare("select id from activity where kind='Live session'").get())
  assert.equal((await b('/api/study/cancel', post({ room: room.id, id }))).status, 403)
  assert.equal((await a('/api/study/schedule', post({ ...payload, kind: 'Lecture' }))).status, 403)
  assert.equal(
    (await teacher('/api/study/schedule', post({ ...payload, kind: 'Lecture' }))).status,
    200,
  )
  assert.equal(
    (await a('/api/study/schedule', post({ ...payload, url: 'https://example.org/' }))).status,
    422,
  )
  assert.equal(
    (
      await c(
        '/api/study/thread',
        post({ room: room.id, topic: 'Page 3', body: 'How does this formula work?' }),
      )
    ).status,
    200,
  )
  const question = (await (await teacher('/api/study/threads')).json())[0]
  const reply = { id: question.id, room: room.id, reply: 'Use the stated units.', pinned: true }
  assert.equal((await a('/api/study/reply', post(reply))).status, 403)
  assert.equal((await teacher('/api/study/reply', post(reply))).status, 200)
  assert.equal((await (await c('/api/study/threads')).json())[0].pinned, 1)
  assert.equal((await teacher('/api/study/cancel', post({ room: room.id, id }))).status, 200)
  assert.equal((await (await b('/api/study/sessions')).json()).length, 1)
})
test('curriculum scopes version history, choices, per-scheme terms and parsed topics', async (t) => {
  const w = fixture({ STUDYWELL_ADMIN_IDS: 'owner' })
  t.after(() => w.db.close())
  const a = await start(w, 'owner'),
    s = await start(w, 'learner'),
    scope = { institution: 'Example College', course: 'Example BSc' }
  const p = {
    ...scope,
    type: 'Semester',
    periods: 6,
    period: 1,
    scheme: 'Cohort A',
    source: 'https://example.edu/syllabus.pdf',
    outline: 'Subject: Algebra\nUnit 1 - Groups\nOrder of an element',
  }
  assert.equal((await s('/api/study/publish-curriculum', post(p))).status, 403)
  for (const scheme of ['Cohort A', 'Cohort B'])
    assert.equal((await a('/api/study/publish-curriculum', post({ ...p, scheme }))).status, 200)
  assert.equal((await a('/api/study/publish-curriculum', post({ ...p, period: 7 }))).status, 422)
  const rows = await (await s('/api/study/curriculum', post(scope))).json()
  assert.equal(rows.length, 2)
  assert.equal(rows[0].scheme, 'Cohort B')
  assert.equal(
    (await (await s('/api/study/curriculum', post({ ...scope, course: 'Physics' }))).json()).length,
    0,
  )
  assert.equal(termCount({ institution: 'Somaiya Vidyavihar', course: 'Pharmacy · BPharm' }), 8)
  assert.equal(termCount({ institution: 'Other', course: 'BSc' }), null)
  const outline = 'Semester 1\n' + p.outline + '\nSemester 2\nSubject: Geometry'
  assert.deepEqual(readOutline(outline, 1)[0].units[0].topics, ['Order of an element'])
  assert.equal(readOutline(outline, 1).length, 1)
  assert.equal((await s('/api/study/scheme', post({ scheme: 'pci-2026' }))).status, 200)
  assert.equal((await (await a('/api/study/scheme')).json()).scheme, '')
})
test('offline progress and quiz corrections are private and repeat-safe', async (t) => {
  const w = fixture()
  t.after(() => w.db.close())
  const a = await start(w, 'learner'),
    b = await start(w, 'another')
  const m = await (
    await a('/api/materials?title=Cells&subject=Biology', {
      method: 'POST',
      body: await readFile('shared/pdfs/sample-0.pdf'),
    })
  ).json()
  const data = { format: 'studywell-offline-1', materials: [m.id] }
  assert.equal((await b('/api/study/offline', post(data))).status, 404)
  for (let i = 0; i < 2; i++)
    assert.deepEqual(await (await a('/api/study/offline', post(data))).json(), [m.id])
  const owner = w.db.prepare('SELECT owner FROM entries WHERE id=?').get(m.id).owner
  const result = {
    id: 'sample-result',
    subject: 'Biology',
    review: [
      {
        selected: 1,
        correct: 0,
        options: ['cell', 'organ'],
        prompt: 'What is the unit of life?',
        explanation: 'Basic living unit.',
      },
    ],
  }
  w.db
    .prepare("INSERT INTO entries VALUES(?,'result',?,?)")
    .run(owner, result.id, JSON.stringify({ ...result, title: 'Quiz', score: 0 }))
  const save = { result: result.id, index: 0, note: 'Confused levels of organization.' }
  assert.equal((await b('/api/study/mistake', post(save))).status, 404)
  assert.equal((await a('/api/study/mistake', post(save))).status, 200)
  const [item] = await (await a('/api/study/mistakes')).json()
  assert.equal(
    (await (await a('/api/study/retry', post({ id: item.id, answer: 'Cell' }))).json()).correct,
    true,
  )
  assert.equal((await (await a('/api/study/mistakes')).json())[0].corrected, true)
})
test('meeting URLs enforce approved host and meeting path', () => {
  assert.ok(meetingLink('https://teams.microsoft.com/meet/12345?p=abc'))
  assert.throws(() => meetingLink('https://meet.google.com.example.org/abc-abcd-abc'))
  assert.throws(() => meetingLink('https://teams.microsoft.com/other'))
})
test('all PCI terms resolve within the chosen scheme and BPharm profiles reject semester nine', async (t) => {
  const { default: data } = await import('../shared/pharmacy-curriculum.json', {
    with: { type: 'json' },
  })
  for (const scheme of data.schemes) {
    assert.deepEqual(
      scheme.semesters.map((s) => s.semester),
      [1, 2, 3, 4, 5, 6, 7, 8],
    )
    assert.ok(scheme.semesters.every((s) => s.subjects.length > 0))
    for (const term of scheme.semesters)
      for (const subject of term.subjects)
        assert.ok(subject.name && subject.units.every((u) => u.label && Array.isArray(u.topics)))
  }
  const w = fixture()
  t.after(() => w.db.close())
  const a = await start(w, 'learner')
  const profile = {
    handle: 'learner',
    institution: 'Somaiya Vidyavihar',
    level: 'Undergraduate · Semester 9',
    course: 'Pharmacy · BPharm',
    graduation: 2029,
  }
  assert.equal((await a('/api/community/profile', post(profile))).status, 422)
})
test('offline download creates a readable ZIP with escaped source titles and a progress checklist',async t=>{
 const {makePack}=await import('../dist/client/assets/offline-pack.mjs')
 const {unzipSync,strFromU8}=await import('fflate')
 const pdf=await readFile('shared/pdfs/sample-0.pdf'),old=globalThis.document
 t.after(()=>{if(old)globalThis.document=old;else delete globalThis.document})
 let blob,clicked=false
 globalThis.document={createElement:()=>({click(){clicked=true}})}
 t.mock.method(globalThis,'fetch',async()=>new Response(pdf,{status:200}))
 t.mock.method(URL,'createObjectURL',b=>{blob=b;return 'blob:studywell-test'})
 await makePack([{id:'m1',title:'Cells & tissues',topics:['Cell cycle']}])
 assert.ok(clicked)
 const files=unzipSync(new Uint8Array(await blob.arrayBuffer()))
 assert.deepEqual(Buffer.from(files['reading-1.pdf']),pdf)
 const page=strFromU8(files['index.html'])
 assert.ok(page.includes('Cells &amp; tissues')&&page.includes('Cell cycle')&&page.includes('studywell-offline-1'))
})
