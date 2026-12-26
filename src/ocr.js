import { createWorker } from 'tesseract.js'
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
export async function recognizeScan(file, progress, language="eng") {
  GlobalWorkerOptions.workerSrc = '/ocr/pdf-worker.mjs'
  const pdf = await getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
  }).promise
  let worker,
    text = ''
  try {
    const lang=['hin','mar','tam','guj'].includes(language)?[language,'eng']:['eng']
    worker = await createWorker(lang, 1, {
      workerPath: '/ocr/worker.js',
      workerBlobURL: false,
      corePath: '/ocr/core.js',
      langPath: location.origin + '/ocr',
    })
    for (let i = 1; i <= pdf.numPages; i++) {
      progress('Reading page ' + i + ' of ' + pdf.numPages + '…')
      const page = await pdf.getPage(i),
        base = page.getViewport({ scale: 1 })
      const layer=(await page.getTextContent()).items.map(it=>it.str||'').join(' ').trim()
      if(layer.length>=30){
        text+=(i>1?'\f':'')+layer.replaceAll('\f',' ')
        page.cleanup()
        if(text.length>180000)throw Error('Split this document into smaller PDFs.')
        continue
      }
      const viewport = page.getViewport({
        scale: Math.min(2.5, 2100 / Math.max(base.width, base.height)),
      })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      try {
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise
        text += (i > 1 ? '\f' : '') + (await worker.recognize(canvas)).data.text.replaceAll('\f',' ')
        if (text.length > 180000) throw new Error('Split this document into smaller PDFs.')
      } finally {
        canvas.width = canvas.height = 0
        page.cleanup()
      }
    }
    const encoded = new TextEncoder().encode(text),
      size = new ArrayBuffer(4)
    new DataView(size).setUint32(0, encoded.length)
    return new Blob([size, encoded, file], { type: 'application/vnd.studywell.ocr' })
  } finally {
    await worker?.terminate()
    await pdf.destroy()
  }
}
export async function previewPage(file, number, canvas) {
  GlobalWorkerOptions.workerSrc = '/ocr/pdf-worker.mjs'
  const pdf = await getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
  }).promise
  try {
    const page = await pdf.getPage(number),
      first = page.getViewport({ scale: 1 }),
      viewport = page.getViewport({ scale: Math.min(1.7, 1000 / first.width, 1600 / first.height) })
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise
  } finally {
    await pdf.destroy()
  }
}
