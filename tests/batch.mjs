// Exercise the 100-URL boundary with a failed first chunk and a partial last chunk.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'

const exec = promisify(execFile)
const exe = process.env.BP || path.resolve('blood-pilot.exe')
const server = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.end('<p>Row ' + req.url.slice(1) + '</p>')
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
try {
  const base = 'http://127.0.0.1:' + server.address().port + '/'
  const urls = Array.from({ length: 103 }, (_, i) => base + i)
  urls[3] = 'http://127.0.0.1:1/unreachable'
  urls[101] = urls[0]
  fs.mkdirSync('tmp', { recursive: true })
  const file = path.resolve('tmp', 'batch-' + process.pid + '.txt')
  fs.writeFileSync(file, '\uFEFF# ignored\r\n\r\n' + urls.join('\r\n'))
  const result = await exec(exe, ['batch', file, 'scrape', 'p'], { timeout: 120000 }).catch((e) => e)
  const rows = result.stdout
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line))
  assert.equal(result.code, 1, 'failed page must fail the batch')
  assert.equal(rows.length, urls.length, 'a failed chunk must not drop the last chunk')
  assert.deepEqual(
    rows.map((r) => r.url),
    urls,
    'order and duplicates',
  )
  for (const [i, row] of rows.entries()) {
    if (i === 3) assert.equal(row.error.code, 'failed')
    else assert.deepEqual(row.data.items, ['Row ' + urls[i].slice(base.length)])
  }
  console.log('PASS 103 ordered rows including a duplicate and one reported failure')
} finally {
  server.close()
}
