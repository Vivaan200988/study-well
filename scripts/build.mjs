import { build } from 'esbuild'
import { mkdir, copyFile, cp, readFile, writeFile } from 'node:fs/promises'
const out = 'dist/client'
await mkdir(out + '/assets', { recursive: true })
await cp('public', out, { recursive: true })
await cp('node_modules/katex/dist/fonts', out + '/assets/fonts', {recursive:true})
await copyFile('node_modules/katex/dist/katex.min.css', out+'/assets/katex.css')
await copyFile('index.html', out + '/index.html')
await copyFile(
  'node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2',
  out + '/assets/dm-sans.woff2',
)
await copyFile(
  'node_modules/@fontsource/dm-serif-display/files/dm-serif-display-latin-400-normal.woff2',
  out + '/assets/dm-serif.woff2',
)
await build({
  entryPoints: ['src/app.jsx'],
  bundle: true,
  minify: true,
  outdir: out + '/assets',
  entryNames: 'app',
  external: ['/assets/*'],
  target: 'es2020',
  define: { 'process.env.NODE_ENV': '"production"' },
  legalComments: 'eof',
})
await build({entryPoints:['src/offline-pack.js'],bundle:true,minify:true,format:'esm',target:'es2020',outfile:out+'/assets/offline-pack.mjs'})
for (const [src, dest] of [
  ['pdfjs-dist/build/pdf.worker.min.mjs', 'pdf-worker.mjs'],
  ['tesseract.js/dist/worker.min.js', 'worker.js'],
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'core.js'],
]) {
  await copyFile('node_modules/' + src, out + '/ocr/' + dest)
}
await build({
  entryPoints: ['src/ocr.js'],
  outfile: out + '/ocr/recognize.mjs',
  minify: true,
  bundle: true,
  format: 'esm',
  target: 'es2022',
})
await build({
  entryPoints:['src/rich-answer.jsx'],outfile:out+'/assets/rich-answer.mjs',
  minify:true,bundle:true,format:'esm',target:'es2020',define:{'process.env.NODE_ENV':'"production"'}
})
await build({entryPoints:['src/presentation.js'],loader:{'.pptx':'binary'},outfile:out+'/assets/presentation.mjs',bundle:true,minify:true,platform:'browser',format:'esm',target:'es2020'})
console.log('Built React production assets.')
await build({
  entryPoints: ['src/documents.js'],
  outfile: out + '/ocr/documents.mjs',
  minify: true,
  bundle: true,
  format: 'esm',
  target: 'es2020',
})
await import('./build-edge.mjs')
