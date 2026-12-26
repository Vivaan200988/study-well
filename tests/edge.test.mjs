import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fixture } from './edge-fixture.mjs'
const post = (data) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(data),
})
test('hosted account identity and guests have independent SQLite records', async (t) => {
  const world = fixture()
  t.after(() => world.db.close())
  const a = world.client('a'),
    b = world.client('b'),
    guest = world.client()
  for (const api of [a, b]) {
    assert.equal((await api('/api/start', post({}))).status, 200)
    assert.equal((await (await api('/api/workspace')).json()).material.length, 0)
  }
  const item = await (
    await a('/api/items/student', post({ name: 'Ada', email: 'ada@example.org', course: 'Math' }))
  ).json()
  assert.equal((await b('/api/items/student/' + item.id, { method: 'DELETE' })).status, 404)
  assert.equal((await guest('/api/workspace')).status, 401)
  assert.equal(
    (await a('/api/start', { ...post({}), headers: { origin: 'https://other.example' } })).status,
    403,
  )
})
test('exam plans reject a preparation file tagged to another subject', async t => {
  const world = fixture()
  t.after(() => world.db.close())
  const a = world.client('learner')
  await a('/api/start', post({}))
  const pdf = await readFile('shared/pdfs/sample-1.pdf')
  const material = await (await a('/api/materials?title=Math+notes&subject=Mathematics', {
    method:'POST', body:pdf,
  })).json()
  const response = await a('/api/items/exam', post({
    title:'Biology test', subject:'Biology', date:'2027-05-12', time:'09:00', materialId:material.id,
  }))
  assert.equal(response.status, 422)
  assert.match((await response.json()).detail, /selected exam subject/)
})
test('hosted PDF parsing, download and quiz lifecycle use the actual bundle', async (t) => {
  const world = fixture()
  t.after(() => world.db.close())
  const a = world.client('a')
  await a('/api/start', post({}))
  const raw = await readFile('shared/pdfs/sample-1.pdf')
  const res = await a('/api/materials?title=Uploaded&subject=Mathematics', {
    method: 'POST',
    body: raw,
  })
  const m = await res.json()
  assert.equal(res.status, 200, JSON.stringify(m))
  assert.equal(m.pages, 1)
  assert.ok(!m.text)
  const file = await a('/api/materials/' + m.id + '/file')
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), raw)
  const q = await (
    await a('/api/quizzes', post({ materialId: m.id, count: 3, difficulty: 'Advanced' }))
  ).json()
  assert.equal(q.questions.length, 3)
  assert.equal(q.questions[0].correct, undefined)
  const r = await (await a('/api/quizzes/' + q.id + '/submit', post({ answers: [0, 1, 2] }))).json()
  assert.equal(r.score, Math.round((100 * r.correctCount) / 3))
  assert.deepEqual(
    await (await a('/api/quizzes/' + q.id + '/submit', post({ answers: [0, 0, 0] }))).json(),
    r,
  )
  assert.equal((await a('/api/items/material/' + m.id, { method: 'DELETE' })).status, 200)
  assert.equal(world.files.size, 0)
})
test('built assets have correct content type and sample files are private', async (t) => {
  const w = fixture()
  t.after(() => w.db.close())
  const api = w.client('user')
  assert.match((await api('/')).headers.get('content-type'), /html/)
  assert.equal((await api('/study-desk.webp')).headers.get('content-type'), 'image/webp')
  assert.equal((await api('/samples/sample-0.pdf')).status, 404)
  assert.equal((await api('/api/materials/sample-0/file')).status, 401)
})

test('Mumbai EXTC students can retrieve the complete official PDF from the deployed build', async (t) => {
  const catalog = JSON.parse(await readFile('shared/catalog.json', 'utf8'))
  const copies = JSON.parse(await readFile('shared/syllabus-copies.json', 'utf8'))
  const index = catalog.findIndex((c) =>
    c.course.includes('Electronic Devices and Linear Circuits'),
  )
  const path = copies[catalog[index].url.split('#')[0]]
  const world = fixture()
  t.after(() => world.db.close())
  const client = world.client('student')
  await client('/api/start', post({}))
  const original = await readFile('public' + path)
  for (const url of [path, '/api/syllabus/' + index]) {
    const response = await client(url)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('content-type'), 'application/pdf')
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), original)
  }
})
test('student names persist, roles lock and only a configured administrator can resolve support', async (t) => {
  const w = fixture({ STUDYWELL_ADMIN_IDS: 'site-owner' })
  t.after(() => w.db.close())
  const s = w.client('student'),
    a = w.client('site-owner')
  for (const u of [s, a]) await u('/api/start', post({}))
  const profile = {
    handle: 'studentabc',
    role: 'student',
    first_name: 'Test',
    surname: 'Family',
    level: 'Undergraduate · Semester 1',
    course: 'Civil Engineering',
    institution: 'College',
    university: 'University of Mumbai',
    graduation: 2030,
  }
  assert.equal((await s('/api/community/profile', post(profile))).status, 200)
  assert.equal(
    (await s('/api/community/profile', post({ ...profile, role: 'teacher' }))).status,
    409,
  )
  assert.equal((await (await s('/api/community')).json()).profile.surname, 'Family')
  await s('/api/community/contact', post({ message: 'Semester II syllabus request' }))
  assert.equal((await s('/api/community/inbox')).status, 403)
  const [ticket] = await (await a('/api/community/inbox')).json()
  assert.equal((await s('/api/community/resolve', post({ id: ticket.id }))).status, 403)
  await a('/api/community/resolve', post({ id: ticket.id }))
  assert.equal((await (await s('/api/community')).json()).tickets[0].resolved, 1)
})
test('owner reports and announcements have server-side access and audience checks', async (t) => {
  const w = fixture({ STUDYWELL_ADMIN_IDS: 'owner' })
  t.after(() => w.db.close())
  const owner = w.client('owner'),
    student = w.client('learner')
  for (const [client, role, handle] of [
    [owner, 'teacher', 'faculty'],
    [student, 'student', 'learner'],
  ]) {
    await client('/api/start', post({}))
    await client(
      '/api/community/profile',
      post({
        role,
        handle,
        institution: 'North College',
        level: 'Undergraduate',
        course: 'Computer Science',
        graduation: 2030,
      }),
    )
  }
  assert.equal((await student('/api/community/report', post({ days: 7 }))).status, 403)
  assert.equal((await owner('/admin')).status, 200)
  assert.equal((await student('/admin')).status, 403)
  assert.equal((await w.client()('/admin')).status, 302)
  const body = { audience: 'student', message: 'New practice sets are available.' }
  assert.equal((await student('/api/community/announce', post(body))).status, 403)
  assert.equal((await (await owner('/api/community/announce', post(body))).json()).recipients, 1)
  assert.equal(
    (await (await student('/api/community/activity')).json()).items[0].detail,
    body.message,
  )
  assert.equal((await (await owner('/api/community/activity')).json()).items.length, 0)
  const report = await (await owner('/api/community/report', post({ days: 7 }))).json()
  assert.equal(report.overview.students, 1)
  assert.equal(report.courses[0].students, 1)
  const terms = await w.client()('/terms.html')
  assert.equal(terms.status, 200)
})

test('owner publishes targeted content, tracks completion, backs up and suspends access', async (t) => {
  const w = fixture({ STUDYWELL_ADMIN_IDS: 'owner' })
  t.after(() => w.db.close())
  const owner = w.client('owner'),
    student = w.client('student'),
    other = w.client('other')
  for (const [client, name, course] of [
    [owner, 'Owner', 'IT'],
    [student, 'Alice', 'IT'],
    [other, 'Ben', 'Civil'],
  ]) {
    await client('/api/start', post({}))
    await client(
      '/api/community/profile',
      post({
        handle: name,
        course,
        level: 'Undergraduate',
        institution: 'College',
        graduation: 2030,
      }),
    )
  }
  const call = (c, path, body = {}) => c('/api/community/' + path, post(body))
  const row = {
    kind: 'Revision task',
    title: 'Review loops',
    course: 'IT',
    institution: 'College',
    level: '',
    subject: 'Computing',
    module: 'Loops',
    body: 'Trace the loop by hand.',
    answer: '',
    source: '',
    status: 'Draft',
    position: 0,
  }
  assert.equal((await call(student, 'save-content', row)).status, 403)
  assert.equal((await call(owner, 'save-content', row)).status, 200)
  const state = async (c) => (await c('/api/community')).json()
  assert.equal((await state(student)).published.length, 0)
  const [record] = await (await call(owner, 'content')).json()
  const publish = { ...record, status: 'Published' }
  assert.equal((await call(owner, 'save-content', publish)).status, 200)
  assert.equal((await call(owner, 'save-content', publish)).status, 409)
  assert.equal((await state(student)).published.length, 1)
  assert.equal((await state(other)).published.length, 0)
  assert.equal((await call(student, 'revision', { id: record.id, done: true })).status, 200)
  assert.equal((await state(student)).published[0].completed, 1)
  assert.equal((await call(other, 'revision', { id: record.id, done: true })).status, 404)
  await call(owner, 'snapshot')
  const [snap] = await (await call(owner, 'snapshots')).json()
  assert.equal(
    (await (await call(owner, 'download-snapshot', { id: snap.id })).json())[0].title,
    row.title,
  )
  await call(owner, 'save-settings', { welcome: 'Hello', contact: 'Studywell support' })
  assert.equal((await state(student)).settings.welcome, 'Hello')
  const [account] = await (
    await call(owner, 'accounts', { role: 'student', query: 'Alice' })
  ).json()
  await call(owner, 'control', { account_id: account.account_id, suspended: true })
  assert.equal((await student('/api/workspace')).status, 403)
  await call(owner, 'control', { account_id: account.account_id, suspended: false })
  assert.equal((await student('/api/workspace')).status, 200)
  assert.equal((await (await call(owner, 'restore-snapshot', { id: snap.id })).json()).records, 1)
  assert.equal((await state(student)).published.length, 1)
  const teacher = w.client('teacher')
  await teacher('/api/start', post({}))
  await teacher(
    '/api/community/profile',
    post({
      handle: 'Faculty',
      role: 'teacher',
      institution: 'College',
      course: 'IT',
      level: 'Undergraduate',
      graduation: 2030,
    }),
  )
  const submission = { ...row, kind: 'Study material', status: 'Pending' }
  assert.equal((await call(teacher, 'submit-content', submission)).status, 200)
  assert.equal(
    (await call(teacher, 'submit-content', { ...submission, status: 'Published' })).status,
    403,
  )
  assert.equal((await call(student, 'submit-content', submission)).status, 403)
  const banner = {
    enabled: true,
    title: 'Study resources',
    url: 'https://example.org/library',
    page: 'materials',
  }
  assert.equal((await call(student, 'save-banner', banner)).status, 403)
  assert.equal((await call(owner, 'save-banner', banner)).status, 200)
  assert.equal((await state(student)).banner.title, banner.title)
  assert.equal(
    (await call(owner, 'premium', { account_id: account.account_id, expires: '2099-12-31' }))
      .status,
    200,
  )
  assert.equal((await state(student)).banner, null)
  await call(student, 'visit', { page: 'syllabuses' })
  assert.equal((await (await call(owner, 'report', { days: 1 })).json()).popular_pages[0].views, 1)
  await call(student, 'contact', { message: 'Check my syllabus' })
  const ticket = (await (await call(owner, 'report', { days: 30 })).json()).tickets[0]
  await call(owner, 'reply', {
    id: ticket.id,
    reply: 'See the revised timetable.',
    priority: 'High',
  })
  assert.equal((await state(student)).tickets[0].reply, 'See the revised timetable.')
  let parent = ''
  for (const name of [
    'College',
    'Engineering',
    'IT',
    'First year',
    'Undergraduate',
    'Signals',
    'Sampling',
    'Nyquist',
  ]) {
    const response = await call(owner, 'save-node', {
      name,
      parent,
      status: 'Published',
      position: 0,
    })
    assert.equal(response.status, 200)
    parent = (await (await call(owner, 'tree')).json()).find((n) => n.name === name).id
  }
  assert.equal((await state(student)).hierarchy.length, 3)
  assert.equal((await state(other)).hierarchy.length, 0)
  const root = (await (await call(owner, 'tree')).json())[0]
  await call(owner, 'save-node', { ...root, status: 'Archived' })
  assert.equal((await state(student)).hierarchy.length, 0)
  assert.ok((await (await call(owner, 'audit')).json()).length >= 4)
})
