import test from 'node:test'
import assert from 'node:assert/strict'
import { coursesByLevel, educationLevel, educationLevels } from '../src/education.js'

test('catalog labels map to the profile education levels', () => {
  assert.equal(educationLevel('Class XI · 2026–27'), 'Standard 11')
  assert.equal(
    educationLevel('B.E. Electronics and Telecommunication Engineering · Semester III'),
    'Undergraduate',
  )
  assert.equal(educationLevel('GCSE'), 'Secondary school')
  assert.ok(educationLevels.includes(educationLevel('Postgraduate · 2026')))
})

test('course choices are separated by education level', () => {
  assert.ok(coursesByLevel.Undergraduate.includes('Computer Science and Engineering'))
  assert.ok(!coursesByLevel.Undergraduate.includes('Science · PCM'))
  assert.ok(coursesByLevel['Standard 11'].includes('Science · PCM'))
  assert.ok(!coursesByLevel['Standard 11'].includes('Master of Business Administration'))
})

import catalog from '../shared/catalog.json' with { type: 'json' }
import { profileSubjects, discoveryRecord } from '../src/education.js'
import { directory, searchDirectory, discover } from '../edge/discover.mjs'
test('student sees only their stream and standard or their branch and semester', () => {
  const cbse = {
    institution: catalog[0].institution,
    course: 'Science · PCB',
    level: 'Standard 12',
  }
  assert.deepEqual(
    profileSubjects(catalog, cbse).map((c) => c.course),
    ['Physics', 'Chemistry', 'Biology'],
  )
  assert.ok(profileSubjects(catalog, cbse).every((c) => c.level.startsWith('Class XII')))
  const mu = {
    institution: 'University of Mumbai',
    course: 'EXTC',
    level: 'Undergraduate · Semester 3',
  }
  assert.equal(profileSubjects(catalog, mu).length, 4)
  assert.deepEqual(profileSubjects(catalog, { ...mu, level: 'Undergraduate' }), [])
  assert.deepEqual(profileSubjects(catalog, { ...mu, course: 'Civil Engineering' }), [])
})

test('Mumbai University IT profile receives only its tagged Semester I syllabus record', () => {
  const it = profileSubjects(catalog, {
    institution:'VJTI', university:'University of Mumbai',
    course:'Information Technology', level:'Undergraduate · Semester I',
  })
  assert.equal(it.length, 1)
  assert.equal(it[0].branch, 'Information Technology')
  assert.match(it[0].url, /Information%20Technology/)
  assert.ok(it[0].topics.includes('C Programming'))
})
test('directory accepts reordered college names and fetches only a matching semester link', async (t) => {
  const institution = directory('Mumbai University').find((x) => x.name === 'University of Mumbai')
  assert.ok(institution)
  const rec = discoveryRecord(institution, {
    course: 'Civil Engineering',
    level: 'Undergraduate · Semester 3',
  })
  const home = 'https://' + institution.host + '/'
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (String(url) === home)
      return new Response(
        '<a href="/wrong">Civil engineering syllabus semester IV</a><a href="/also-wrong">Mechanical engineering syllabus semester III</a><a href="/retired">Civil engineering syllabus sem III</a><a href="/correct">Civil engineering syllabus sem III</a>',
      )
    if (String(url) === home + 'retired') return new Response('', { status: 404 })
    assert.equal(String(url), home + 'correct')
    return new Response('%PDF-test')
  })
  const response = await discover(
    rec.id,
    rec.course,
    (_, msg) => {
      throw Error(msg)
    },
    rec.period,
  )
  assert.equal(response.headers.get('X-Studywell-Source'), home + 'correct')
})

test('directory resolves common institution short forms to the canonical record', () => {
  const result = directory('SVV').find((x) => x.name === 'Somaiya Vidyavihar')
  assert.ok(result)
  assert.equal(result.host, 'somaiya.edu')
})
test('affiliated first-year students see their branch syllabus and semester subjects', () => {
  const p = {
    institution: 'Affiliated college',
    university: 'University of Mumbai',
    course: 'Civil Engineering',
    level: 'Undergraduate · Semester 1',
  }
  const [one] = profileSubjects(catalog, p),
    [two] = profileSubjects(catalog, { ...p, level: 'Undergraduate · Semester 2' })
  assert.equal(one.branch, 'Civil Engineering')
  assert.ok(one.topics.includes('Applied Mathematics I'))
  assert.ok(two.topics.includes('Applied Mathematics II'))
  assert.ok(!one.topics.includes('Applied Mathematics II'))
})

import { extractQuestions, paperReport } from '../src/papers.js'
test('frequency reports count distinct source papers and preserve source years', () => {
  const questions = extractQuestions(
    'Q1. Define electrical resistance. [2 marks]\nQ2. Calculate voltage across the load.',
  )
  assert.equal(questions.length, 2)
  const rows = paperReport([
    { id: 'a', title: 'Spring', year: '2024', questions: [...questions, questions[0]] },
    { id: 'b', title: 'Winter', year: '2025', questions: ['Define electrical resistance?'] },
  ])
  assert.deepEqual(
    rows[0].papers.map((p) => p.year),
    ['2024', '2025'],
  )
})
test('directory ranks known aliases before partial matches and rejects punctuation-only searches', () => {
  assert.equal(directory('MU')[0].name, 'University of Mumbai')
  assert.equal(directory('SVV')[0].name, 'Somaiya Vidyavihar')
  assert.equal(directory('ignou')[0].name, 'Indira Gandhi National Open University')
  assert.deepEqual(directory('---'), [])
  assert.deepEqual(directory('不存在的高校'), [])
})
test('discovery recovers from an unreachable bare institution host using its official www host', async t => {
  const school = directory('SVV')[0]
  t.mock.method(globalThis, 'fetch', async input => {
    const url = new URL(input)
    if (url.host === 'somaiya.edu') throw Error('unreachable')
    assert.equal(url.host,'www.somaiya.edu')
    if (url.pathname === '/') return new Response('<a href="/doc.pdf">BPharm syllabus Semester I</a>')
    assert.equal(url.pathname,'/doc.pdf')
    return new Response('%PDF-test')
  })
  const res = await discover(school.id, 'BPharm', (status,message) => {throw Error(status+' '+message)}, 'Semester 1')
  assert.equal(res.headers.get('X-Studywell-Source'),'https://www.somaiya.edu/doc.pdf')
})

import { campusCurriculum } from '../shared/campus-curriculum.js'
import { termCount } from '../src/curriculum.js'
test('KJSSE R-2025 subjects follow the campus, degree, scheme and semester', () => {
  const profile = { institution: directory('KJSCE')[0].name, university: 'Somaiya Vidyavihar', level: 'Undergraduate · Semester 2', course: 'B.Tech Computer Engineering' }
  assert.equal(directory('KJSSE')[0].host, 'kjsce.somaiya.edu')
  assert.equal(directory('Somaiya Vidyavihar University')[0].name, profile.university)
  const ref = campusCurriculum(profile)
  assert.equal(ref.scheme,'SVU R-2025')
  assert.equal(termCount(profile),8)
  assert.deepEqual(Object.keys(ref.subjects),['1','2'])
  assert.deepEqual(Object.values(ref.subjects).map(list => list.length),[11,10])
  assert.ok(ref.subjects[1].includes('Engineering Physics'))
  assert.ok(!ref.subjects[2].includes('Engineering Physics'))
  assert.ok(ref.subjects[2].includes('Sports'))
  for (const override of [{institution:'K J Somaiya Institute of Technology'}, {institution:'Somaiya Vidyavihar'}, {university:'A different university'}, {course:'Electronics and Computer Engineering'}, {level:'Postgraduate · Year 1'}])
    assert.equal(campusCurriculum({...profile,...override}),null)
})

import { catalogMatches, catalogOutline } from '../src/catalog-outlines.js'

test('MU first-year mathematics uses branch-specific PDF page numbers and term-specific search', () => {
  const expected = {
    'Computer Engineering': [[19,19,19,20,20,20],[68,68,68,68,68,69]],
    'Civil Engineering': [[19,19,19,19,20,20],[68,68,68,68,69,69]],
    'Electronics and Telecommunication Engineering': [[18,18,18,19,19,19],[67,67,68,68,68,68]],
  }
  for (const [course, terms] of Object.entries(expected)) {
    for (const [i, pages] of terms.entries()) {
      const profile = {institution:'Affiliated college',university:'University of Mumbai',course,level:'Undergraduate · Semester '+(i+1)}
      const rows = profileSubjects(catalog,profile).filter(r => r.moduleGuides?.some(g => ['BSC101','BSC201'].includes(g.code)))
      assert.equal(rows.length,1)
      const subject = catalogOutline(rows[0]).find(s => s.code === (i ? 'BSC201' : 'BSC101'))
      assert.equal(subject.code, i ? 'BSC201' : 'BSC101')
      assert.deepEqual(subject.units.map(u => u.page),pages)
      assert.equal(catalogMatches(rows[0],'  runge-KUTTA '),Boolean(i))
      assert.equal(catalogMatches(rows[0],'Gauss-Seidel'),!i)
    }
  }
  assert.equal(catalog.filter(row => row.moduleGuides?.some(g => g.code === 'BSC101' || g.code === 'BSC201')).length,6)
  assert.deepEqual(catalogOutline({}),[])
})

test('Applied Physics modules match the verified Mumbai Semester I branch PDFs', () => {
  const physics = catalog.filter(record => catalogOutline(record).some(s => s.code === 'BSC102'))
  assert.equal(physics.length, 28)
  assert.equal(new Set(physics.map(record => record.url.split('#')[0])).size, 28)
  for (const record of physics) {
    assert.match(record.level, /Semester I · revised NEP 2024–25/)
    const subject = catalogOutline(record).find(s => s.code === 'BSC102')
    assert.equal(subject.units.length, 6)
    assert.ok(subject.units.every(unit => Number.isInteger(unit.page) && unit.page > 0))
    assert.equal(catalogMatches(record,'qubit'),true)
  }
  const guides = (course, term) => profileSubjects(catalog, {
    institution:'University of Mumbai',course,level:'Undergraduate · Semester '+term,
  }).flatMap(catalogOutline)
  assert.deepEqual(guides('Computer Engineering',1).map(s => s.code),['BSC101','BSC102'])
  assert.deepEqual(guides('Computer Engineering',1)[1].units.map(u => u.page),[23,24,24,24,24,25])
  assert.deepEqual(guides('Information Technology',1)[0].units.map(u => u.page),[24,24,24,25,25,25])
  assert.ok(!guides('Computer Science and Design',1).length)
  assert.deepEqual(guides('Civil Engineering',2).map(s => s.code),['BSC201'])
})

import { annualProgramme } from '../shared/annual-programme.js'
import { parseOutline } from '../src/curriculum.js'

test('annual profiles, semester profiles and the IGNOU BTS reference stay scoped', () => {
  const profile = {institution:'Indira Gandhi National Open University',course:'BTS',level:'Undergraduate · Year 2'}
  assert.equal(annualProgramme(profile).periods,3)
  for (const override of [{course:'BATS'},{course:'BFTTM'},{university:'Different University'},{level:'Postgraduate · Year 2'}])
    assert.equal(annualProgramme({...profile,...override}), undefined)
  const rows = ['Year 1','Year 2','Semester 2'].map(period => ({
    institution:profile.institution,course:'BTS',level:'Undergraduate · '+period,
  }))
  assert.deepEqual(profileSubjects(rows,profile), [rows[1]])
  assert.deepEqual(profileSubjects(rows,{...profile, level:'Undergraduate · Semester 2'}),[rows[2]])
  assert.equal(educationLevel('Diploma · Year 2'), 'Diploma')
})

test('saved syllabuses handle annual, nested semester and unscoped subject headings', () => {
  const text = ['Subject: Introduction','First Year','Subject: First-year paper','Semester I','Subject: Autumn','Year II','Semester III','Subject: Fieldwork','Unit I - Methods','Survey design','Semester IV','Subject: Practice','3rd Year','Subject: Project'].join('\n')
  const subjects=(period,type) => parseOutline(text,period,type).subjects.map(row => row.name)
  assert.deepEqual(subjects(2,'Year'),['Fieldwork','Practice'])
  assert.deepEqual(subjects(3,'Semester'),['Fieldwork'])
  assert.deepEqual(subjects(3,'Year'),['Project'])
  assert.deepEqual(subjects(2,'Semester'),[])
  assert.equal(parseOutline('Academic Year 2024-25\nSubject: Biology', 2, 'Year').scoped,false)
  assert.equal(parseOutline('Subject: Biology',2,'Year').subjects[0].name,'Biology')
})

test('Mumbai institute abbreviations resolve to canonical directory records', async () => {
  const {directory} = await import('../edge/discover.mjs')
  assert.deepEqual(directory('KJSIT').map(({name,host})=>[name,host]), [['K J Somaiya Institute of Technology','kjsit.somaiya.edu.in']])
  assert.deepEqual(directory('VJTI').map(({name,host})=>[name,host]), [['Veermata Jijabai Technological Institute','vjti.ac.in']])
})

test('global directory fallback returns ROR education records with official HTTPS websites', async t => {
  const record = {
    id: 'https://ror.org/03yrm5c26',
    names: [{lang:'en',types:['label','ror_display'],value:'Nairobi Experimental University XX'}],
    types: ['education'],
    locations: [{geonames_details:{country_name:'Kenya'}}],
    links: [{type:'website',value:'https://example.ac.ke'}],
  }
  const invalid = {...record,id:'https://ror.org/04abc1234',links:[{type:'website',value:'https://127.0.0.1'}]}
  t.mock.method(globalThis, 'fetch', async input => {
    assert.match(String(input), /^https:\/\/api\.ror\.org\/v2\/organizations\?query=/)
    return Response.json({items:[record,invalid]})
  })
  const rows = await searchDirectory('Nairobi Experimental University XX')
  assert.deepEqual(rows.map(({id,name,country,host,directorySource})=>({id,name,country,host,directorySource})), [{
    id:'ror-03yrm5c26',name:'Nairobi Experimental University XX',country:'Kenya',host:'example.ac.ke',directorySource:'ROR',
  }])
})

test('course page with an embedded semester curriculum is saved when it has no syllabus link', async t => {
  const institution = directory('KJSIT')[0]
  const rec = discoveryRecord(institution, {
    course: 'Computer Engineering',
    level: 'Undergraduate · Semester 1',
  })
  const home = 'https://' + institution.host + '/'
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(String(url), home)
    return new Response('<h1>Bachelor of Technology Computer Engineering</h1><h2>Curriculum</h2><table><tr><th>Semester I</th><th>Semester II</th></tr><tr><td>Engineering Mathematics-I</td><td>Engineering Mathematics-II</td></tr></table>')
  })
  const response = await discover(rec.id, rec.course, (_, message) => { throw Error(message) }, rec.period)
  const result = await response.json()
  assert.equal(result.source, home)
  assert.match(result.text, /Engineering Mathematics-I/)
  assert.match(result.text, /Semester II/)
})

test('VJTI first-year Computer Engineering returns its official syllabus PDF directly', async t => {
  const rec = discoveryRecord(directory('VJTI')[0], {
    course: 'Computer Engineering',
    level: 'Undergraduate · Semester 1',
  })
  const url = 'https://vjti.ac.in/wp-content/uploads/2024/05/New-FY-BTech-CE-IT-Syllabus-Semester-I-II_Jan_16_2024.pdf'
  t.mock.method(globalThis, 'fetch', async input => {
    assert.equal(String(input), url)
    const response = new Response('%PDF-verified curriculum', {headers:{'Content-Type':'application/pdf'}})
    Object.defineProperty(response, 'url', {value:url})
    return response
  })
  const response = await discover(rec.id, rec.course, (_, message) => {throw Error(message)}, rec.period)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('X-Studywell-Source'), url)
  assert.equal(await response.text(), '%PDF-verified curriculum')
})

test('KJSIT course-page fallback saves the official semester curriculum instead of retrying discovery', async t => {
  const rec = discoveryRecord(directory('KJSIT')[0], {
    course: 'Computer Engineering',
    level: 'Undergraduate · Semester 1',
  })
  const url = 'https://kjsit.somaiya.edu.in/en/programme/computer-engineering/'
  t.mock.method(globalThis, 'fetch', async input => {
    assert.equal(String(input), url)
    const response = new Response('<h1>Bachelor of Technology Computer Engineering</h1><h2>Curriculum</h2><table><tr><th>Semester I</th><th>Semester II</th></tr><tr><td>Engineering Mathematics-I</td><td>Engineering Mathematics-II</td></tr></table>')
    Object.defineProperty(response, 'url', {value:url})
    return response
  })
  const response = await discover(rec.id, rec.course, (_, message) => {throw Error(message)}, rec.period)
  const result = await response.json()
  assert.equal(result.source, url)
  assert.match(result.text, /Engineering Mathematics-I/)
  assert.match(result.text, /Semester II/)
})

test('generic official curriculum pages can be found from a college sitemap', async t => {
  const institution = directory('Aalto University')[0]
  const rec = discoveryRecord(institution, {course:'Computer Engineering',level:'Undergraduate · Semester 1'})
  const home='https://'+institution.host+'/'
  const page='https://'+institution.host+'/studies/computer-engineering-curriculum'
  t.mock.method(globalThis,'fetch',async input=>{
    const url=String(input)
    if(url===home+'robots.txt')return new Response('User-agent: *\nSitemap: https://'+institution.host+'/course-index.xml')
    if(url==='https://'+institution.host+'/course-index.xml')return new Response('<urlset><url><loc>'+page+'</loc></url></urlset>')
    if(url===home)return new Response('<h1>Aalto University</h1>')
    assert.equal(url,page)
    return new Response('<h1>Computer Engineering curriculum</h1><table><tr><th>Semester I</th></tr><tr><td>Engineering Mathematics, Linear Algebra and Differential Equations</td></tr></table>')
  })
  const result=await (await discover(rec.id,rec.course,(_,message)=>{throw Error(message)},rec.period)).json()
  assert.equal(result.source,page)
  assert.match(result.text,/Mathematics/)
})
