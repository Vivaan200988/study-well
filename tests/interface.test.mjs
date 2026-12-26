import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { JSDOM } from 'jsdom'
import { fixture } from './edge-fixture.mjs'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
async function until(f) {
  for (let i = 0; i < 80; i++) {
    const v = f()
    if (v) return v
    await wait(10)
  }
  assert.fail('Timed out waiting for interface state')
}
async function setup(t, config = {}, path = '/') {
  const w = fixture(config)
  const dom = new JSDOM(await readFile('index.html', 'utf8'), {
    runScripts: 'outside-only',
    url: 'https://studywell.test' + path,
    pretendToBeVisual: true,
  })
  t.after(() => {
    dom.window.close()
    w.db.close()
  })
  dom.window.fetch = w.client('ui-test')
  await dom.window.fetch('/api/start', { method: 'POST' })
  const post = (url, data) =>
    dom.window.fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(data),
    })
  await post('/api/community/profile', {
    handle: 'Alex',
    level: 'Standard 11',
    course: 'Biology',
    institution: 'Test school',
    graduation: 2028,
  })
  await dom.window.fetch('/api/materials?title=Biology&subject=Biology', {
    method: 'POST',
    body: await readFile('shared/pdfs/sample-0.pdf'),
  })
  await post('/api/items/exam', {
    title: 'Biology final',
    subject: 'Biology',
    date: '2090-08-24',
    time: '10:00',
  })
  dom.window.scrollTo = () => {}
  dom.window.eval(await readFile('dist/client/assets/app.js', 'utf8'))
  const d = dom.window.document
  await until(() => d.querySelector(path === '/admin' ? '.owner-metrics' : '.hero h1'))
  const click = async (text) => {
    const b = await until(() =>
      [...d.querySelectorAll('button,a')].find((el) => el.textContent.trim() === text),
    )
    b.click()
    await wait(12)
  }
  return { d, dom, click }
}
test('hosted login requires and preserves an explicit account role', async (t) => {
  const w = fixture()
  const dom = new JSDOM(await readFile('index.html', 'utf8'), {
    runScripts: 'outside-only',
    url: 'https://studywell.test/',
    pretendToBeVisual: true,
  })
  t.after(() => {
    dom.window.close()
    w.db.close()
  })
  dom.window.fetch = w.client()
  dom.window.scrollTo = () => {}
  dom.window.eval(await readFile('dist/client/assets/app.js', 'utf8'))
  const d = dom.window.document
  await until(() => d.querySelector('.role-choice'))
  assert.match(d.querySelector('.btn.primary').textContent, /Choose Student or Teacher/)
  d.querySelector('[aria-pressed="false"]').click()
  const link = await until(() => d.querySelector('a.btn.primary'))
  assert.match(link.textContent, /Continue as Student/)
  assert.match(link.getAttribute('href'), /role%3Dstudent/)
  assert.equal(d.querySelector('[aria-pressed="true"]').textContent.includes('Student'), true)
})
test('React overview opens a quiz, scores answers and refreshes dashboard totals', async (t) => {
  const { d, click } = await setup(t)
  assert.match(d.querySelector('h1').textContent, /Alex/)
  assert.equal(d.querySelectorAll('.metric>strong')[2].textContent, '—')
  await click('Practise for this exam')
  await click('Generate quiz')
  for (let i = 0; i < 5; i++) {
    await until(() => d.querySelector('.answers button'))
    d.querySelector('.answers button').click()
    await wait(10)
    await click(i === 4 ? 'Submit quiz' : 'Next question')
  }
  await until(() => d.querySelector('.score-banner'))
  assert.match(d.querySelector('.score-banner').textContent, /of 5 correct/)
  await click('Done')
  assert.equal(d.querySelectorAll('.metric>strong')[1].textContent, '1')
})
test('React navigation, PDF details, keyboard search, dark mode and exam editor work', async (t) => {
  const { d, dom, click } = await setup(t)
  d.querySelector('[aria-label="Switch to dark mode"]').click()
  await until(() => d.documentElement.dataset.theme === 'dark')
  d.dispatchEvent(
    new dom.window.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }),
  )
  await until(() => d.querySelector('.finder button'))
  d.querySelector('.finder button').click()
  await until(() => d.querySelector('.detail-section'))
  assert.ok(d.querySelector('.chips').textContent)
  d.querySelector('[aria-label="Close dialog"]').click()
  await click('Exam planner')
  await until(() => d.querySelector('.planner-row'))
  d.querySelector('.planner-row').click()
  await until(() => d.querySelector('input[type=date]'))
  await click('Save changes')
  await until(() => !d.querySelector('[role=dialog]'))
  await click('Study materials')
  await until(() => d.querySelector('.material-table'))
  assert.equal(d.querySelectorAll('tbody tr').length, 1)
})
test('student edits stream, sees matching board subjects and no semester field for school', async (t) => {
  const { d, dom, click } = await setup(t)
  await click('Settings')
  await click('Edit institution, branch and account preferences')
  const input = d.querySelector('input[placeholder="Type your board name"]')
  const edit = (el, value) => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(
      el,
      value,
    )
    el.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
  }
  edit(input, 'CBSE')
  const choice = await until(() => d.querySelector('.suggestion-list button'))
  choice.click()
  await wait(10)
  edit(d.querySelector('input[list="courses"]'), 'Science · PCB')
  await wait(10)
  assert.ok(!d.querySelector('option[value="12"]'))
  await click('Save profile')
  await until(() => d.querySelector('.catalog-grid'))
  assert.deepEqual(
    [...d.querySelectorAll('.catalog-grid h2')].map((h) => h.textContent),
    ['Physics', 'Chemistry', 'Biology'],
  )
  assert.ok(!d.querySelector('.catalog-grid').textContent.includes('Class XII'))
})

test('the owner can use the direct admin URL with no links from the student app', async (t) => {
  const config = { STUDYWELL_ADMIN_IDS: 'ui-test' }
  const student = await setup(t, config)
  assert.equal(student.d.querySelector('a[href="/admin"]'), null)
  await student.click('Settings')
  assert.equal(student.d.querySelector('a[href="/admin"]'), null)
  const { d, click } = await setup(t, config, '/admin')
  assert.equal(d.querySelector('.sidebar'), null)
  assert.equal(d.querySelector('h1').textContent, 'Overview')
  assert.match(d.querySelector('.console-metrics').textContent, /Students1/)
  const toggle = d.querySelector('.console-menu-toggle')
  toggle.click()
  await until(() => toggle.getAttribute('aria-expanded') === 'true')
  const period = d.querySelector('select[aria-label="Report period"]')
  period.value = '7'
  period.dispatchEvent(new d.defaultView.Event('change', { bubbles: true }))
  await until(() => d.querySelector('select[aria-label="Report period"]')?.value === '7')
  await click('View courses')
  assert.match(d.querySelector('.owner-table').textContent, /Biology/)
  await click('People')
  await click('Students')
  assert.match((await until(() => d.querySelector('.owner-table'))).textContent, /Alex/)
  assert.equal(d.querySelector('button[aria-current="page"]').textContent, 'Students')
  assert.equal(toggle.getAttribute('aria-expanded'), 'false')
  await click('Overview')
  await click('Support inbox0 open')
  assert.equal(d.querySelector('h1').textContent, 'Support')
})

test('billing exposes plan catalog and keeps checkout closed until a gateway is configured', async (t) => {
  const { dom } = await setup(t)
  const plans = await (await dom.window.fetch('/api/billing/plans')).json()
  assert.equal(plans.gateway, false)
  assert.deepEqual(
    plans.plans.map((p) => p.id),
    ['free'],
  )
  const response = await dom.window.fetch('/api/billing/checkout', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ plan: 'plus', interval: 'monthly' }),
  })
  assert.equal(response.status, 410)
  assert.match((await response.json()).detail, /Paid plans are currently unavailable/)
})

test('published owner resources render in the student course catalog', async (t) => {
  const { d, dom, click } = await setup(t, { STUDYWELL_ADMIN_IDS: 'ui-test' })
  const data = {
    kind: 'Academic topic',
    title: 'Seed germination',
    institution: 'Test school',
    course: 'Biology',
    level: 'Standard 11',
    subject: 'Biology',
    module: 'Plants',
    body: 'Compare germination rates.',
    answer: '',
    source: '',
    position: 1,
    status: 'Published',
  }
  const response = await dom.window.fetch('/api/community/save-content', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(data),
  })
  assert.equal(response.status, 200)
  await click('Settings')
  await click('Edit institution, branch and account preferences')
  await click('Save profile')
  await until(() => d.querySelector('.catalog-grid'))
  assert.match(d.body.textContent, /Seed germination/)
})

test('exam preparation materials track the selected subject', async (t) => {
  const w = fixture()
  const dom = new JSDOM(await readFile('index.html','utf8'), {
    runScripts:'outside-only', url:'https://studywell.test/#planner', pretendToBeVisual:true,
  })
  t.after(()=>{dom.window.close();w.db.close()})
  dom.window.fetch=w.client('exam-material-test')
  dom.window.scrollTo=()=>{}
  const api=dom.window.fetch
  await api('/api/start',{method:'POST'})
  const profile=await api('/api/community/profile',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({handle:'Alex',role:'student',level:'Undergraduate · Semester 2',
      institution:'K J Somaiya School of Engineering',university:'Somaiya Vidyavihar',course:'Computer Engineering',graduation:2030})})
  assert.equal(profile.status,200)
  const pdf=await readFile('shared/pdfs/sample-0.pdf')
  const bio=await (await api('/api/materials?title=Biology+notes&subject=Biology',{method:'POST',body:pdf})).json()
  const math=await (await api('/api/materials?title=Applied+Mathematics+II&subject=Applied+Mathematics+%E2%80%93+II',{method:'POST',body:pdf})).json()
  dom.window.eval(await readFile('dist/client/assets/app.js','utf8'))
  const doc=dom.window.document
  await until(()=>doc.querySelector('h1'))
  const add=[...doc.querySelectorAll('button')].find(b=>b.textContent.trim()==='Add exam')
  add.click()
  const subject=await until(()=>doc.querySelector('input[list="exam-subjects"]'))
  const material=[...doc.querySelectorAll('select')].find(el=>el.closest('label')?.textContent.includes('Preparation material'))
  const choices=[...doc.querySelectorAll('#exam-subjects option')].map(o=>o.value)
  assert.ok(choices.includes('Applied Mathematics – II'))
  assert.ok(!choices.includes('Biology') && !choices.includes('History'))
  Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value').set.call(subject,'Applied Mathematics – II')
  subject.dispatchEvent(new dom.window.Event('input',{bubbles:true}))
  await until(()=>[...material.options].some(o=>o.value===math.id))
  assert.deepEqual([...material.options].map(o=>o.value),['',math.id])
  material.value=math.id
  material.dispatchEvent(new dom.window.Event('change',{bubbles:true}))
  Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value').set.call(subject,'Biology')
  subject.dispatchEvent(new dom.window.Event('input',{bubbles:true}))
  await until(()=>material.value==='' && [...material.options].some(o=>o.value===bio.id))
  assert.deepEqual([...material.options].map(o=>o.value),['',bio.id])
})

test('BPharm student selects a persistent national scheme and views term-specific units', async (t) => {
  const { d, dom, click } = await setup(t)
  const fetcher = dom.window.fetch
  const data = {
    handle: 'Alex',
    role: 'student',
    institution: 'Somaiya Vidyavihar',
    level: 'Undergraduate · Semester 1',
    course: 'Pharmacy · BPharm',
    graduation: 2029,
  }
  assert.equal(
    (
      await fetcher('/api/community/profile', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(data),
      })
    ).status,
    200,
  )
  await click('Settings')
  await click('Edit institution, branch and account preferences')
  // Reopening the application reads the changed profile from its authenticated backend.
  const fresh = new JSDOM(await readFile('index.html', 'utf8'), {
    runScripts: 'outside-only',
    url: 'https://studywell.test/#syllabuses',
    pretendToBeVisual: true,
  })
  t.after(() => fresh.window.close())
  fresh.window.fetch = fetcher
  fresh.window.scrollTo = () => {}
  fresh.window.eval(await readFile('dist/client/assets/app.js', 'utf8'))
  const doc = fresh.window.document
  const list = await until(() =>
    [...doc.querySelectorAll('select')].find((el) => el.querySelector('option[value="pci-2026"]')),
  )
  list.value = 'pci-2026'
  list.dispatchEvent(new fresh.window.Event('change', { bubbles: true }))
  await until(() => doc.querySelector('.term-subject')?.textContent.includes('Python'))
  await until(() => [...doc.querySelectorAll('button')].some(el => el.textContent.trim() === 'Fetch my syllabus'))
  assert.ok(doc.body.textContent.includes('Semester 1 of 8'))
  assert.ok(doc.querySelector('.term-subject').textContent.includes('Control Structures'))
  assert.equal((await (await fetcher('/api/study/scheme')).json()).scheme, 'pci-2026')
  assert.equal(d.querySelector('a[href="/admin"]'), null)
})
test('practice cards can be hidden and restored and worldwide ranks have a direct Management link', async t => {
  const {d, dom, click} = await setup(t)
  await click('Quiz studio')
  await click('Hide from practice')
  await until(() => d.querySelector('.practice-grid')?.children.length === 0)
  const saved = await (await dom.window.fetch('/api/community')).json()
  assert.equal(saved.hiddenCards.length, 1)
  assert.equal([...d.querySelectorAll('button')].find(el => el.textContent.trim() === 'Start a quiz').disabled, true)
  assert.ok(![...d.querySelectorAll('select option')].some(el => el.textContent === 'Biology'))
  assert.equal((await (await dom.window.fetch('/api/workspace')).json()).material.length, 1)
  d.querySelector('summary').click()
  await click('Restore')
  await until(() => d.querySelector('.practice-card h3')?.textContent === 'Biology')
  assert.ok(d.querySelector('nav[aria-label="Management"] a[href="#leaderboard"]'))
  await click('Leaderboard')
  await until(() => d.querySelector('h1')?.textContent === 'Worldwide leaderboard')
  assert.match(d.body.textContent, /0 XP/)
})

test('gender and accent persist privately and a manual colour choice overrides the profile default', async t => {
  const {d, dom, click} = await setup(t)
  const navigateProfile = async () => {
    await click('My profile')
    await until(() => [...d.querySelectorAll('select')].some(el => el.querySelector('[value="female"]')))
  }
  const choose = (value) => {
    const select = [...d.querySelectorAll('select')].find(el => [...el.options].some(o => o.value === value))
    select.value = value
    select.dispatchEvent(new dom.window.Event('change', {bubbles:true}))
  }
  await navigateProfile()
  choose('female')
  await click('Save profile')
  await until(() => d.documentElement.dataset.accent === 'rose')
  await navigateProfile()
  choose('classic')
  await click('Save profile')
  await until(() => d.documentElement.dataset.accent === 'classic')
  const data = await (await dom.window.fetch('/api/community')).json()
  assert.equal(data.profile.gender, 'female')
  assert.equal(data.profile.accent, 'classic')
})

test('saving short forms immediately resolves both college and awarding university', async t => {
  const {d, dom, click} = await setup(t)
  await click('My profile')
  const level = await until(() => [...d.querySelectorAll('select')].find(el => [...el.options].some(o => o.value === 'Undergraduate')))
  const change = (el,value) => {
    if (el.tagName === 'SELECT') {
      el.value = value
      el.dispatchEvent(new dom.window.Event('change', {bubbles:true}))
    } else {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(el,value)
      el.dispatchEvent(new dom.window.Event('input', {bubbles:true}))
    }
  }
  change(level,'Undergraduate')
  await until(() => d.querySelector('input[placeholder="Type your college or university name"]'))
  change(d.querySelector('input[placeholder="Type your college or university name"]'),'SVV')
  change(d.querySelector('input[placeholder="Type a name or abbreviation"]'),'MU')
  change(d.querySelector('input[list="courses"]'),'EXTC')
  const term = [...d.querySelectorAll('input,select')].find(el => el.closest('label')?.textContent.includes('Current semester'))
  change(term,'3')
  await click('Save profile')
  await until(() => d.querySelector('h1')?.textContent === 'Course syllabuses')
  const {profile} = await (await dom.window.fetch('/api/community')).json()
  assert.equal(profile.university,'University of Mumbai')
  assert.equal(profile.institution,'Somaiya Vidyavihar')
})

test('campus profile opens its official R-2025 first-year subject table', async t => {
  const {dom} = await setup(t)
  const fetcher = dom.window.fetch
  const save = term => fetcher('/api/community/profile', {method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({handle:'Alex', role:'student', level:'Undergraduate · Semester '+term,
      institution:'K J Somaiya School of Engineering', university:'Somaiya Vidyavihar', course:'Computer Engineering', graduation:2030})})
  assert.equal((await save(9)).status,422)
  assert.equal((await save(2)).status,200)
  const page = new JSDOM(await readFile('index.html','utf8'), {
    runScripts:'outside-only',url:'https://studywell.test/#syllabuses',pretendToBeVisual:true,
  })
  t.after(() => page.window.close())
  page.window.fetch = fetcher
  page.window.scrollTo = () => {}
  page.window.eval(await readFile('dist/client/assets/app.js','utf8'))
  const doc = page.window.document
  const title = await until(() => [...doc.querySelectorAll('h2')].find(h => h.textContent.includes('SVU R-2025')))
  assert.match(title.textContent,/Semester 2/)
  const card = title.closest('section')
  assert.equal(card.querySelectorAll('li').length,10)
  assert.ok(card.textContent.includes('Object-Oriented Programming Methodology'))
  assert.ok(!card.textContent.includes('Engineering Physics'))
  assert.ok(card.querySelector('a').href.startsWith('https://kjsce.somaiya.edu/'))
  const current = doc.querySelector('#current-semester-subjects').parentElement
  assert.equal(current.querySelectorAll('li').length,10)
  current.querySelector('button').click()
  const editor = await until(() => doc.querySelector('#semester-subject-editor'))
  assert.equal(editor.value.split('\n').length,10)
  assert.deepEqual((await (await fetcher('/api/community')).json()).subjects,[])
  ;[...doc.querySelectorAll('button')].find(b => b.textContent.trim() === 'Save current-semester subjects').click()
  await until(() => doc.body.textContent.includes('Semester subjects saved.'))
  assert.equal((await (await fetcher('/api/community')).json()).subjects.length,10)

})

test('syllabus search opens the Civil Semester II module in its official PDF', async t => {
  const {dom, click} = await setup(t)
  const profile = {handle:'Alex',level:'Undergraduate · Semester 2',institution:'University of Mumbai',course:'Civil Engineering',graduation:2030}
  const response = await dom.window.fetch('/api/community/profile',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(profile)})
  assert.equal(response.status,200)
  const page = new JSDOM(await readFile('index.html','utf8'), {runScripts:'outside-only',url:'https://studywell.test/#syllabuses',pretendToBeVisual:true})
  t.after(() => page.window.close())
  page.window.fetch=dom.window.fetch
  page.window.scrollTo=()=>{}
  page.window.eval(await readFile('dist/client/assets/app.js','utf8'))
  const d=page.window.document
  const search=await until(()=>d.querySelector('input[placeholder="Search my subjects or topics…"]'))
  const type=value=>{
    Object.getOwnPropertyDescriptor(page.window.HTMLInputElement.prototype,'value').set.call(search,value)
    search.dispatchEvent(new page.window.Event('input',{bubbles:true}))
  }
  type('Gauss-Seidel')
  await until(()=>!d.querySelector('.catalog-grid section'))
  type('Runge-Kutta')
  const summary=await until(()=>d.querySelector('.catalog-grid .term-subject summary'))
  summary.click()
  const detail=summary.parentElement
  assert.ok(detail.open && detail.textContent.includes('BSC201'))
  assert.equal(detail.querySelectorAll('h4').length,6)
  assert.match(detail.querySelectorAll('h4 a')[5].href,/Civil%20Engineering.*#page=69$/)
})

test('IGNOU BTS offers three academic years and saves a reviewed year list', async t => {
  const {dom} = await setup(t)
  const profile = {handle:'Alex', institution:'Indira Gandhi National Open University', course:'BTS', graduation:2030}
  const save = level => dom.window.fetch('/api/community/profile',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...profile, level})})
  assert.equal((await save('Undergraduate · Year 4')).status,422)
  assert.equal((await save('Undergraduate · Semester 2')).status,422)
  assert.equal((await save('Undergraduate · Year 2')).status,200)
  const page = new JSDOM(await readFile('index.html','utf8'),{runScripts:'outside-only',url:'https://studywell.test/#syllabuses',pretendToBeVisual:true})
  t.after(()=>page.window.close())
  page.window.fetch=dom.window.fetch
  page.window.scrollTo=()=>{}
  page.window.eval(await readFile('dist/client/assets/app.js','utf8'))
  const doc=page.window.document
  const title=await until(()=>[...doc.querySelectorAll('h2')].find(h=>h.textContent==='BTS · Year 2 tourism courses'))
  const card=title.closest('section')
  assert.equal(card.querySelectorAll('li').length,2)
  assert.match(card.textContent,/TS-5/)
  assert.ok(!card.textContent.includes('TS-6'))
  card.querySelector('button').click()
  await until(()=>doc.querySelector('#semester-subject-editor'))
  ;[...doc.querySelectorAll('button')].find(b=>b.textContent.trim()==='Save year subjects').click()
  await until(()=>doc.body.textContent.includes('Year subjects saved.'))
  assert.equal((await (await dom.window.fetch('/api/community')).json()).subjects.length,2)
  doc.querySelector('a[href="#profile"]').click()
  const selector=await until(()=>[...doc.querySelectorAll('label')].find(l=>l.textContent.includes('Current academic year'))?.querySelector('select'))
  assert.deepEqual([...selector.options].map(o=>o.value),['','1','2','3'])
})

test('BTS January 2020 reference scopes readings and disputed subjects to the chosen year and edition', async t => {
  const {dom} = await setup(t)
  const fetcher = dom.window.fetch
  for (const year of [1, 3]) {
    const profile = {handle:'Alex', institution:'IGNOU', course:'BTS', level:'Undergraduate · Year '+year, graduation:2030}
    assert.equal((await fetcher('/api/community/profile', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(profile)})).status,200)
    const page = new JSDOM(await readFile('index.html','utf8'), {runScripts:'outside-only',url:'https://studywell.test/#syllabuses',pretendToBeVisual:true})
    t.after(()=>page.window.close())
    page.window.fetch=fetcher
    page.window.scrollTo=()=>{}
    page.window.eval(await readFile('dist/client/assets/app.js','utf8'))
    const doc = page.window.document
    const selector = await until(()=>[...doc.querySelectorAll('label')].find(el=>el.textContent.includes('Curriculum reference'))?.querySelector('select'))
    const card = selector.closest('section')
    assert.equal(selector.value,'')
    assert.ok(!card.textContent.includes('TS-3') && !card.querySelector('details'))
    selector.value='2020-01'
    selector.dispatchEvent(new page.window.Event('change',{bubbles:true}))
    await until(()=>card.querySelector('a[href$="#page=45"]'))
    if(year===3) {
      assert.match(card.textContent,/TS-3 · Management in Tourism/)
      assert.equal(card.querySelector('details'),null)
    } else {
      const links = card.querySelectorAll('details a')
      assert.equal(links.length,3)
      assert.ok(!card.textContent.includes('TS-3'))
      const search = doc.querySelector('input[placeholder="Search my subjects or topics…"]')
      Object.getOwnPropertyDescriptor(page.window.HTMLInputElement.prototype,'value').set.call(search,'Silk Route')
      search.dispatchEvent(new page.window.Event('input',{bubbles:true}))
      await until(()=>card.querySelector('details')?.open && card.querySelectorAll('details a').length===1)
      assert.match(card.querySelector('details a').href,/\/16586$/)
    }
    assert.deepEqual((await (await fetcher('/api/community')).json()).subjects,[])
    selector.value=''
    selector.dispatchEvent(new page.window.Event('change',{bubbles:true}))
    await until(()=>!card.querySelector('a[href$="#page=45"]'))
    assert.ok(!card.textContent.includes('TS-3') && !card.querySelector('details'))
  }
})

test('course syllabus separates current semester one from verified next semester two', async t => {
  const {dom} = await setup(t)
  const fetcher = dom.window.fetch
  const response = await fetcher('/api/community/profile', {method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({handle:'Alex',role:'student',level:'Undergraduate · Semester 1',
      institution:'K J Somaiya School of Engineering',university:'Somaiya Vidyavihar',course:'Computer Engineering',graduation:2030})})
  assert.equal(response.status,200)
  const page = new JSDOM(await readFile('index.html','utf8'), {runScripts:'outside-only',url:'https://studywell.test/#syllabuses',pretendToBeVisual:true})
  t.after(()=>page.window.close())
  page.window.fetch=fetcher
  page.window.scrollTo=()=>{}
  page.window.eval(await readFile('dist/client/assets/app.js','utf8'))
  const doc=page.window.document
  const current=await until(()=>doc.querySelector('#current-semester-subjects'))
  const next=doc.querySelector('#next-semester-subjects')
  assert.match(current.textContent,/Current semester · 1/)
  assert.equal(current.parentElement.querySelectorAll('li').length,11)
  assert.match(next.textContent,/Next semester · 2/)
  assert.equal(next.parentElement.querySelectorAll('li').length,10)
  assert.ok(next.parentElement.textContent.includes('Object-Oriented Programming Methodology'))
})

test('selected semester two shows its indexed subjects and excludes semester one', async t => {
  const {dom} = await setup(t)
  const fetcher = dom.window.fetch
  const response = await fetcher('/api/community/profile', {method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({handle:'Alex',role:'student',level:'Undergraduate · Semester 2',
      institution:'University of Mumbai',course:'Civil Engineering',graduation:2030})})
  assert.equal(response.status,200)
  const page = new JSDOM(await readFile('index.html','utf8'), {runScripts:'outside-only',url:'https://studywell.test/#syllabuses',pretendToBeVisual:true})
  t.after(()=>page.window.close())
  page.window.fetch=fetcher
  page.window.scrollTo=()=>{}
  page.window.eval(await readFile('dist/client/assets/app.js','utf8'))
  const current = await until(()=>page.window.document.querySelector('#current-semester-subjects'))
  const subjects = current.parentElement.textContent
  assert.match(subjects,/Applied Mathematics II/)
  assert.doesNotMatch(subjects,/Applied Mathematics I(?!I)/)
  assert.match(subjects,/Current semester · 2/)
})
