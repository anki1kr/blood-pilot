// behaviour probes for things real sites do; prints PASS/FAIL per probe
import http from 'node:http'
import { chrome, mcp, sleep } from './support.mjs'
const exe = process.env.BP
const page = `<!doctype html><meta charset=utf-8><title>Probe</title>
<h1>Probe</h1><label>Size <select id=size><option>Choose</option><option>Small</option><option>Large</option></select></label>
<p>Secret word is mango.</p>
<form id=f onsubmit="event.preventDefault();out.textContent='entered '+q.value"><input id=q aria-label=Search></form><p id=out></p>
<div style="cursor:pointer" id=tab>Billing</div>
<button id=del onclick="document.title=confirm('Delete it?')?'deleted':'kept'">Delete</button>
<a href="/two" target=_blank id=pop>Open report</a>
<div contenteditable=true id=ed aria-label=Comment></div>
<input type=date id=d aria-label=When><input type=number id=num aria-label=Qty><input type=password id=pw aria-label=Password value=hunter2>
<div style="position:relative;height:40px"><button id=half style="height:40px;width:120px" onclick="out.textContent='half clicked'">Half hidden</button><div id=bar style="position:absolute;left:0;top:6px;width:200px;height:34px;background:#eee">footer</div></div><p class=row>one</p><p class=row>two</p><div id=host></div><iframe id=fr srcdoc="<button onclick='this.textContent=1+1+&quot; framed&quot;'>In frame</button>"></iframe>
<script>host.attachShadow({mode:'open'}).innerHTML='<button onclick="this.textContent=\\'shadow done\\'">Shadow button</button>';tab.onclick=()=>out.textContent='billing open'</script>`
const srv = http.createServer((q, r) => {
  r.setHeader('content-type', 'text/html')
  r.end(q.url === '/two' ? '<title>Report</title><p>Report code R-77</p>' : page)
})
await new Promise((r) => srv.listen(0, '127.0.0.1', r))
const url = `http://127.0.0.1:${srv.address().port}/`
const br = await chrome('about:blank')
const s = await mcp(exe, ['mcp', 'brave'], br.env)
const run = async (...steps) => {
  try {
    return await s.call('run', { steps })
  } catch (e) {
    return 'ERR ' + e.message
  }
}
const ev = (e) => run({ op: 'eval', expression: e })
let fails = 0
const check = (name, ok, got) => {
  if (!ok) fails++
  console.log(ok ? 'PASS' : 'FAIL', name.padEnd(46), ok ? '' : JSON.stringify(String(got)).slice(0, 150))
}
const ref = (view, re) => view.match(re)?.[1] ?? '@e999'
try {
  let v = await run({ op: 'new', url })
  check('opening a page returns the page', v.includes('Secret word is mango'), v)
  v = await run({ op: 'snapshot' })
  check('snapshot shows page text', v.includes('Secret word is mango'), v)
  check('snapshot shows dropdown options', v.includes('Small') && v.includes('Large'), v)
  check('snapshot never shows a password', !v.includes('hunter2'), v)
  check('snapshot lists a pointer-only div', /@e\d+[^\n]*Billing/.test(v), v)
  check('snapshot lists a shadow DOM button', /@e\d+[^\n]*Shadow button/.test(v), v)
  check('snapshot lists a button inside a frame', /@e\d+[^\n]*In frame/.test(v), v)
  let r = await run(
    { op: 'click', selector: ref(v, /(@e\d+)[^\n]*?Shadow button/), fast: true },
    { op: 'snapshot' },
  )
  check('click inside shadow DOM', r.includes('shadow done'), r)
  r = await run({ op: 'click', selector: ref(v, /(@e\d+)[^\n]*?In frame/), fast: true }, { op: 'snapshot' })
  check('click inside a same-origin frame', r.includes('2 framed'), r)
  r = await run(
    { op: 'fill', selector: '#q', value: 'shoes', fast: true },
    { op: 'press', key: 'Enter' },
    { op: 'eval', expression: 'out.textContent' },
  )
  check('press Enter submits a form', r.includes('entered shoes'), r)
  await run({ op: 'fill', selector: '#ed', value: 'hello rich', fast: true })
  r = await ev('ed.textContent')
  check('fill a contenteditable box', r === 'hello rich', r)
  await run({ op: 'fill', selector: '#d', value: '2026-12-30', fast: true })
  r = await ev('d.value')
  check('fill a date input', r === '2026-12-30', r)
  await run({ op: 'fill', selector: '#num', value: '42', fast: true })
  r = await ev('num.value')
  check('fill a number input', r === '42', r)
  let t = Date.now()
  r = await run({ op: 'click', selector: '#del', fast: true })
  check(
    'confirm() does not hang the call',
    Date.now() - t < 5000 && /dialog/i.test(r),
    r + ` ${Date.now() - t}ms`,
  )
  r = await ev('document.title')
  check('confirm() is dismissed by default', r.includes('kept'), r)
  await run({ op: 'click', selector: '#del', fast: true, dialog: 'accept' })
  r = await ev('document.title')
  check('confirm() accepted when asked', r.includes('deleted'), r)
  r = await run({ op: 'click', selector: 'div', fast: true })
  check('ambiguous selector names the matches', /@e\d+/.test(r), r)
  check('errors carry no JS stack', !r.includes('<anonymous>'), r)
  r = await run({ op: 'click', selector: '#pop', fast: true })
  check('a link that opens a new tab is followed', r.includes('R-77'), r)
  r = await run({ op: 'close' })
  check('close shuts the tab we opened', !r.startsWith('ERR'), r)
  r = await run({ op: 'click', selector: '#half', fast: true }, { op: 'eval', expression: 'out.textContent' })
  check('a partly covered button is clicked where visible', r.includes('half clicked'), r)
  r = await run({ op: 'wait', selector: '.row', timeout: 2000 }, { op: 'eval', expression: '1+1' })
  check('wait accepts several matches', !r.startsWith('ERR'), r)
  await run({ op: 'eval', expression: "bar.style.top='0';bar.style.height='40px';1" })
  r = await run({ op: 'click', selector: '#half', fast: true })
  check('a fully covered button is still refused', /covered by/.test(r), r)
  await run({
    op: 'eval',
    expression:
      "bar.remove();half.onclick=()=>out.textContent='by text';for(let i=0;i<60;i++)document.body.insertAdjacentHTML('beforeend','<p>'+'filler words '.repeat(80)+'needle '+i+' '+'more words '.repeat(80)+'</p>');document.body.insertAdjacentHTML('beforeend','<button class=dup style=display:none>A</button><button class=dup style=display:none>B</button>');1",
  })
  r = await run(
    { op: 'click', selector: 'text=Half hidden', fast: true },
    { op: 'eval', expression: 'out.textContent' },
  )
  check('text=Label selects by the visible words', r.includes('by text'), r)
  r = await run({ op: 'snapshot', find: 'needle' })
  check(
    'find keeps long pages short',
    r.length < 4600 && r.includes('needle 0') && /from:\d+/.test(r),
    r.length + ' ' + r.slice(-120),
  )
  let t0 = Date.now()
  r = await run({ op: 'click', selector: '.dup', fast: true })
  check(
    'two hidden matches: says hidden, not their refs',
    /is hidden/.test(r) && !/@e/.test(r.split('\n')[0]),
    r,
  )
  check('a missing element is given up on within 7 s', Date.now() - t0 < 7000, Date.now() - t0)
  r = await run({ op: 'click', selector: 'div:has-text("x")', fast: true })
  check('a non-CSS selector says what to use instead', r.includes('text=Label'), r)
} finally {
  s.p.stdin.end()
  await sleep(200)
  br.proc.kill()
  srv.close()
  console.log(fails + ' failing')
  if (fails) process.exitCode = 1
}
