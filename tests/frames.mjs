// frames from other sites, drag, and waiting for the page's own requests
import http from 'node:http'
import { chrome, mcp, sleep } from './support.mjs'
const serve = (f) =>
  new Promise((r) => {
    const s = http.createServer((q, a) => {
      const o = f(q)
      setTimeout(() => {
        a.setHeader('content-type', 'text/html')
        a.end(o[0])
      }, o[1] || 0)
    })
    s.listen(0, '127.0.0.1', () => r(s))
  })
const inner = (extra) =>
  `<!doctype html><title>Pay</title><h3>Pay box</h3><label>Coupon <input id=c></label> <select id=s aria-label=Bank><option>SBI</option><option>HDFC</option></select> <button id=b>Apply</button><p id=o></p>${extra}<script>b.onclick=()=>setTimeout(()=>o.textContent='got '+c.value+' '+s.value,40)</script>`
const other = await serve((q) => [
  q.url === '/deep'
    ? '<button id=d onclick="this.textContent=\'deep done\'">Deep button</button>'
    : inner(
        q.url === '/nest'
          ? `<iframe src="/deep" width=200 height=60></iframe><iframe src="http://127.0.0.1:${other.address().port}/deep" width=200 height=60></iframe>`
          : '',
      ),
])
const op = other.address().port
const main = await serve((q) =>
  q.url === '/slow'
    ? ['Slow answer 42', 600]
    : [
        `<!doctype html><title>Host</title><h1>Host page</h1><button id=go onclick="fetch('/slow').then(r=>r.text()).then(t=>res.textContent=t)">Load</button><p id=res></p>
<div style="height:900px">tall</div><iframe src="http://localhost:${op}/nest" width=420 height=300 style="border:3px solid;padding:7px"></iframe><iframe src="http://127.0.0.1:${op}/pay" width=420 height=160></iframe>
<h2>Board</h2><div id=z style="display:flex;gap:20px"><div id=card style="cursor:grab;width:80px;height:40px;background:#cde">Card one</div><div id=done style="width:120px;height:60px;background:#dec">Done zone</div></div><p id=dr></p>
<div draggable=true id=h1 style="width:80px">Html card</div><div id=h2 style="width:120px;height:40px;background:#eee">Html zone</div><p id=hr></p>
<script>let on=0,moves=0;card.onpointerdown=()=>{on=1;moves=0};addEventListener('pointermove',()=>on&&moves++);addEventListener('pointerup',e=>{if(on&&moves>3&&document.elementFromPoint(e.clientX,e.clientY)===done)dr.textContent='card moved';on=0});
h1.ondragstart=e=>e.dataTransfer.setData('text','payload');h2.ondragover=e=>e.preventDefault();h2.ondrop=e=>hr.textContent='dropped '+e.dataTransfer.getData('text')</script>`,
      ],
)
const url = `http://127.0.0.1:${main.address().port}/`
const br = await chrome('about:blank')
const s = await mcp(process.env.BP, ['mcp', 'brave'], br.env)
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
  console.log(ok ? 'PASS' : 'FAIL', name.padEnd(52), ok ? '' : JSON.stringify(String(got)).slice(0, 700))
}
const refs = (v, re) => [...v.matchAll(re)].map((m) => m[1])
try {
  let v = await run({ op: 'new', url })
  if (process.env.SHOW) console.log(v)
  check('both frames are read', (v.match(/### Pay box/g) || []).length === 2, v)
  check('a frame inside a frame is read', (v.match(/Deep button/g) || []).length === 2, v)
  const all = refs(v, /(@e\d+)/g)
  check(
    'no ref is used twice',
    new Set(all.filter((r) => !v.includes('frame ' + r))).size ===
      all.filter((r) => !v.includes('frame ' + r)).length,
    all.join(),
  )
  const c = refs(v, /(@e\d+) input "Coupon"/g),
    b = refs(v, /(@e\d+) button "Apply"/g),
    k = refs(v, /(@e\d+) select "Bank"/g),
    d = refs(v, /(@e\d+) button "Deep button"/g)
  for (const [i, name] of [
    [0, 'other site'],
    [1, 'other port'],
  ]) {
    let r = await run(
      { op: 'fill', selector: c[i], value: 'SAVE' + i },
      { op: 'select', selector: k[i], value: 'HDFC' },
      { op: 'click', selector: b[i] },
    )
    check(`fill, select and click in a frame (${name})`, r.includes(`got SAVE${i} HDFC`), r)
  }
  for (const [i, name] of [
    [0, 'same process'],
    [1, 'other process'],
  ]) {
    const r = await run({ op: 'click', selector: d[i], fast: true })
    check(`click two frames deep (${name})`, r.includes('deep done'), r)
    v = r
  }
  let r = await run({ op: 'snapshot', selector: refs(v, /\[frame (@e\d+): [^\]]*\/pay/g)[0] })
  check('snapshot of one frame by its ref', r.includes('Pay box') && !r.includes('Host page'), r)
  r = await run({ op: 'snapshot', find: 'pay box' })
  check('find looks inside frames', r.includes('Pay box') && !r.includes('Done zone'), r)
  let t = Date.now()
  r = await run({ op: 'click', selector: '#go', fast: true })
  check(
    'reply waits for the request a click started',
    r.includes('Slow answer 42') && Date.now() - t < 1500,
    Date.now() - t + ' ' + r,
  )
  r = await run({ op: 'drag', selector: '#card', to: '#done' })
  check('pointer drag', r.includes('card moved'), r)
  r = await run({ op: 'drag', selector: 'text=Html card', to: 'text=Html zone', fast: true })
  check('HTML drag and drop', r.includes('dropped payload'), r)
  check(
    'draggable items are listed',
    /@e\d+ draggable "Card one"/.test(r) && /@e\d+ draggable "Html card"/.test(r),
    r,
  )
  r = await run({ op: 'click', selector: '#nope', timeout: 200 })
  check('a failed step also shows the page', /matches nothing/.test(r) && r.includes('Host page'), r)
  r = await run(
    { op: 'goto', url: `http://localhost:${op}/pay` },
    { op: 'click', selector: c[0], timeout: 200 },
  )
  check('a frame ref from the last page is refused', r.startsWith('ERR') && /Stale|reloaded/.test(r), r)
  r = await run({ op: 'snapshot' })
  check('the session still works afterwards', r.includes('Pay box'), r)
} finally {
  s.p.stdin.end()
  await sleep(200)
  br.proc.kill()
  main.close()
  other.close()
  console.log(fails + ' failing')
  if (fails) process.exitCode = 1
}
