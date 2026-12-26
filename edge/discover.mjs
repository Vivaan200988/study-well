import institutions from '../shared/institutions.json' with { type: 'json' }
import campus from '../shared/somaiya-computer-engineering.json' with { type: 'json' }
const courseWords = value => value.toLowerCase().replace(/\b(?:b[.\s-]*pharm(?:acy)?|bachelor of pharmacy)\b/g,'bpharm').replace(/\b(?:pharmacy\s*·\s*bpharm)\b/g,'bpharm')
const academic = /academ|syllab|curricul|course|program|department|facult|catalog|module/i
const syllabus = /syllab|curricul|course outline|course description|module descriptor/i
const aliases = {
  'k j somaiya institute of technology': ['kjsit'],
  'veermata jijabai technological institute': ['vjti'],
  [campus.institution.toLowerCase()]: campus.collegeAliases.map(name => name.toLowerCase()),
  'indira gandhi national open university': ['ignou'],
  'somaiya vidyavihar': ['svv', 'somaiya', 'somaiya vidyavihar university'],
  'sardar patel university': ['spu'],
  'university of mumbai': ['uom', 'mu', 'mumbai university'],
}
const key = value => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()
const acronym = value => key(value).split(/\s+/).filter(w => !['and', 'of', 'the', 'in', 'at', 'for', 'university', 'college'].includes(w)).map(w => w[0]).join('')
const ignore = new Set([
  'bachelor',
  'master',
  'science',
  'degree',
  'university',
  'course',
  'standard',
  'diploma',
  'engineering',
  'the',
  'and',
  'for',
  'with',
])
const directoryIndex = institutions.map(([name, country, host], id) => {
  const normalized = key(name)
  return { id, name, country, host, normalized, acronym: acronym(name), aliases: aliases[normalized] || [] }
})
export function directory(q) {
  const query = key(q)
  if (query.length < 2) return []
  const terms = query.split(' ')
  const compact = terms.join('')
  const matches = []
  for (const row of directoryIndex) {
    const rank = row.normalized === query ? 0 : row.aliases.includes(query) || row.aliases.includes(compact) ? 1
      : row.acronym === compact ? 2 : terms.every(term => row.normalized.includes(term)) ? 3 : 4
    if (rank < 4) matches.push({id: row.id, name: row.name, country: row.country, host: row.host, acronym: row.acronym, rank})
  }
  return matches.sort((a,b) => a.rank - b.rank || a.name.localeCompare(b.name)).slice(0,24)
}
const rorCache = new Map()
const validRorId = value => /^ror-[0-9a-z]{9}$/.test(String(value))
function officialHost(record) {
  const link = (record.links || []).find(item => item.type === 'website' && typeof item.value === 'string')
  if (!link) return ''
  try {
    const u = new URL(link.value)
    const hostname = u.hostname.toLowerCase().replace(/\.$/, '')
    if (u.protocol !== 'https:' || u.username || u.password || u.port || hostname.length > 253 || !hostname.includes('.') || /^(?:localhost|.*\.(?:localhost|local|internal)|\d{1,3}(?:\.\d{1,3}){3})$/.test(hostname)) return ''
    return hostname
  } catch { return '' }
}
function rorRows(items, query) {
  const compact = key(query).replaceAll(' ', '')
  return items.filter(item => item.types?.includes('education')).map(item => {
    const name = item.names?.find(n => n.types?.includes('ror_display'))?.value || item.names?.find(n => n.types?.includes('label'))?.value
    const host = officialHost(item)
    const country = item.locations?.[0]?.geonames_details?.country_name || ''
    if (!name || !host) return null
    const normalized = key(name)
    const itemAliases = (item.names || []).filter(n => n.types?.includes('acronym') || n.types?.includes('alias')).map(n => key(n.value))
    const acronymMatch = acronym(name) === compact || itemAliases.some(alias => alias.replaceAll(' ', '') === compact)
    const terms = key(query).split(' ')
    const rank = normalized === key(query) ? 0 : acronymMatch ? 1 : terms.every(term => normalized.includes(term)) ? 2 : 3
    return {id:'ror-' + item.id.split('/').pop(), name, country, host, acronym:acronym(name), rank, directorySource:'ROR'}
  }).filter(Boolean).sort((a,b) => a.rank-b.rank || a.name.localeCompare(b.name)).slice(0,12)
}
export async function searchDirectory(q) {
  const query = String(q || '').trim().slice(0,150)
  if (key(query).length < 2) return []
  const local = directory(query)
  if (local.length >= 12 || local[0]?.rank <= 2) return local
  const cacheKey = key(query)
  const cached = rorCache.get(cacheKey)
  if (cached && cached.until > Date.now()) return [...local, ...cached.rows].sort((a,b) => a.rank-b.rank || a.name.localeCompare(b.name)).slice(0,24)
  try {
    const response = await fetch('https://api.ror.org/v2/organizations?query=' + encodeURIComponent(query), {
      headers:{Accept:'application/json'}, signal:AbortSignal.timeout(3500),
    })
    if (!response.ok) return local
    const payload = await response.json()
    const rows = rorRows(payload.items || [], query).filter(row => !local.some(item => key(item.name) === key(row.name)))
    rorCache.set(cacheKey,{rows,until:Date.now()+10*60*1000})
    if (rorCache.size > 500) rorCache.delete(rorCache.keys().next().value)
    return [...local,...rows].sort((a,b) => a.rank-b.rank || a.name.localeCompare(b.name)).slice(0,24)
  } catch { return local }
}
async function institutionFor(id) {
  if (/^\d+$/.test(String(id))) return institutions[Number(id)]
  if (!validRorId(id)) return null
  const cached = rorCache.get(id)
  if (cached?.record && cached.until > Date.now()) return cached.record
  try {
    const response = await fetch('https://api.ror.org/v2/organizations/' + id.slice(4), {headers:{Accept:'application/json'},signal:AbortSignal.timeout(3500)})
    if (!response.ok) return null
    const record = await response.json()
    const host = officialHost(record)
    const name = record.names?.find(n => n.types?.includes('ror_display'))?.value || record.names?.find(n => n.types?.includes('label'))?.value
    const country = record.locations?.[0]?.geonames_details?.country_name || ''
    if (!record.types?.includes('education') || !host || !name || record.id.split('/').pop() !== id.slice(4)) return null
    const entry = [name,country,host]
    rorCache.set(id,{record:entry,until:Date.now()+60*60*1000})
    return entry
  } catch { return null }
}
export async function discover(id, course, fail, period = '') {
  const entry = await institutionFor(id)
  if (!entry || course.length > 120 || !course.trim())
    fail(422, 'Choose an institution and enter a course.')
  if (period && !/^(Semester (?:[1-9]|1[0-2])|Year (?:[1-9]|1[0-9]|20)|Standard 1[12])$/.test(period))
    fail(422, 'Invalid academic period.')
  const number = Number(period.split(' ')[1])
  const numeral = ['', 'i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii'][
    number
  ]
  const prefix = period.startsWith('Semester')
    ? 'sem(?:ester)?'
    : period.startsWith('Year') ? 'year' : '(?:class|grade|std|standard|year)'
  const periodPattern = new RegExp(
    '\\b' + prefix + '[.\\s:-]*(?:' + number + '|' + numeral + ')\\b',
    'i',
  )
  const tokens = courseWords(course)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 1 && !ignore.has(word))
  const institutionCourseSources = {
    'kjsit.somaiya.edu.in': [{
      match: /computer engineering|computer science and engineering|computer engineering and information technology/i,
      url: 'https://kjsit.somaiya.edu.in/en/programme/computer-engineering/',
    }],
    'vjti.ac.in': [{
      match: /computer engineering(?: and information technology)?|information technology/i,
      url: 'https://vjti.ac.in/wp-content/uploads/2024/05/New-FY-BTech-CE-IT-Syllabus-Semester-I-II_Jan_16_2024.pdf',
      semesters: [1, 2],
    }],
  }
  const canonicalHost = entry[2].replace(/^www\./, '').toLowerCase()
  const curated = (institutionCourseSources[canonicalHost] || []).find(item =>
    item.match.test(course) && (!period.startsWith('Semester') || !item.semesters || item.semesters.includes(number)))
  if (curated) {
    try {
      const response = await fetch(curated.url, {redirect:'follow', signal:AbortSignal.timeout(12000)})
      if (response.ok && response.url.startsWith('https://') && new URL(response.url).hostname.endsWith(canonicalHost)) {
        const body = await response.blob()
        if (body.size <= 8 * 1024 ** 2 && (await body.slice(0,5).text()) === '%PDF-')
          return new Response(body,{headers:{'Content-Type':'application/pdf','X-Studywell-Source':encodeURI(response.url)}})
        if (body.size <= 2 * 1024 ** 2) {
          const page = await body.text()
          const title = courseWords((page.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||'').replace(/<[^>]+>/g,' '))
          if (tokens.every(token=>title.includes(token)) && /<table\b/i.test(page)) {
            const text=page.replace(/<(script|style|nav|footer|header)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<\/(?:p|li|h[1-6]|tr|div)>|<br\s*\/?>/gi,'\n').replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/[^\S\n]+/g,' ').trim().slice(0,25000)
            if(text.length>80)return Response.json({source:response.url,text})
          }
        }
      }
    } catch {}
  }
  const domain = entry[2].replace(/^www\./, ''),
    home = 'https://' + entry[2] + '/'
  const allowed = (u) =>
    u.protocol === 'https:' &&
    [domain, 'www.' + domain].includes(u.hostname) &&
    !u.port &&
    !u.username &&
    !u.password
  const signal = AbortSignal.timeout(14000)
  const fetchPage = async (path, limit) => {
    let u = new URL(path)
    for (let i = 0; i < 3; i++) {
      if (!allowed(u)) throw Error()
      const r = await fetch(u, { redirect: 'manual', signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]) })
      if ([301, 302, 303, 307, 308].includes(r.status)) {
        u = new URL(r.headers.get('location'), u)
        continue
      }
      if (!r.ok || Number(r.headers.get('content-length')) > limit) throw Error()
      const reader = r.body.getReader(),
        parts = []
      let n = 0
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        n += value.length
        if (n > limit) {
          await reader.cancel()
          throw Error()
        }
        parts.push(value)
      }
      return { blob: new Blob(parts), url: u.href }
    }
    throw Error()
  }
  const discoverSitemapPages = async () => {
    const candidates = []
    const maps = []
    try {
      const {blob} = await fetchPage('https://' + entry[2] + '/robots.txt', 256 * 1024)
      const robots = await blob.text()
      maps.push(...[...robots.matchAll(/^sitemap:\s*(\S+)/gim)].map(match => match[1]).filter(value => {
        try { return allowed(new URL(value)) } catch { return false }
      }))
    } catch {}
    maps.push('https://' + entry[2] + '/sitemap.xml', 'https://' + entry[2] + '/sitemap_index.xml')
    for (const sitemap of [...new Set(maps)].slice(0, 5)) {
      try {
        const {blob} = await fetchPage(sitemap, 2 * 1024 ** 2)
        const xml = await blob.text()
        const locations = [...xml.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/gi)]
          .map(match => match[1].trim().replaceAll('&amp;', '&'))
          .filter(value => { try { return allowed(new URL(value)) } catch { return false } })
        if (/<sitemapindex\b/i.test(xml)) {
          for (const child of locations.slice(0, 3)) {
            try {
              const childMap = await fetchPage(child, 2 * 1024 ** 2)
              locations.push(...[...await childMap.blob.text().then(text => text.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/gi))].map(match => match[1].trim()))
            } catch {}
          }
        }
        candidates.push(...locations.map(value => ({url:value,label:key(new URL(value).pathname.replace(/[-_/]/g,' '))})))
        if(candidates.length) break
      } catch {}
    }
    const relevant = candidates.filter(item =>
      tokens.some(token=>item.label.includes(token)) &&
      /syllab|curricul|academ|course|program|branch|department/i.test(item.label)
    )
    return relevant.slice(0, 24).map(item=>item.url)
  }
  try {
    const sitemapPages = await discoverSitemapPages()
    const queue = [...new Set([home, ...sitemapPages])],
      visited = new Set()
    let reached = false
    for (let i = 0; i < 12 && queue.length; i++) {
      const page = queue.shift()
      if (visited.has(page)) continue
      visited.add(page)
      let content
      try {
        content = await fetchPage(page, 900000)
      } catch {
        if (page === home) {
          const alternate = 'https://' + (new URL(home).hostname === domain ? 'www.' + domain : domain) + '/'
          queue.unshift(alternate)
        } else if (!reached) throw Error('unreachable')
        continue
      }
      reached = true
      const { blob, url } = content
      const html = await blob.text(), links = []
      const heading=courseWords((html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||'').replace(/<[^>]+>/g,' '))
      const pageLabel = key(url.split('?')[0].split('/').filter(Boolean).slice(-1)[0]?.replace(/[-_]/g, ' ') || '')
      const coursePage = tokens.length > 0 && (tokens.every(word => heading.includes(word)) || tokens.every(word => pageLabel.includes(word)))
      if (coursePage && /<table\b/i.test(html) && /semester\s+(?:i{1,3}|iv|v?i{0,3}|[1-8])\b/i.test(html) &&
          /curricul(?:um|a)|syllabus/i.test(html)) {
        const text = html
          .replace(/<(script|style|nav|footer|header)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
          .replace(/<\/(?:p|li|h[1-6]|tr|div)>|<br\s*\/?>/gi, '\n')
          .replace(/<[^>]+>/g, ' ')
          .replace(/&nbsp;|&#160;/gi, ' ')
          .replace(/&amp;/gi, '&')
          .replace(/[^\S\n]+/g, ' ')
          .trim()
          .slice(0, 25000)
        if (text.length > 80) return Response.json({ source: url, text })
      }
      for (const a of html.matchAll(
        /<a\b[^>]*?\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
      )) {
        let href
        try {
          href = new URL(a[1].replaceAll('&amp;', '&'), url)
          href.hash = ''
        } catch {
          continue
        }
        if (!allowed(href) || visited.has(href.href)) continue
        const label = courseWords(
          a[2].replace(/<[^>]+>/g, ' ') +
          ' ' +
          href.pathname.replace(/[-_/]/g, ' ')
        )
        if (!academic.test(label) && !tokens.some((w) => label.includes(w))) continue
        const hits = tokens.filter((w) => label.includes(w)).length
        links.push({
          href: href.href,
          score: hits * 5 + (syllabus.test(label) ? 2 : 0),
          match:
            ((hits>0 && hits===tokens.length)||coursePage) &&
            (!period || periodPattern.test(label)) &&
            syllabus.test(label),
        })
      }
      links.sort((a, b) => b.score - a.score)
      for (const match of links.filter((l) => l.match).slice(0, 4)) {
        let source
        try {
          source = await fetchPage(match.href, 8 * 1024 ** 2)
        } catch {
          continue
        }
        if ((await source.blob.slice(0, 5).text()) === '%PDF-')
          return new Response(source.blob, {
            headers: {
              'Content-Type': 'application/pdf',
              'X-Studywell-Source': encodeURI(source.url),
            },
          })
        const text = (await source.blob.text())
          .replace(/<(script|style|nav|footer|header)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
          .replace(/<\/(?:p|li|h[1-6]|tr|div)>|<br\s*\/?>/gi,'\n')
          .replace(/<[^>]+>/g, ' ')
          .replace(/[^\S\n]+/g, ' ')
          .trim()
          .slice(0, 25000)
        if (text.length > 80) return Response.json({ source: source.url, text })
      }
      queue.push(
        ...links
          .filter((l) => !l.href.endsWith('.pdf') && !queue.includes(l.href))
          .slice(0, 4)
          .map((l) => l.href),
      )
    }
  } catch {
    fail(
      502,
      'The institution website could not be reached. Try again later or open its official website.',
    )
  }
  fail(
    404,
    'No matching syllabus could be retrieved from the official website. Upload your syllabus or use the official source link.',
  )
}
