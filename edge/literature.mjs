// Search publisher-supplied metadata. Only the explicit topic goes to Crossref.
export async function literature(topic, context) {
  const { owner, sql, signal } = context
  if (typeof topic !== 'string' || topic.trim().length < 2 || topic.length > 180)
    throw Object.assign(Error('Enter a research topic of 2–180 characters.'), { aiStatus: 422 })
  const now = Math.floor(Date.now() / 1000)
  const recent = await sql(
    "INSERT INTO ai_usage(id,owner,created,provider,model,status) SELECT ?,?,?,'literature','Crossref','search' WHERE (SELECT count(*) FROM ai_usage WHERE owner=? AND provider='literature' AND created>=?)<10",
    crypto.randomUUID(),
    owner,
    now,
    owner,
    now - 60,
  ).run()
  if (!recent.meta.changes)
    throw Object.assign(Error('Please wait a minute before searching again.'), { aiStatus: 429 })
  const url = new URL('https://api.crossref.org/works')
  url.search = new URLSearchParams({
    'query.bibliographic': topic.trim(),
    rows: '5',
    select: 'title,author,DOI,published,container-title,abstract',
  }).toString()
  const clean = (s, max) =>
    typeof s === 'string'
      ? s
          .replace(/<[^>]+>/g, ' ')
          .replace(/&amp;/g, '&')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, max)
      : ''
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController(),
      cancel = () => controller.abort()
    signal?.addEventListener('abort', cancel, { once: true })
    if (signal?.aborted) cancel()
    const timer = setTimeout(cancel, 6500)
    try {
      const r = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
        redirect: 'error',
      })
      if (!r.ok) {
        if (attempt === 0 && [502, 503, 504].includes(r.status)) continue
        throw Error('unavailable')
      }
      const payload = await r.json()
      if (!Array.isArray(payload?.message?.items)) throw Error('Invalid response')
      return payload.message.items
        .filter((w) => /^10\.\d{4,9}\/[^\s]+$/i.test(w.DOI) && w.title?.[0])
        .map((w) => {
          const authors = (w.author || [])
            .slice(0, 3)
            .map((a) => clean(a.family || a.name, 80))
            .filter(Boolean)
          const source = [
            authors.join(', '),
            w.published?.['date-parts']?.[0]?.[0],
            clean(w['container-title']?.[0], 130),
          ]
            .filter(Boolean)
            .join(' · ')
          return {
            id: w.DOI,
            title: clean(w.title[0], 240),
            url: 'https://doi.org/' + w.DOI.split('/').map(encodeURIComponent).join('/'),
            page: null,
            quote: [
              source,
              clean(w.abstract, 1200) || 'The publisher supplied bibliographic metadata only.',
            ]
              .filter(Boolean)
              .join('\n'),
          }
        })
    } catch (e) {
      if (!signal?.aborted && attempt === 0 && e.name === 'TypeError') continue
      throw Object.assign(
        Error('Crossref is unavailable. Try again later or search your uploaded notes.'),
        { aiStatus: 503 },
      )
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', cancel)
    }
  }
}
