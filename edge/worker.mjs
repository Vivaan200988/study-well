import {accountPlan} from './plans.mjs'
import { aiRoute } from './study-ai.mjs'
import { directory, searchDirectory, discover } from './discover.mjs'
import copies from '../shared/syllabus-copies.json' with { type: 'json' }
import catalog from '../shared/catalog.json' with { type: 'json' }
import { syllabus } from './syllabus.mjs'
import { community } from './community.mjs'
import { classes } from './classes.mjs'
import queries from '../shared/community.json' with { type: 'json' }
import { getDocumentProxy } from 'unpdf'
import { analyze, questions } from './learning.mjs'
import assets from 'studywell:assets'

const limit = 180000
const day = (offset = 0) => new Date(Date.now() + 86400000 * offset).toISOString().slice(0, 10)
const id = () => crypto.randomUUID()
const json = (data, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
class Invalid extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
function fail(code, message) {
  throw new Invalid(code, message)
}
function field(obj, key, max = 100) {
  const v = obj[key]
  if (typeof v !== 'string' || !v.trim() || v.length > max) fail(422, 'Enter a valid ' + key + '.')
  return v.trim()
}
async function bytes(request, max) {
  if (Number(request.headers.get('content-length')) > max)
    fail(413, 'File or request exceeds the limit.')
  const reader = request.body?.getReader(),
    chunks = []
  let n = 0
  if (reader)
    try {
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        n += value.length
        if (n > max) {
          await reader.cancel()
          fail(413, 'File or request exceeds the limit.')
        }
        chunks.push(value)
      }
    } finally {
      reader.releaseLock()
    }
  const all = new Uint8Array(n)
  let offset = 0
  for (const part of chunks) {
    all.set(part, offset)
    offset += part.length
  }
  return all
}
async function payload(r, max=16384) {
  if (!r.headers.get('Content-Type')?.startsWith('application/json')) fail(415, 'Send JSON.')
  let v
  const data = await bytes(r, max)
  try {
    v = JSON.parse(new TextDecoder().decode(data))
  } catch {
    fail(422, 'Invalid JSON.')
  }
  if (!v || Array.isArray(v) || typeof v !== 'object') fail(422, 'Use a JSON object.')
  return v
}
const insertSQL = 'INSERT OR IGNORE INTO entries(owner,kind,id,value) VALUES(?,?,?,?)'
const quotaInsert =
  'INSERT INTO entries(owner,kind,id,value) SELECT ?,?,?,? WHERE (SELECT count(*) FROM entries WHERE owner=? AND kind=?)<?'
function safeMaterial(m) {
  const { text, summary, keywords, ...rest } = m
  return rest
}
function named(request) {
  const name = request.headers.get('oai-authenticated-user-full-name') || ''
  if (
    request.headers.get('oai-authenticated-user-full-name-encoding') === 'percent-encoded-utf-8'
  ) {
    try {
      return decodeURIComponent(name).slice(0, 60)
    } catch {
      return ''
    }
  }
  return name.slice(0, 60)
}
async function digest(s) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(bytes)].map((x) => x.toString(16).padStart(2, '0')).join('')
}
async function handle(request, env) {
  const url = new URL(request.url),
    p = url.pathname,
    method = request.method
  const identity = request.headers.get('oai-authenticated-user-id')
  const email = request.headers.get('oai-authenticated-user-email')
  const admin = Boolean(
    identity &&
    ((env.STUDYWELL_ADMIN_IDS || '').split(',').includes(identity) ||
      (email && email.trim().toLowerCase() === env.STUDYWELL_ADMIN_EMAIL)),
  )
  if (p === '/admin') {
    if (!['GET', 'HEAD'].includes(method)) fail(405, 'Method not allowed.')
    if (!identity)
      return new Response(null, {
        status: 302,
        headers: {
          Location: '/signin-with-chatgpt?return_to=%2Fadmin',
          'Cache-Control': 'private, no-store',
        },
      })
    if (!admin) fail(403, 'Site owner access required.')
    const page = asset('/index.html', method)
    page.headers.set('Cache-Control', 'private, no-store')
    return page
  }
  if (!p.startsWith('/api/')) {
    if (!['GET', 'HEAD'].includes(method)) return json({ detail: 'Method not allowed.' }, 405)
    return asset(p === '/' ? '/index.html' : p, method)
  }
  if (
    !['GET', 'HEAD'].includes(method) &&
    request.headers.has('Origin') &&
    request.headers.get('Origin') !== url.origin
  )
    fail(403, 'Request origin did not match.')
  const sql = (s, ...params) => env.DB.prepare(s).bind(...params)
  if (p === '/api/health') {
    await sql('SELECT 1 FROM profiles LIMIT 1').first()
    return json({ status: 'ok' })
  }
  if (!admin) {
    const maintenance=await sql('SELECT message FROM study_operations WHERE id=1 AND maintenance=1').first()
    if(maintenance) return json({detail:maintenance.message,maintenance:true},503)
  }
  if (!identity) {
    if (p === '/api/start' && method === 'POST') return json({ authenticated: false, hosted: true })
    fail(401, 'Sign in to open your workspace.')
  }
  const owner = await digest('user:' + identity)
  if(await sql("SELECT 1 FROM account_erasure WHERE owner=? AND stage!='pending'",owner).first())fail(403,'This Studywell account is closed.')
  if (
    !admin &&
    (await sql('SELECT suspended FROM account_controls WHERE owner=?', owner).first())?.suspended
  )
    fail(403, 'Account suspended. Contact your site administrator.')
  let user = await sql('SELECT name FROM profiles WHERE owner=?', owner).first()
  if (p === '/api/start' && method === 'POST') {
    if (!user)
      await sql(
        'INSERT OR IGNORE INTO profiles(owner,name) VALUES(?,?)',
        owner,
        named(request) || 'Learner',
      ).run()
    return json({ authenticated: true, hosted: true })
  }
  if (!user) fail(401, 'Open your workspace to continue.')
  if (p === '/api/billing/plans' && method === 'GET') {
    return json({
      gateway: false,
      currency: 'INR',
      plans: [{id:'free',title:'Free',monthly:0,yearly:0}],
      active: (await sql("SELECT plan,interval,status,updated FROM subscription_orders WHERE owner=? AND status IN ('active','trialing') ORDER BY updated DESC LIMIT 1",owner).first()) || null,
    })
  }
  if (p === '/api/billing/checkout' && method === 'POST') {
    fail(410, 'Paid plans are currently unavailable. Studywell is running on the Free plan.')
  }
  const read = async (kind, rid) => {
    const row = await sql(
      'SELECT value FROM entries WHERE owner=? AND kind=? AND id=?',
      owner,
      kind,
      rid,
    ).first()
    return row ? JSON.parse(row.value) : null
  }
  const required = async (kind, rid) =>
    (await read(kind, rid)) || fail(404, 'This item could not be found.')
  if (p.startsWith('/api/ai/') || p.startsWith('/api/study/')) {
    return aiRoute({ owner, admin, sql, env, required, table: 'entries',
      method, action: p.startsWith('/api/study/')?'study/'+p.slice(11):p.slice(8), data: method === 'POST' ? await payload(request,p==='/api/ai/vision'?1024000:16384) : {},
      batch: statements => env.DB.batch(statements), signal: request.signal })
  }
  if (p === '/api/institutions' && method === 'GET')
    return json(url.searchParams.get('local') === '1'
      ? directory((url.searchParams.get('q') || '').slice(0, 150))
      : await searchDirectory((url.searchParams.get('q') || '').slice(0, 150)))
  const lookup = p.match(/^\/api\/discover\/(\d+|ror-[0-9a-z]{9})$/)
  if (lookup && method === 'GET') {
    const course = (url.searchParams.get('course') || '').trim()
    const period = url.searchParams.get('period') || ''
    const institutionId = /^\d+$/.test(lookup[1]) ? Number(lookup[1]) : lookup[1]
    return cachedSyllabus(JSON.stringify([institutionId, course.toLowerCase(), period]), () =>
      discover(institutionId, course, fail, period),
    )
  }
  async function cachedSyllabus(scope, load) {
    const key = 'official-syllabuses/' + (await digest(scope))
    const cached = await env.BUCKET.get(key)
    if (cached)
      return new Response(cached.body, {
        headers: {
          'Content-Type': cached.httpMetadata.contentType,
          'X-Studywell-Source': cached.customMetadata.source,
        },
      })
    const response = await load()
    const bytes = await response.arrayBuffer()
    await env.BUCKET.put(key, bytes, {
      httpMetadata: { contentType: response.headers.get('content-type') },
      customMetadata: { source: response.headers.get('X-Studywell-Source') || '' },
    })
    return new Response(bytes, { headers: response.headers })
  }
  const course = p.match(/^\/api\/syllabus\/(\d+)$/)
  if (course && method === 'GET') {
    const index = Number(course[1])
    const copy = copies[catalog[index]?.url.split('#')[0]]
    if (!catalog[index]) fail(404, 'Unknown course.')
    return copy
      ? asset(copy, method)
      : cachedSyllabus(catalog[index].url.split('#')[0], () => syllabus(index, fail))
  }
  if (p === '/api/community' || p.startsWith('/api/community/')) {
    return json(
      await community({
        owner,
        admin,
        sql,
        env,
        method,
        action: p.split('/')[3],
        data: method === 'POST' ? await payload(request) : {},
        required,
        fail,
      }),
    )
  }
  if (p === '/api/classes' || p.startsWith('/api/classes/')) {
    return json(
      await classes({
        owner,
        sql,
        method,
        action: p.split('/')[3],
        data: method === 'POST' ? await payload(request) : {},
        required,
        fail,
      }),
    )
  }
  if (p === '/api/sample/clear' && method === 'POST') {
    if ((await payload(request)).confirmed !== true) fail(422, 'Confirm removal of sample content.')
    await sql("DELETE FROM entries WHERE owner=? AND json_extract(value,'$.sample')=1", owner).run()
    return json({ ok: true })
  }
  if (p === '/api/workspace' && method === 'GET') {
    const state = {
      user: { name: user.name, email: email || null, guest: !identity, hosted: true },
      material: [],
      exam: [],
      student: [],
      result: [],
    }
    const { results } = await sql(
      "SELECT kind,json_remove(value,'$.text','$.summary','$.keywords','$.review') AS value FROM entries WHERE owner=? AND kind IN ('material','result','exam','student')",
      owner,
    ).all()
    for (const r of results) {
      const v = JSON.parse(r.value)
      if (!v.sample && !(r.kind === 'result' && v.id.startsWith('history-'))) state[r.kind].push(v)
    }
    return json(state)
  }
  const detail = p.match(/^\/api\/(materials|results)\/([\w-]+)(\/file)?$/)
  if (detail && method === 'GET') {
    const [, kind, rid, file] = detail
    let fileOwner = owner
    const share = url.searchParams.get('share')
    const classroom = url.searchParams.get('class')
    if (share && file && kind === 'materials') {
      const grant = await sql(queries.gift, share, owner).first()
      if (!grant || grant.material !== rid) fail(404, 'Shared file unavailable.')
      fileOwner = grant.sender
    }
    if (classroom && file && kind === 'materials') {
      const grant = await sql(
        'SELECT cm.teacher,cm.material FROM class_materials cm JOIN class_members m ON m.class_id=cm.class_id WHERE cm.id=? AND m.student=?',
        classroom,
        owner,
      ).first()
      if (!grant || grant.material !== rid) fail(404, 'Class resource unavailable.')
      fileOwner = grant.teacher
    }
    const m =
      fileOwner === owner
        ? await required(kind === 'materials' ? 'material' : 'result', rid)
        : JSON.parse(
            (
              await sql(
                "SELECT value FROM entries WHERE owner=? AND kind='material' AND id=?",
                fileOwner,
                rid,
              ).first()
            )?.value || 'null',
          )
    if (!m) fail(404, 'File unavailable.')
    if (file && kind === 'materials') {
      if (/^sample-[0-7]$/.test(rid)) return asset('/samples/' + rid + '.pdf', 'GET', true)
      const doc = await env.BUCKET.get(fileOwner + '/' + rid)
      if (!doc) fail(404, 'File not found.')
      return new Response(doc.body, {
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition':
            url.searchParams.get('view') === '1'
              ? 'inline; filename="study-material.pdf"'
              : 'attachment; filename="study-material.pdf"',
          'Cache-Control': 'private, no-store',
        },
      })
    }
    return json(m)
  }
  if (p === '/api/materials' && method === 'POST') {
    const MAX_PDF=(await accountPlan(sql,owner)).uploadMB*1024*1024
    const q = Object.fromEntries(url.searchParams),
      title = field(q, 'title', 120),
      subject = field(q, 'subject', 50)
    const purpose = q.purpose || 'Notes'
    if (!['Notes', 'Syllabus', 'Question paper'].includes(purpose))
      fail(422, 'Invalid material type.')
    const scanned = request.headers.get('content-type') === 'application/vnd.studywell.ocr'
    let raw = await bytes(request, MAX_PDF + (scanned ? 720004 : 0)),
      recognized = ''
    if (scanned) {
      if (raw.length < 4) fail(422, 'Invalid scan.')
      const size = new DataView(raw.buffer, raw.byteOffset).getUint32(0)
      if (size > 720000 || size + 4 >= raw.length) fail(422, 'Invalid scan length.')
      recognized = new TextDecoder().decode(raw.subarray(4, 4 + size))
      raw = raw.subarray(4 + size)
      if (recognized.length > limit || raw.length > MAX_PDF) fail(413, 'Scan exceeds upload limit.')
    }
    if (new TextDecoder().decode(raw.slice(0, 5)) !== '%PDF-')
      fail(422, 'Choose a valid PDF document.')
    // PDF.js may transfer its input buffer. Keep a separate copy for the download.
    let pdf,
      text = '',
      pages
    try {
      pdf = await getDocumentProxy(raw.slice(), { isEvalSupported: false, stopAtErrors: true })
      pages = pdf.numPages
      if (pages > 150 || pages < 1) fail(422, 'Choose a PDF with 1 to 150 pages.')
      for (let i = 1; i <= pages; i++) {
        const page = await pdf.getPage(i),
          content = await page.getTextContent()
        text += (i > 1 ? '\f' : '') + content.items.map((it) => it.str || '').join(' ').replaceAll('\f', ' ')
        page.cleanup()
        if (text.length > limit) fail(422, 'Choose a shorter PDF, up to 180,000 characters.')
      }
    } catch (e) {
      if (e instanceof Invalid) throw e
      fail(422, 'This PDF could not be read. Check that it is unlocked.')
    } finally {
      await pdf?.destroy()
    }
    const nativePages=text.split('\f')
    if(nativePages.some(page=>page.trim().length<30)||text.trim().length<50){
      if(!scanned)fail(422,'This PDF needs on-device text recognition.')
      const recovered=recognized.split('\f')
      if(recovered.length===pages)text=nativePages.map((page,i)=>page.trim().length>=30?page:(recovered[i].trim()||page)).join('\f')
      else if(text.trim().length<50 && recognized.trim())text=recognized
      if(text.length>limit)fail(413,'Recognized document exceeds the text limit.')
    }
    let info
    try {
      info = analyze(text).info
    } catch (e) {
      if (!scanned) fail(422, e.message)
      info = {
        summary:
          'Open the source image to read this material. There was too little readable prose to generate an explanation.',
        words: text.trim() ? text.trim().split(/\s+/).length : 0,
        keywords: [],
        imageOnly: true,
      }
    }
    if (purpose === 'Syllabus')
      info.topics = [
        ...new Set(
          text
            .split(/\n+/)
            .map((x) => x.trim())
            .filter((x) => /^(unit|module|chapter)\s+[\divx]+[.:\-\s]/i.test(x) && x.length < 150)
            .concat(info.keywords),
        ),
      ].slice(0, 24)
    const rid = id(),
      m = {
        id: rid,
        pages,
        unreadablePages: text.split('\f').length===pages?text.split('\f').flatMap((v,i)=>v.trim()?[]:[i+1]):[],
        pageMapped: text.split('\f').length === pages,
        text,
        title,
        subject,
        purpose,
        created: day(),
        bytes: raw.length,
        ...info,
      },
      key = owner + '/' + rid
    await env.BUCKET.put(key, raw)
    try {
      const result = await sql(
        quotaInsert +
          " AND (SELECT COALESCE(SUM(json_extract(value,'$.bytes')),0) FROM entries WHERE owner=? AND kind='material')+?<=?",
        owner,
        'material',
        rid,
        JSON.stringify(m),
        owner,
        'material',
        100,
        owner,
        raw.length,
        64 * 1024 ** 2,
      ).run()
      if (!result.meta.changes) fail(409, 'Document quota reached. Remove an older material first.')
    } catch (e) {
      await env.BUCKET.delete(key)
      throw e
    }
    return json(safeMaterial(m))
  }
  if (p === '/api/quizzes' && method === 'POST') {
    const data = await payload(request),
      m = await required('material', field(data, 'materialId', 60))
    if (
      ![0, 3, 5, 10].includes(data.count) ||
      !['Foundational', 'Advanced','Adaptive'].includes(data.difficulty)
    )
      fail(422, 'Choose a valid question count and level.')
    let qs, difficulty=data.difficulty
    let past=[]
    if(difficulty==='Adaptive'){
      past=(await sql("SELECT value FROM entries WHERE owner=? AND kind='result' AND json_extract(value,'$.materialId')=? ORDER BY rowid DESC LIMIT 3",owner,m.id).all()).results.map(r=>JSON.parse(r.value))
      difficulty=past.length && past[0].score>=80?'Advanced':'Foundational'
    }
    try {
      qs = questions(m.text, data.difficulty==='Adaptive'?500:(data.count || 500), difficulty)
      if(data.difficulty==='Adaptive'){
        const ranks=new Map()
        for(const result of [...past].reverse())for(const r of result.review)ranks.set(r.explanation,r.correct===r.selected?2:0)
        qs.sort((a,b)=>(ranks.get(a.explanation)??1)-(ranks.get(b.explanation)??1))
        qs=qs.slice(0,data.count||500)
      }
    } catch (e) {
      fail(422, e.message)
    }
    const q = { id: id(), materialId:m.id, difficulty, title: m.title, subject: m.subject, questions: qs }
    await env.DB.batch([
      sql(
        "DELETE FROM entries WHERE owner=? AND kind='quiz' AND id IN (SELECT id FROM entries WHERE owner=? AND kind='quiz' ORDER BY rowid DESC LIMIT -1 OFFSET 19)",
        owner,
        owner,
      ),
      sql(insertSQL, owner, 'quiz', q.id, JSON.stringify(q)),
    ])
    return json({ ...q, questions: qs.map(({ prompt, options }) => ({ prompt, options })) })
  }
  const submit = p.match(/^\/api\/quizzes\/([\w-]+)\/submit$/)
  if (submit && method === 'POST') {
    const rid = submit[1],
      old = await read('result', rid)
    if (old) return json(old)
    const { answers } = await payload(request),
      q = await read('quiz', rid)
    if (!q) return json(await required('result', rid))
    if (
      !Array.isArray(answers) ||
      answers.length !== q.questions.length ||
      answers.some((x) => !Number.isInteger(x) || x < 0 || x > 3)
    )
      fail(422, 'Answer every question before submitting.')
    const correctCount = q.questions.filter((v, i) => v.correct === answers[i]).length
    const r = {
      id: rid,
      title: q.title,
      materialId:q.materialId,
      subject: q.subject,
      score: Math.round((100 * correctCount) / answers.length),
      correctCount,
      total: answers.length,
      created: new Date().toISOString(),
      review: q.questions.map((x, i) => ({ ...x, selected: answers[i] })),
    }
    await env.DB.batch([
      sql(insertSQL, owner, 'result', rid, JSON.stringify(r)),
      sql("DELETE FROM entries WHERE owner=? AND kind='quiz' AND id=?", owner, rid),
    ])
    return json(await required('result', rid))
  }
  const item = p.match(/^\/api\/items\/(student|exam|material)(?:\/([\w-]+))?$/)
  if (item) {
    const [, kind, rid] = item
    if (rid && method === 'DELETE') {
      await required(kind, rid)
      await sql('DELETE FROM entries WHERE owner=? AND kind=? AND id=?', owner, kind, rid).run()
      if (kind === 'material' && !rid.startsWith('sample-'))
        await env.BUCKET.delete(owner + '/' + rid)
      return json({ ok: true })
    }
    if (
      kind === 'material' ||
      (method === 'POST' && rid) ||
      (method === 'PUT' && !rid) ||
      !['POST', 'PUT'].includes(method)
    )
      fail(405, 'Method not allowed.')
    const data = await payload(request)
    const entry = { id: rid || id() }
    if (kind === 'student') {
      Object.assign(entry, {
        name: field(data, 'name', 60),
        course: field(data, 'course', 80),
        email: field(data, 'email', 254),
      })
      if (!/^[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+$/.test(entry.email))
        fail(422, 'Enter a valid email address.')
    } else {
      Object.assign(entry, {
        title: field(data, 'title'),
        subject: field(data, 'subject', 50),
        date: field(data, 'date', 10),
        time: field(data, 'time', 5),
      })
      for(const key of ['totalMarks','passMarks','targetMarks']){
        if(data[key]==null)continue
        if(!Number.isInteger(data[key]) || data[key]<(key==='totalMarks'?1:0) || data[key]>(key==='totalMarks'?10000:(data.totalMarks??-1)))fail(422,'Check the total, passing and target marks.')
        entry[key]=data[key]
      }
      if(entry.targetMarks!=null && entry.targetMarks<(entry.passMarks??0))fail(422,'Target marks must meet the passing mark.')
      if (data.materialId) {
        const material = await required('material', field(data, 'materialId', 64))
        const sameSubject = value => String(value || '').trim().toLocaleLowerCase().replace(/\s+/g, ' ')
        if (sameSubject(material.subject) !== sameSubject(entry.subject))
          fail(422, 'Choose preparation material for the selected exam subject.')
        entry.materialId = material.id
      }
      const d = new Date(entry.date + 'T12:00:00Z')
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(entry.date) ||
        !Number.isFinite(+d) ||
        d.toISOString().slice(0, 10) !== entry.date ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(entry.time)
      )
        fail(422, 'Choose a valid date and time.')
    }
    const res = rid
      ? await sql(
          'UPDATE entries SET value=? WHERE owner=? AND kind=? AND id=?',
          JSON.stringify(entry),
          owner,
          kind,
          rid,
        ).run()
      : await sql(quotaInsert, owner, kind, entry.id, JSON.stringify(entry), owner, kind, 500).run()
    if (!res.meta.changes)
      fail(rid ? 404 : 409, rid ? 'Item not found.' : 'Workspace limit reached.')
    return json(entry)
  }
  fail(404, 'Route not found.')
}
function asset(path, method, download = false) {
  if (path.startsWith('/samples/') && !download) return json({ detail: 'Not found.' }, 404)
  const file = Object.hasOwn(assets, path) ? assets[path] : null
  if (!file) return json({ detail: 'Not found.' }, 404)
  const headers = {
    'Content-Type': file.type,
    'Cache-Control': download ? 'private, no-store' : 'public, max-age=0, must-revalidate',
  }
  if (download) headers['Content-Disposition'] = 'attachment; filename="study-material.pdf"'
  if (method === 'HEAD') return new Response(null, { headers })
  const decoded = atob(file.base64),
    buffer = new Uint8Array(decoded.length)
  for (let i = 0; i < decoded.length; i++) buffer[i] = decoded.charCodeAt(i)
  return new Response(buffer, { headers })
}
export default {
  async fetch(request, env) {
    let r
    try {
      r = await handle(request, env)
    } catch (e) {
      if (!(e instanceof Invalid))
        console.error('Studywell request failed', e.name, e.message?.slice(0, 230))
      r = json(
        {
          detail:
            e instanceof Invalid ? e.message : 'Unable to complete the request. Please try again.',
        },
        e instanceof Invalid ? e.status : 500,
      )
    }
    r.headers.set('X-Content-Type-Options', 'nosniff')
    r.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
    r.headers.set(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'",
    )
    return r
  },
}
