import { build } from 'esbuild'
import { mkdir, readdir, readFile, copyFile, rm } from 'node:fs/promises'
import path from 'node:path'
const files = {}
const types = {
  '.gz': 'application/octet-stream',
  '.mjs': 'text/javascript',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
  '.woff':'font/woff',
  '.ttf':'font/ttf',
  '.woff2': 'font/woff2',
}
async function assets(dir, prefix) {
  for (const f of await readdir(dir, { withFileTypes: true })) {
    const local = path.join(dir, f.name),
      key = prefix + '/' + f.name
    if (f.isDirectory()) await assets(local, key)
    else
      files[key] = {
        type: types[path.extname(f.name)],
        base64: (await readFile(local)).toString('base64'),
      }
  }
}
await assets('dist/client', '')
await assets('shared/pdfs', '/samples')
await mkdir('dist/server', { recursive: true })
await mkdir('dist/.openai', { recursive: true })
// A hosted deployment manifest is local to its operator.
try { await copyFile('.openai/hosting.json', 'dist/.openai/hosting.json') } catch (error) { if (error.code !== 'ENOENT') throw error }
// Sites reads hosted migrations from the deployment archive's top-level
// drizzle directory. Do not leave a misleading nested dist/drizzle copy.
await rm('dist/drizzle', { recursive: true, force: true })
await build({
  entryPoints: ['edge/worker.mjs'],
  format: 'esm',
  platform: 'neutral',
  conditions: ['worker', 'browser', 'import'],
  bundle: true,
  target: 'es2022',
  minify: true,
  outfile: 'dist/server/index.js',
  external: ['node:*', '@napi-rs/canvas'],
  plugins: [
    {
      name: 'embed-client',
      setup(b) {
        b.onResolve({ filter: /^studywell:assets$/ }, () => ({
          path: 'assets',
          namespace: 'virtual',
        }))
        b.onLoad({ filter: /.*/, namespace: 'virtual' }, () => ({
          contents: 'export default ' + JSON.stringify(files),
          loader: 'js',
        }))
      },
    },
  ],
})
console.log('Built hosted Worker, SQLite migrations, and embedded assets.')
