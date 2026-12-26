// Read only the required XML parts. The unpacker enforces actual emitted sizes.
import { Unzip, UnzipInflate } from 'fflate'
import { PDFDocument } from 'pdf-lib'
export function officeSections(
  bytes,
  kind,
  parse = (xml) => new DOMParser().parseFromString(xml, 'application/xml'),
) {
  const files = new Map(),
    decoder = new TextDecoder(),
    max = 3 * 1024 * 1024
  let total = 0,
    count = 0,
    error
  const zip = new Unzip((file) => {
    if (++count > 2500) throw Error('This document has too many parts.')
    if (
      !(kind === 'docx'
        ? file.name === 'word/document.xml'
        : /^ppt\/slides\/slide[1-9]\d*\.xml$/.test(file.name))
    )
      return
    if (files.has(file.name) || file.originalSize > max || files.size >= 150)
      throw Error('This document exceeds the text import limit.')
    const chunks = []
    file.ondata = (err, chunk, final) => {
      if (err) throw err
      total += chunk.length
      if (total > max) {
        error = Error('This document exceeds the text import limit.')
        throw error
      }
      chunks.push(chunk)
      if (final) {
        const joined = new Uint8Array(chunks.reduce((v, c) => v + c.length, 0))
        let off = 0
        for (const c of chunks) {
          joined.set(c, off)
          off += c.length
        }
        files.set(file.name, decoder.decode(joined))
      }
    }
    file.start()
  })
  zip.register(UnzipInflate)
  for (let i = 0; i < bytes.length; i += 512) {
    zip.push(bytes.subarray(i, i + 512), i + 512 >= bytes.length)
    if (error) throw error
  }
  let chars = 0
  const sections = [...files]
    .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
    .map(([, xml]) => {
      if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error('Unsupported document XML.')
      const dom = parse(xml)
      if (dom.getElementsByTagName('parsererror').length)
        throw Error('This document XML could not be read.')
      const paragraphs = Array.from(dom.getElementsByTagNameNS('*', 'p'))
      const text = paragraphs
        .map((p) => Array.from(p.getElementsByTagNameNS('*', 't'), (t) => t.textContent).join(''))
        .join('\n')
        .trim()
      chars += text.length
      if (chars > 150000) throw Error('Split this document into smaller files.')
      return text
    })
  if (!sections.some(Boolean))
    throw Error(
      'No readable Office text was found. Export the original as a PDF to study scanned pages or diagrams.',
    )
  return sections
}
export async function officePdf(file) {
  const sections = officeSections(
    new Uint8Array(await file.arrayBuffer()),
    file.name.toLowerCase().endsWith('.docx') ? 'docx' : 'pptx',
  )
  return readingCopy(sections, true)
}
export async function readingCopy(sections, includeText = false) {
  const pdf = await PDFDocument.create(),
    pageText = []
  const canvas = document.createElement('canvas')
  canvas.width = 850
  canvas.height = 1100
  const ctx = canvas.getContext('2d')
  ctx.font = '19px sans-serif'
  async function render(lines) {
    if (pageText.length >= 150) throw Error('Split the document into smaller files.')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, 850, 1100)
    ctx.fillStyle = '#18251b'
    lines.forEach((line, i) => ctx.fillText(line, 40, 50 + 27 * i, 770))
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8))
    const img = await pdf.embedJpg(await blob.arrayBuffer()),
      p = pdf.addPage([612, 792])
    p.drawImage(img, { x: 0, y: 0, width: 612, height: 792 })
    pageText.push(lines.join('\n'))
  }
  for (const section of sections) {
    let lines = []
    for (const para of section.split('\n')) {
      let line = ''
      for (const word of para.split(/\s+/)) {
        if (line && ctx.measureText(line + ' ' + word).width > 770) {
          lines.push(line)
          line = ''
        }
        line += (line ? ' ' : '') + word
      }
      lines.push(line)
    }
    for (let i = 0; i < lines.length; i += 37) await render(lines.slice(i, i + 37))
  }
  const raw = await pdf.save()
  if (raw.length > 24 * 1024 * 1024)
    throw Error('This PDF reading copy exceeds 24 MB. Split the original.')
  if (!includeText) return new Blob([raw], { type: 'application/pdf' })
  const encoded = new TextEncoder().encode(pageText.join('\f')),
    prefix = new Uint8Array(4)
  new DataView(prefix.buffer).setUint32(0, encoded.length)
  return new Blob([prefix, encoded, raw], { type: 'application/vnd.studywell.ocr' })
}
