import catalog from '../shared/catalog.json' with { type: 'json' }
export async function syllabus(index, fail) {
  const entry = catalog[index]
  if (!entry) fail(404, 'Course source not found.')
  let url = new URL(entry.url)
  url.hash = ''
  try {
    let res
    for (let i = 0; i < 3; i++) {
      res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(12000) })
      if (![301, 302, 303, 307, 308].includes(res.status)) break
      const next = new URL(res.headers.get('location'), url)
      if (next.origin !== url.origin) throw Error()
      url = next
    }
    if (!res.ok) throw Error()
    const cap = 8 * 1024 * 1024
    if (Number(res.headers.get('content-length')) > cap) throw Error()
    const reader = res.body.getReader(),
      chunks = []
    let size = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.length
      if (size > cap) {
        await reader.cancel()
        throw Error()
      }
      chunks.push(value)
    }
    const blob = new Blob(chunks)
    if ((await blob.slice(0, 5).text()) === '%PDF-')
      return new Response(blob, {
        headers: { 'Content-Type': 'application/pdf', 'Cache-Control': 'private, no-store' },
      })
    const html = await blob.text()
    if (!res.headers.get('content-type')?.includes('html')) throw Error()
    const main = html.match(/<main\b[^>]*>([\s\S]+?)<\/main>/i)?.[1] || html
    const text = main
      .replace(/<(script|style|nav|footer|header)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 25000)
    if (text.length < 80) throw Error()
    return Response.json({ text })
  } catch {
    fail(502, 'Official source is temporarily unavailable or too large.')
  }
}
