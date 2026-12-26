import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './edge-fixture.mjs'
import { readFile } from 'node:fs/promises'
import { preparationPlan } from '../src/plan.js'
const post = (x) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(x),
})
test('friend consent, file grants, time privacy, ranking and revocation', async (t) => {
  const w = fixture()
  t.after(() => w.db.close())
  const a = w.client('a'),
    b = w.client('b'),
    z = w.client('z')
  const learn = async (f) => (await f('/api/community')).json()
  for (const [f, handle] of [
    [a, 'alpha'],
    [b, 'beta'],
    [z, 'gamma'],
  ]) {
    await f('/api/start', post({}))
    assert.equal(
      (
        await f(
          '/api/community/profile',
          post({
            handle,
            graduation: 2028,
            level: 'Diploma',
            course: 'Electronics',
            institution: 'Example University',
          }),
        )
      ).status,
      200,
    )
  }
  const code = (await learn(b)).profile.code,
    other = (await learn(a)).profile.code
  const raw = await readFile('shared/pdfs/sample-0.pdf')
  const doc = await (
    await a('/api/materials?title=File&subject=Biology', { method: 'POST', body: raw })
  ).json()
  assert.equal((await a('/api/community/invite', post({ code }))).status, 200)
  assert.equal((await a('/api/community/share', post({ code, material: doc.id }))).status, 409)
  assert.equal((await b('/api/community/accept', post({ code: other }))).status, 200)
  await a('/api/community/share', post({ code, material: doc.id }))
  const gift = (await learn(b)).received[0],
    path = '/api/materials/' + doc.id + '/file?share=' + gift.id
  assert.equal((await b(path)).status, 200)
  assert.equal((await z(path)).status, 404)
  assert.equal((await learn(b)).friends[0].seconds, null)
  await a('/api/community/start', post({}))
  w.db
    .prepare(
      "update learners set started=unixepoch()-1800,last_seen=unixepoch()-1800 where handle='alpha'",
    )
    .run()
  await a('/api/community/stop', post({}))
  assert.equal((await learn(b)).leaders.length, 0)
  await a(
    '/api/community/profile',
    post({
      handle: 'alpha',
      graduation: 2028,
      level: 'Diploma',
      course: 'Electronics',
      institution: 'Example University',
      ranked: true,
      hours_visible: true,
    }),
  )
  assert.equal((await learn(b)).leaders[0].position, 1)
  assert.equal((await learn(b)).friends[0].seconds, 70)
  await b('/api/community/unlink', post({ code: other }))
  assert.equal((await b(path)).status, 404)
})
test('planning respects exam time and uses actual available minutes', () => {
  const now = new Date(2026, 10, 23, 9),
    state = {
      result: [],
      material: [],
      exam: [{ id: 'e', title: 'Physics', subject: 'Physics', date: '2026-11-23', time: '11:00' }],
    }
  const p = preparationPlan(
    state,
    [
      { id: 'a', weekday: 1, clock: '09:30', minutes: 45 },
      { id: 'b', weekday: 1, clock: '10:50', minutes: 45 },
    ],
    now,
  )
  assert.equal(p.length, 1)
  assert.equal(p[0].exam.title, 'Physics')
})
test('private appearance and practice choices stay isolated and survive legacy profile updates', async t => {
  const w = fixture()
  t.after(() => w.db.close())
  const a = w.client('profile-a'), b = w.client('profile-b')
  const profile = {handle:'LearnerA',level:'Diploma',course:'Engineering',institution:'College',graduation:2028,ranked:true}
  for (const user of [a,b]) await user('/api/start',post({}))
  assert.equal((await a('/api/community/profile',post({...profile,gender:'female',accent:'rose'}))).status,200)
  assert.equal((await b('/api/community/profile',post({...profile,handle:'LearnerB'}))).status,200)
  assert.equal((await a('/api/community/profile',post({...profile,gender:'invalid'}))).status,422)
  assert.equal((await a('/api/community/profile',post(profile))).status,200)
  assert.equal((await a('/api/community/profile',post({...profile,role:'teacher',accent:'classic'}))).status,409)
  const {profile: stored} = await (await a('/api/community')).json()
  assert.equal(stored.gender,'female')
  assert.equal(stored.accent,'rose')
  const bytes = await readFile('shared/pdfs/sample-0.pdf')
  const doc = await (await a('/api/materials?title=Physics&subject=Physics',{method:'POST',body:bytes})).json()
  for (let i=0;i<2;i++) assert.equal((await a('/api/community/practice-card',post({id:doc.id,hidden:true}))).status,200)
  assert.equal((await b('/api/community/practice-card',post({id:doc.id,hidden:true}))).status,404)
  w.db.prepare('UPDATE learners SET seconds=120 WHERE handle=?').run('LearnerA')
  const peer = await (await b('/api/community')).json()
  assert.deepEqual(peer.hiddenCards,[])
  assert.equal(peer.profile.gender,'')
  assert.deepEqual(peer.leaders,[{handle:'LearnerA',seconds:120,position:1}])
  assert.deepEqual((await (await a('/api/community')).json()).hiddenCards,[doc.id])
})
