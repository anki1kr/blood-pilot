// upload, find, wait text, truncation, stale refs across pages, close safety, the CLI paths
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { chrome, mcp, sleep, run as sh, DIR } from './support.mjs'
const exe = process.env.BP
const long =
  '<h1>Long</h1>' +
  Array.from({ length: 1500 }, (_, i) => `<p>Line number ${i} of the long page</p>`).join('')
const srv = http.createServer((q, r) => {
  r.setHeader('content-type', 'text/html; charset=utf-8')
  r.end(
    q.url === '/long'
      ? long
      : q.url === '/b'
        ? '<button onclick="document.title=1">Other</button>'
        : `<title>Up</title><input type=file id=f onchange="o.textContent='got '+this.files[0].name"><p id=o></p><button id=late onclick="setTimeout(()=>o.textContent='arrived later',800)">Load</button><a href=/b>Next page</a><form><input id=q name=q></form>`,
  )
})
await new Promise((r) => srv.listen(0, '127.0.0.1', r))
const url = `http://127.0.0.1:${srv.address().port}/`
const br = await chrome('about:blank')
const s = await mcp(exe, ['mcp', br.port], br.env)
const run = async (...steps) => {
  try {
    return await s.call('run', { steps })
  } catch (e) {
    return 'ERR ' + e.message
  }
}
let fails = 0
const check = (name, ok, got) => {
  if (!ok) fails++
  console.log(ok ? 'PASS' : 'FAIL', name.padEnd(46), ok ? '' : JSON.stringify(String(got)).slice(0, 200))
}
try {
  const file = path.join(DIR, 'up.txt')
  fs.writeFileSync(file, 'x')
  let v = await run({ op: 'active' })
  check('use/active replies with the page', v.includes('—'), v)
  v = await run({ op: 'new', url })
  const ref = v.match(/(@e\d+) "Next page"/)?.[1]
  let r = await run({ op: 'upload', selector: '#f', path: file })
  check('upload sets a file', r.includes('got up.txt'), r)
  r = await run(
    { op: 'click', selector: '#late', fast: true },
    { op: 'wait', text: 'arrived later' },
    { op: 'snapshot' },
  )
  check('wait for text that arrives later', r.includes('arrived later'), r)
  r = await run({ op: 'click', selector: ref, fast: true })
  check('following a link replies with the next page', r.includes('button "Other"'), r)
  r = await run({ op: 'click', selector: ref, fast: true })
  check('a ref from the previous page is refused', r.startsWith('ERR') && r.includes('Stale'), r)
  r = await run({ op: 'back' })
  check('back replies with the page', r.includes('Next page'), r)
  r = await run({ op: 'goto', url: url + 'long' })
  check('long page is capped', r.length < 13000 && r.includes('more lines'), r.length)
  r = await run({ op: 'snapshot', find: 'number 1400 ' })
  check('find returns only matching lines', r.includes('number 1400 ') && r.length < 600, r)
  r = await run({ op: 'snapshot', from: 1400 })
  check('from pages through', r.includes('number 1499'), r.slice(-200))
  r = await run({ op: 'close' }, { op: 'snapshot' })
  check('close with nothing left says so', r.includes('No current tab'), r)
  r = await run({ op: 'active' }, { op: 'close' })
  check('close refuses a tab it did not open', r.includes('did not open'), r)
  const cli = await sh(exe, ['snapshot', url], { env: br.env, ms: 60000 })
  check('CLI snapshot URL shows text and refs', /@e\d+ input|@e\d+ file/.test(cli), cli)
  const plan = path.join(DIR, 'plan.json')
  fs.writeFileSync(
    plan,
    JSON.stringify([
      { op: 'new', url },
      { op: 'fill', selector: '#q', value: 'shoes', fast: true },
      { op: 'press', key: 'Enter' },
      { op: 'wait', ms: 600 },
      { op: 'eval', expression: 'location.search' },
    ]),
  )
  const viaRun = await sh(exe, ['run', plan], { env: br.env, ms: 60000 })
  check('CLI run: Enter submits', viaRun.includes('q=shoes'), viaRun)
  const viaTask = await sh(exe, ['task', br.port, plan], { env: br.env, ms: 60000 })
  check('CLI task PORT: Enter submits', viaTask.includes('q=shoes'), viaTask)
} finally {
  s.p.stdin.end()
  await sleep(200)
  br.proc.kill()
  srv.close()
  console.log(fails + ' failing')
  if (fails) process.exitCode = 1
}
