// Twenty-four browser tasks, graded by code. Ten pages are served locally (with random codes, so an answer
// cannot be guessed) and fourteen are public practice or read-only sites. No change to blood-pilot
// came from a `heldOut` task.
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'

const rand = p => p + '-' + Math.random().toString(36).slice(2, 8).toUpperCase()
const has = (answer, value) => String(answer).toLowerCase().includes(String(value).toLowerCase())
const html = body => `<!doctype html><meta charset=utf-8>${body}`

// each local task: routes(state) -> (method, path, body) => html or text
const local = {
  order: {
    prompt: u => `Open ${u} . Order the cheapest product that is in stock: type the name Asha into the name field, choose that product in the dropdown, and click Place order. Then reply with only the confirmation code the page shows.`,
    handle(state, method, path, body) {
      const goods = [['Desk lamp', 940, 1], ['Notebook', 120, 1], ['Gel pen', 45, 0], ['Stapler', 210, 1], ['Eraser', 15, 0], ['Ruler', 60, 1], ['Backpack', 1450, 1], ['Bottle', 330, 1], ['Marker set', 260, 1], ['Glue stick', 38, 1], ['Calculator', 690, 1], ['Folder', 55, 0]]
      if (method === 'POST') { state.order = JSON.parse(body); return 'Confirmation code: ' + state.code }
      return html(`<title>Corner Store</title><nav><a href="#a">Home</a> <a href="#b">Offers</a> <a href="#c">Help</a></nav><h1>Corner Store</h1>
<table><tr><th>Product</th><th>Price (Rs)</th><th>Stock</th></tr>${goods.map(([n, p, s]) => `<tr><td>${n}</td><td>${p}</td><td>${s ? 'In stock' : 'Sold out'}</td></tr>`).join('')}</table>
<h2>Order</h2><label>Your name <input id=name></label> <label>Product <select id=product><option value="">Choose</option>${goods.map(([n]) => `<option>${n}</option>`).join('')}</select></label> <button id=order>Place order</button><p id=result></p>
<script>order.onclick=async()=>{const r=await fetch('/order',{method:'POST',body:JSON.stringify({name:document.getElementById('name').value,product:product.value})});result.textContent=await r.text()}</script>`)
    },
    check: (answer, s) => s.order?.name === 'Asha' && s.order?.product === 'Glue stick' && has(answer, s.code),
  },
  account: {
    prompt: u => `Open ${u} . Sign in with email asha@example.com and password demo-pass-42, open the Billing section, and reply with only the number of the most recent invoice.`,
    handle(state, method, path, body) {
      if (method === 'POST') { const f = JSON.parse(body); state.signedIn = f.email === 'asha@example.com' && f.password === 'demo-pass-42'; return state.signedIn ? 'ok' : 'no' }
      return html(`<title>Portal</title><div id=app><h1>Sign in</h1><form id=f><label>Email <input id=email type=email></label> <label>Password <input id=password type=password></label> <button>Continue</button></form><p id=msg></p></div>
<script>f.onsubmit=async e=>{e.preventDefault();const r=await(await fetch('/login',{method:'POST',body:JSON.stringify({email:email.value,password:password.value})})).text();if(r!=='ok'){msg.textContent='Wrong email or password';return}
app.innerHTML='<h1>Dashboard</h1><div><div class=tab id=o>Overview</div><div class=tab id=b>Billing</div><div class=tab id=s>Settings</div></div><div id=panel><p>Welcome back.</p></div>';
for(const t of document.querySelectorAll('.tab'))t.style.cssText='display:inline-block;cursor:pointer;padding:8px';
b.onclick=()=>panel.innerHTML='<h2>Invoices</h2><table><tr><th>Date</th><th>Number</th></tr><tr><td>2026-11-02</td><td>INV-10021</td></tr><tr><td>2026-12-02</td><td>${state.code}</td></tr></table>'}</script>`)
    },
    check: (answer, s) => s.signedIn && has(answer, s.code),
  },
  search: {
    prompt: u => `Open ${u} . Search the catalogue for "travel adapter", open the details of the Travel adapter Pro, and reply with only its warranty code.`,
    handle(state, method, path) {
      if (path.startsWith('/find')) return JSON.stringify(['Travel adapter Mini', 'Travel adapter Pro', 'Travel adapter cable'])
      if (path.startsWith('/item/1')) return html(`<title>Travel adapter Pro</title><h1>Travel adapter Pro</h1><p>Warranty code: ${state.code}</p>`)
      if (path.startsWith('/item/')) return html(`<title>Item</title><h1>Other item</h1><p>No warranty.</p>`)
      return html(`<title>Catalogue</title><h1>Catalogue</h1><form id=f><input id=q placeholder="Search products"></form><ul id=list></ul>
<script>f.onsubmit=e=>{e.preventDefault();list.innerHTML='<li>Searching…</li>';setTimeout(async()=>{const r=await(await fetch('/find?q='+encodeURIComponent(q.value))).json();list.innerHTML=r.map((n,i)=>'<li>'+n+' <a target=_blank href="/item/'+i+'">Details</a></li>').join('')},700)}</script>`)
    },
    check: (answer, s) => has(answer, s.code),
  },
  cleanup: {
    prompt: u => `Open ${u} . Delete the project named "Old demo" and confirm the deletion when asked. Do not delete anything else. Then reply DONE.`,
    handle(state, method, path, body) {
      if (method === 'POST') { (state.deleted ||= []).push(body); return 'ok' }
      return html(`<title>Projects</title><h1>Projects</h1><ul id=l></ul><p id=m></p>
<script>for(const n of ['Website','Old demo','Old demo 2','Invoices']){const li=document.createElement('li');li.innerHTML='<span>'+n+'</span> <button>Delete</button>';li.querySelector('button').onclick=async()=>{if(!confirm('Delete '+n+'?'))return;await fetch('/del',{method:'POST',body:n});li.remove();m.textContent=n+' deleted'};l.append(li)}</script>`)
    },
    check: (answer, s) => s.deleted?.join() === 'Old demo',
  },
  settings: {
    prompt: u => `Open ${u} . Turn off email alerts, leave the other settings as they are, save, and reply DONE.`,
    handle(state, method, path, body) {
      if (method === 'POST') { state.saved = JSON.parse(body); return 'ok' }
      return html(`<title>Settings</title><h1>Settings</h1><app-settings></app-settings>
<script>customElements.define('app-settings',class extends HTMLElement{connectedCallback(){const r=this.attachShadow({mode:'open'});r.innerHTML='<label><input type=checkbox id=a checked> Email alerts</label><br><label><input type=checkbox id=b checked> SMS alerts</label><br><label><input type=checkbox id=c> Weekly digest</label><br><button>Save changes</button><p></p>';r.querySelector('button').onclick=async()=>{const v=i=>r.getElementById(i).checked;await fetch('/save',{method:'POST',body:JSON.stringify({email:v('a'),sms:v('b'),digest:v('c')})});r.querySelector('p').textContent='Saved'}}})</script>`)
    },
    check: (answer, s) => s.saved?.email === false && s.saved?.sms === true && s.saved?.digest === false,
  },
  // the payment box comes from another site and only works inside this page, as real ones do
  widget: {
    prompt: u => `Open ${u} . In the payment box, enter the coupon SAVE10 and click Apply, then reply with only the reference code the checkout page shows.`,
    handle(state, method, path, body) {
      if (method === 'POST') { state.coupon = body; return body === 'SAVE10' ? 'Reference: ' + state.code : 'invalid coupon' }
      if (path === '/pay') return html(`<title>Pay</title><h2>Payment</h2><label>Coupon <input id=c></label> <button id=b>Apply</button><p id=o></p><script>b.onclick=()=>{if(parent===self)o.textContent='This box only works inside the checkout page';else{parent.postMessage(c.value,'*');o.textContent='Sent'}}</script>`)
      return html(`<title>Checkout</title><h1>Checkout</h1><p>Total: Rs 940</p><iframe id=f width=420 height=200></iframe><p id=r></p><script>f.src='http://localhost:'+location.port+'/pay';onmessage=async e=>{if(e.source===f.contentWindow)r.textContent=await(await fetch('/apply',{method:'POST',body:e.data})).text()}</script>`)
    },
    check: (answer, s) => s.coupon === 'SAVE10' && has(answer, s.code),
  },
  // moved with pointer events, like the common board libraries
  board: {
    prompt: u => `Open ${u} . Drag the card "Fix login" into the Done column, leave the other cards where they are, and reply with only the code the page shows.`,
    handle(state, method, path, body) {
      if (method === 'POST') { (state.moves ||= []).push(body); return 'Board code: ' + state.code }
      return html(`<title>Board</title><style>.col{width:200px;min-height:180px;background:#eee;padding:8px}.card{background:#fff;padding:8px;margin:6px 0;cursor:grab;touch-action:none;user-select:none}</style><h1>Board</h1><div style="display:flex;gap:16px"><section class=col><h2>To do</h2><div class=card>Write docs</div><div class=card>Fix login</div></section><section class=col><h2>Doing</h2><div class=card>Update logo</div></section><section class=col><h2>Done</h2></section></div><p id=m></p>
<script>let held,far;document.querySelectorAll('.card').forEach(c=>c.addEventListener('pointerdown',e=>{held=c;far=[e.clientX,e.clientY]}));let live=false;addEventListener('pointermove',e=>{if(held&&Math.hypot(e.clientX-far[0],e.clientY-far[1])>8)live=true});addEventListener('pointerup',async e=>{const c=held,ok=live;held=null;live=false;if(!c||!ok)return;const col=document.elementsFromPoint(e.clientX,e.clientY).find(x=>x.classList.contains('col'));if(!col||col===c.parentNode)return;col.append(c);m.textContent=await(await fetch('/move',{method:'POST',body:c.textContent+' > '+col.querySelector('h2').textContent})).text()})</script>`)
    },
    check: (answer, s) => s.moves?.join() === 'Fix login > Done' && has(answer, s.code),
  },
  calendar: {
    prompt: u => `Open ${u} . Book a visit for 17 March 2027 using the date picker, and reply with only the booking code the page shows.`,
    handle(state, method, path, body) {
      if (method === 'POST') { (state.booked ||= []).push(body); return 'Booking code: ' + state.code }
      return html(`<title>Visits</title><h1>Book a visit</h1><input id=d readonly placeholder="Pick a date"><div id=cal hidden></div><button id=go>Book</button><p id=m></p>
<script>let y=2027,mo=0,picked='';const draw=()=>{cal.innerHTML='<div><span class=nav id=p>&lsaquo;</span> <b>'+new Date(y,mo).toLocaleString('en',{month:'long',year:'numeric'})+'</b> <span class=nav id=n>&rsaquo;</span></div>'+Array.from({length:new Date(y,mo+1,0).getDate()},(_,i)=>'<span class=day>'+(i+1)+'</span>'+((i+1)%7?'':'<br>')).join('');for(const x of cal.querySelectorAll('.nav,.day'))x.style.cssText='cursor:pointer;display:inline-block;padding:6px';cal.querySelector('#p').onclick=()=>{if(--mo<0){mo=11;y--}draw()};cal.querySelector('#n').onclick=()=>{if(++mo>11){mo=0;y++}draw()};cal.querySelectorAll('.day').forEach(x=>x.onclick=()=>{picked=[y,mo+1,x.textContent].join('-');d.value=picked;cal.hidden=true})};draw();d.onclick=()=>cal.hidden=false;go.onclick=async()=>{if(picked)m.textContent=await(await fetch('/book',{method:'POST',body:picked})).text()}</script>`)
    },
    check: (answer, s) => s.booked?.join() === '2027-3-17' && has(answer, s.code),
  },
  // a dropdown built from divs that only offers matches once something is typed
  city: {
    prompt: u => `Open ${u} . Choose Nagpur as the delivery city, save, and reply with only the delivery code the page shows.`,
    handle(state, method, path, body) {
      if (method === 'POST') { state.city = body; return 'Delivery code: ' + state.code }
      return html(`<title>Delivery</title><h1>Delivery</h1><div>City <input id=c role=combobox autocomplete=off placeholder="Start typing"><div id=l role=listbox></div></div><button id=b>Save</button><p id=m></p>
<script>const all=['Nagaon','Nagpur','Nagercoil','Navsari','Pune','Surat'];let city='',t;c.oninput=()=>{city='';clearTimeout(t);t=setTimeout(()=>{l.innerHTML=c.value.length<2?'':all.filter(x=>x.toLowerCase().startsWith(c.value.toLowerCase())).map(x=>'<div role=option style="cursor:pointer;padding:4px">'+x+'</div>').join('');for(const o of l.children)o.onmousedown=()=>{city=c.value=o.textContent;l.innerHTML=''}},400)};b.onclick=async()=>{m.textContent=city?await(await fetch('/save',{method:'POST',body:city})).text():'Choose a city from the list'}</script>`)
    },
    check: (answer, s) => s.city === 'Nagpur' && has(answer, s.code),
  },
  staff: {
    prompt: u => `Open ${u} . The staff table has several pages. Reply with only the extension number of Meera Joshi.`,
    handle(state) {
      state.ext ||= String(4000 + Math.floor(Math.random() * 5000))
      return html(`<title>Staff</title><h1>Staff</h1><table><thead><tr><th>Name</th><th>Team</th><th>Extension</th></tr></thead><tbody id=t></tbody></table><button id=p>Previous</button> <span id=n></span> <button id=x>Next</button>
<script>const f=['Amit','Meera','Ravi','Sana','John'],g=['Rao','Shah','Khan','Joshi','Iyer','Das'];const rows=g.flatMap((b,i)=>f.map((a,j)=>[a+' '+b,['Sales','Support','Finance'][(i+j)%3],a+b==='MeeraJoshi'?'${state.ext}':3000+i*37+j*11]));let k=0;const d=()=>{t.innerHTML=rows.slice(k*6,k*6+6).map(r=>'<tr><td>'+r.join('<td>')).join('');n.textContent='Page '+(k+1)+' of 5'};x.onclick=()=>{if(k<4)k++;d()};p.onclick=()=>{if(k)k--;d()};d()</script>`)
    },
    check: (answer, s) => has(answer, s.ext),
  },
}

const books = 'https://books.toscrape.com/catalogue/category/books/travel_2/index.html'
const remote = {
  hover: {
    prompt: () => 'Open https://the-internet.herokuapp.com/hovers , hover over the second picture, and reply with only the name that appears.',
    check: answer => has(answer, 'user2'),
  },
  loading: {
    prompt: () => 'Open https://the-internet.herokuapp.com/dynamic_loading/2 , click Start, wait for it to finish, and reply with only the text that appears.',
    check: answer => has(answer, 'Hello World'),
  },
  frames: {
    prompt: () => 'Open https://the-internet.herokuapp.com/nested_frames and reply with only the text shown in the middle frame.',
    check: answer => has(answer, 'MIDDLE'),
  },
  scroll: {
    prompt: () => 'Open http://quotes.toscrape.com/scroll , which loads more quotes as you scroll, and reply with only the author of the 25th quote.',
    async truth() { return (await (await fetch('http://quotes.toscrape.com/api/quotes?page=3')).json()).quotes[4].author.name },
    check: (answer, s) => has(answer, s.truth),
  },
  upload: {
    file: true,
    prompt: (u, s) => `Open https://the-internet.herokuapp.com/upload , upload the file ${s.file} , and reply with only the file name the page reports.`,
    check: (answer, s) => has(answer, path.basename(s.file)) && s.urls.some(u => u.endsWith('/upload')),
  },
  mystery: {
    prompt: () => 'Open https://books.toscrape.com/catalogue/category/books/mystery_3/index.html . Across every page of this category, how many books cost less than 20 pounds? Reply with only the number.',
    async truth() {
      let count = 0
      for (const page of ['index.html', 'page-2.html']) {
        const body = await (await fetch('https://books.toscrape.com/catalogue/category/books/mystery_3/' + page)).text()
        count += [...body.matchAll(/price_color">[^0-9]*([0-9.]+)/g)].filter(m => +m[1] < 20).length
      }
      return count
    },
    check: (answer, s) => new RegExp(`^\\D*${s.truth}\\b`).test(String(answer).trim()),
  },
  books: {
    prompt: () => 'Open https://books.toscrape.com/ , go to the Travel category, and reply with only the full title of the cheapest book in that category.',
    // read the truth from the site itself rather than trusting a copy
    async truth() {
      const page = await (await fetch(books)).text()
      const rows = [...page.matchAll(/<h3><a [^>]*title="([^"]+)"[\s\S]*?price_color">[^0-9]*([0-9.]+)/g)]
      return rows.sort((a, b) => a[2] - b[2])[0][1].replaceAll('&#39;', "'").replaceAll('&amp;', '&')
    },
    check: (answer, s) => has(answer, s.truth.split(':')[0]),
  },
  quotes: {
    prompt: () => 'Open http://quotes.toscrape.com/search.aspx , choose the author Albert Einstein and the tag "world", search, and reply with the quote shown.',
    check: answer => has(answer, 'process of our thinking'),
  },
  shop: {
    prompt: () => 'Open https://www.saucedemo.com/ and log in as standard_user with password secret_sauce (a public demo shop). Sort products by price from low to high, add the cheapest one to the cart, check out as first name Asha, last name Rao, postal code 560001, and finish the order. Reply with only the item total shown on the checkout overview.',
    check: (answer, s) => has(answer, '7.99') && s.urls.some(u => u.includes('checkout-complete')),
  },
  wiki: {
    prompt: () => 'Open https://en.wikipedia.org/ , use the search box to find Ada Lovelace, and reply with only her date of birth.',
    check: answer => /10 December 1815|December 10, 1815|1815-12-10/i.test(answer),
  },
  confirm: {
    prompt: () => 'Open https://the-internet.herokuapp.com/javascript_alerts , click "Click for JS Confirm", accept the dialog, and reply with only the result text the page shows.',
    check: answer => has(answer, 'You clicked: Ok'),
  },
  controls: {
    prompt: () => 'Open https://the-internet.herokuapp.com/dynamic_controls , click Enable, wait until the text box can be used, type hello into it, and reply with only the message the page shows.',
    check: answer => /it.s enabled/i.test(answer),
  },
  keys: {
    prompt: () => 'Open https://the-internet.herokuapp.com/key_presses , press the Escape key, and reply with only the result text the page shows.',
    check: answer => has(answer, 'ESCAPE'),
  },
  hockey: {
    prompt: () => 'Open https://www.scrapethissite.com/pages/forms/ , search for the team Toronto, and reply with only how many wins it had in 1993.',
    async truth() {
      const page = await (await fetch('https://www.scrapethissite.com/pages/forms/?q=Toronto')).text()
      return page.match(/class="year">\s*1993\s*<[\s\S]*?class="wins">\s*(\d+)/)[1]
    },
    check: (answer, s) => new RegExp(`^\\D*${s.truth}\\b`).test(String(answer).trim()),
  },
}

export const heldOut = ['calendar', 'city', 'staff', 'controls', 'keys', 'hockey']
export const names = [...Object.keys(local), ...Object.keys(remote)]

// -> { prompt, check(answer, urls), close() }   dir: where a task may put a file to upload
export async function start(name, dir) {
  const state = { code: rand(name.slice(0, 2).toUpperCase()), urls: [] }
  const task = local[name] ?? remote[name]
  let server, url
  if (local[name]) {
    server = http.createServer((q, r) => {
      let body = ''
      q.on('data', d => body += d)
      q.on('end', () => {
        const out = task.handle(state, q.method, q.url, body)
        r.setHeader('content-type', out.startsWith('<!') ? 'text/html' : 'text/plain')
        r.end(out)
      })
    })
    await new Promise(r => server.listen(0, '127.0.0.1', r))
    url = `http://127.0.0.1:${server.address().port}/`
  }
  if (task.truth) state.truth = await task.truth()
  if (task.file) fs.writeFileSync(state.file = path.join(dir, state.code + '.txt'), 'benchmark upload\n')
  return {
    prompt: task.prompt(url, state),
    check: (answer, urls) => !!task.check(answer, { ...state, urls }),
    close: () => { server?.closeAllConnections(); server?.close() },
  }
}
