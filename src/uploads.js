import { api } from './data'
export const fileTitle = (file) =>
  file.name
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .slice(0, 120)
export async function uploadMaterial(file, { title, subject, purpose,language='eng' }, progress) {
  const path = '/materials?' + new URLSearchParams({ title, subject, purpose })
  if (/\.(docx|pptx)$/i.test(file.name)) {
    progress('Creating a PDF reading copy from document text…')
    const path = '/ocr/documents.mjs'
    const copy = await (await import(path)).officePdf(file)
    return api('/materials?' + new URLSearchParams({title,subject,purpose}), 'POST', copy)
  }
  if (/\.(png|jpe?g)$/i.test(file.name)) {
    progress('Preparing photo…')
    const url = '/ocr/documents.mjs'
    file = await (await import(url)).photoPdf(file)
  }
  try {
    return await api(path, 'POST', file)
  } catch (error) {
    if (!/selectable text|on-device text recognition/i.test(error.message)) throw error
    progress('Preparing text recognition…')
    const url = '/ocr/recognize.mjs'
    let scanned
    try {
      const { recognizeScan } = await import(url)
      scanned = await recognizeScan(file, progress,language)
    } catch {
      scanned = new Blob([new Uint8Array(4), file], { type: 'application/vnd.studywell.ocr' })
    }
    progress('Saving recognized text…')
    return api(path, 'POST', scanned)
  }
}
