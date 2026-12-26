import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createWorker } from 'tesseract.js'
import { fixture } from './edge-fixture.mjs'
import { photoPdf } from '../src/documents.js'
test('an electronics photo and an image-only paper survive recognition, analysis and quiz generation', async (t) => {
  const w = fixture(),
    a = w.client('scan-test'),
    png = await readFile('tests/fixtures/electronics.png')
  const cache = await mkdtemp(join(tmpdir(), 'sw-ocr-test-'))
  t.after(() => rm(cache, { recursive: true, force: true }))
  t.after(() => w.db.close())
  const worker = await createWorker('eng', 1, { langPath: 'public/ocr', cachePath: cache })
  let recognized
  try {
    recognized = (await worker.recognize(png)).data.text
  } finally {
    await worker.terminate()
  }
  assert.match(recognized, /resistor/i)
  const raw = Buffer.from(
    await (await photoPdf(new File([png], 'exam.png', { type: 'image/png' }))).arrayBuffer(),
  )
  await a('/api/start', { method: 'POST' })
  const url = '/api/materials?title=Electronics&subject=EXTC&purpose=Syllabus'
  const initial = await a(url, { method: 'POST', body: raw })
  assert.equal(initial.status, 422)
  assert.match((await initial.json()).detail, /on-device text recognition/)
  const encoded = Buffer.from(recognized),
    prefix = Buffer.alloc(4)
  prefix.writeUInt32BE(encoded.length)
  const r = await a(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/vnd.studywell.ocr' },
    body: Buffer.concat([prefix, encoded, raw]),
  })
  assert.equal(r.status, 200)
  const m = await r.json()
  assert.equal(m.purpose, 'Syllabus')
  assert.ok(m.topics.length)
  const q = await a('/api/quizzes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ materialId: m.id, count: 0, difficulty: 'Foundational' }),
  })
  assert.equal(q.status, 200)
  assert.ok((await q.json()).questions.length > 0)
  const visual = await a(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/vnd.studywell.ocr' },
    body: Buffer.concat([Buffer.alloc(4), raw]),
  })
  assert.equal((await visual.json()).imageOnly, true)
})
test('bundled regional OCR models read Hindi, Marathi, Tamil and Gujarati study pages',async t=>{
 const folder=await mkdtemp(join(tmpdir(),'studywell-regional-'));t.after(()=>rm(folder,{force:true,recursive:true}))
 for(const [lang,pattern] of [['hin',/विज्ञान|गणित/],['mar',/गणित|अभ्यास/],['tam',/கணிதம்|பாடம்/],['guj',/ગણિત|અભ્યાસ/]]){
  const worker=await createWorker([lang,'eng'],1,{langPath:'public/ocr',cachePath:folder})
  try{const r=await worker.recognize(await readFile('tests/fixtures/ocr-'+lang+'.png'));assert.match(r.data.text,pattern,lang+' recognition: '+r.data.text)}finally{await worker.terminate()}
 }
})
