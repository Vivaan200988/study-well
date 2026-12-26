export {officePdf, readingCopy} from './office.js'
import { PDFDocument, StandardFonts } from 'pdf-lib'
export async function photoPdf(file) {
  const pdf = await PDFDocument.create(),
    bytes = await file.arrayBuffer()
  const image = /\.png$/i.test(file.name) ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes)
  const ratio = Math.min(1, 1000 / Math.max(image.width, image.height)),
    width = image.width * ratio,
    height = image.height * ratio
  const page = pdf.addPage([width, height])
  page.drawImage(image, { x: 0, y: 0, width, height })
  return new Blob([await pdf.save()], { type: 'application/pdf' })
}
export async function notesPdf(text) {
  const doc = await PDFDocument.create(),
    font = await doc.embedFont(StandardFonts.Helvetica)
  let page = doc.addPage(),
    y = 780,
    line = ''
  const write = () => {
    if (y < 45) {
      page = doc.addPage()
      y = 780
    }
    page.drawText(line, { x: 42, y, font, size: 11 })
    y -= 16
    line = ''
  }
  for (const paragraph of text.split(/\n+/)) {
    for (const token of paragraph
      .replaceAll('²', '^2')
      .replaceAll('×', ' x ')
      .replaceAll('–', '-')
      .replaceAll('·', ' / ')
      .replace(/[^\x20-\x7E]/g, ' ')
      .split(/\s+/)) {
      if (font.widthOfTextAtSize(line + ' ' + token, 11) > 500) write()
      line += (line ? ' ' : '') + token
    }
    write()
  }
  return new Blob([await doc.save()], { type: 'application/pdf' })
}
export async function extractSection(blob, start, end) {
  const source = await PDFDocument.load(await blob.arrayBuffer())
  if (start < 1 || start > source.getPageCount()) return blob
  const target = await PDFDocument.create()
  const count = Math.max(1, Math.min((end || start + 6) - start, source.getPageCount() - start + 1))
  for (const page of await target.copyPages(
    source,
    Array.from({ length: count }, (_, i) => start - 1 + i),
  ))
    target.addPage(page)
  return new Blob([await target.save()], { type: 'application/pdf' })
}
