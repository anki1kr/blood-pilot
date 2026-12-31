import { chrome, cdp, sleep } from './support.mjs'
import { spawn } from 'node:child_process'
import http from 'node:http'
import net from 'node:net'
const page = `<!doctype html><title>r</title><button id=b onclick="this.dataset.n=1+ +(this.dataset.n||0)">Go</button><input id=i><button id=k>Keep</button><a href=/next>Next</a><i class=row a=1>r1</i><script>let k=0;addEventListener('pointerdown',e=>e.stopImmediatePropagation(),true);document.getElementById('k').onclick=()=>{k++}</script>`
const srv = http.createServer((q, r) => {
  r.setHeader('content-type', 'text/html')
  r.end(page)
})
await new Promise((r) => srv.listen(0, '127.0.0.1', r))
const url = `http://127.0.0.1:${srv.address().port}/`
const br = await chrome('about:blank')
// a proxy whose links can be cut while the browser lives on
let links = []
const px = net.createServer((a) => {
  const b = net.connect(+br.port, '127.0.0.1')
  links.push(a, b)
  a.pipe(b).pipe(a)
  a.on('error', () => {})
  b.on('error', () => {})
})
await new Promise((r) => px.listen(0, '127.0.0.1', r))
const p = spawn(process.env.BP, ['mcp', String(px.address().port)], { env: br.env })
let buf = '',
  id = 0
const w = {}
p.stdout.on('data', (d) => {
  buf += d
  let i
  while ((i = buf.indexOf('\n')) >= 0) {
    const m = JSON.parse(buf.slice(0, i))
    buf = buf.slice(i + 1)
    w[m.id]?.(m)
  }
})
const rpc = (method, params) =>
  new Promise((r) => {
    w[++id] = r
    p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
  })
const run = async (...steps) => {
  const m = await rpc('tools/call', { name: 'run', arguments: { steps } })
  return m.result?.content?.[0]?.text ?? JSON.stringify(m)
}
let fails = 0
const ok = (n, c, v) => {
  if (!c) fails++
  console.log(c ? 'PASS' : 'FAIL', n, c ? '' : v)
}
try {
  await rpc('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'x', version: '1' },
  })
  const n = () => run({ op: 'eval', expression: "document.querySelector('#b').dataset.n||'0'" })
  await run({ op: 'new', url })
  let v = await run({ op: 'click', selector: '#b' })
  ok('normal click lands once', (await n()) === '1' && !/did not deliver/.test(v), v)
  v = await run({ op: 'viewport', width: 390, height: 844 }, { op: 'click', selector: '#b' })
  ok('phone click lands once', (await n()) === '2' && !/did not deliver/.test(v), v)
  await run({ op: 'viewport' })
  v = await run({ op: 'click', selector: 'text=Next' })
  ok('click that leaves the page: no note', /\/next/.test(v) && !/did not deliver/.test(v), v)
  await run({ op: 'goto', url })
  v = await run({ op: 'scrape', selector: '.row', attribute: 'text' })
  ok('attribute text = text', v === '["r1"]', v)
  v = await run({ op: 'scroll', count: 5 })
  ok('scroll count alone is refused', /needs the selector/.test(v), v)
  v = await run(
    { op: 'use', url: url.replace('http:', 'https:') },
    { op: 'eval', expression: 'document.title' },
  )
  ok('use ignores http/https', /r$/.test(v), v)
  const c = await cdp(br.ws)
  const tg = (await c.call('Target.getTargets')).targetInfos.find((t) => t.url === url)
  const { sessionId } = await c.call('Target.attachToTarget', { targetId: tg.targetId, flatten: true })
  await c.call('Input.setIgnoreInputEvents', { ignore: true }, sessionId)
  v = await run({ op: 'click', selector: '#b' })
  ok(
    'swallowed click still done once, and said',
    (await n()) === '1' && /did not deliver/.test(v),
    v + ' n=' + (await n()),
  )
  v = await run({ op: 'fill', selector: '#i', value: 'hello' })
  ok(
    'swallowed fill',
    (await run({ op: 'eval', expression: "document.querySelector('#i').value" })) === 'hello',
    v,
  )
  await c.call('Input.setIgnoreInputEvents', { ignore: false }, sessionId)
  const wait = run({ op: 'wait', selector: '.never' })
  await sleep(1500)
  links.forEach((l) => l.destroy())
  links = []
  v = await wait
  ok('cut link is reported', /connection lost/.test(v), v)
  v = await run({ op: 'eval', expression: 'location.href' })
  ok('next call is back on the same tab', v === url, v)
  v = await run({ op: 'close' })
  ok('and still owns it', !/did not open/.test(v), v)
  c.ws.close()
} finally {
  p.stdin.end()
  br.proc.kill()
  links.forEach((l) => l.destroy())
  px.close()
  srv.close()
  console.log(fails, 'failing')
  if (fails) process.exitCode = 1
}
