import { zipSync, strToU8 } from 'fflate'
const escapeHtml = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
export async function makePack(chosen) {
  const files = {},
    items = []
  for (const [index, m] of chosen.entries()) {
    const r = await fetch('/api/materials/' + encodeURIComponent(m.id) + '/file', {
      credentials: 'same-origin',
    })
    if (!r.ok) throw Error('Unable to download ' + m.title + '. Try again.')
    const name = 'reading-' + (index + 1) + '.pdf'
    files[name] = new Uint8Array(await r.arrayBuffer())
    const topics = (m.topics || [])
      .slice(0, 12)
      .map((t) => '<li>Explain ' + escapeHtml(t) + ' from memory, then check the reading.</li>')
      .join('')
    items.push(
      '<section><label><input type="checkbox" value="' +
        escapeHtml(m.id) +
        '"> Reviewed </label><a href="' +
        name +
        '">' +
        escapeHtml(m.title) +
        '</a><ul>' +
        topics +
        '</ul></section>',
    )
  }
  files['index.html'] = strToU8(
    '<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Studywell offline readings</title><style>body{font:18px system-ui;max-width:54rem;margin:auto;padding:2rem}section{padding:1rem;border-bottom:1px solid}button{padding:.7rem}</style><h1>Offline study pack</h1><p>After studying, tick the readings you completed. Save progress and import it in Studywell.</p>' +
      items.join('') +
      '<button id="save">Save progress</button><script>document.getElementById("save").onclick=()=>{const data={format:"studywell-offline-1",materials:Array.from(document.querySelectorAll("input:checked"),n=>n.value)};const a=document.createElement("a");const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:"application/json"}));a.href=url;a.download="studywell-progress.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}</script>',
  )
  const blob = new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' }),
    url = URL.createObjectURL(blob),
    a = document.createElement('a')
  a.href = url
  a.download = 'Studywell-offline-pack.zip'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
