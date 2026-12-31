// Time complete warm jobs, including result retrieval. Each client owns its browser.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import {createRequire} from 'node:module'
import {randomBytes,createHash} from 'node:crypto'
import {chrome,mcp} from './client.mjs'

const rounds=Number(process.env.ROUNDS || 7)
const require=createRequire(path.resolve(process.env.PW_ROOT || '.', 'package.json'))
const jobs=['article','table','form','fetch']
const server=http.createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store')
  if(req.url==='/api') return setTimeout(()=>res.end('Found'),150)
  const [,job,key]=req.url.split('/')
  if(!jobs.includes(job)||!/^[a-f0-9]+$/.test(key)) return res.writeHead(404).end()
  res.setHeader('Content-Type','text/html; charset=utf-8')
  const rows=Array.from({length:50},(_,i)=>'<tr><td>Item '+i+'</td><td>Price '+(i===37?key:i)+'</td></tr>').join('')
  const action=job==='fetch'?"fetch('/api').then(r=>r.text()).then(done)":"done('Found')"
  res.end(`<!doctype html><title>Lookup</title><article><h1>Research ${key}</h1></article>
    <input id="q" aria-label="Query" oninput="this.dataset.filled=!!this.value">
    <button id="go" onclick="${action}">Lookup</button><p id="out"></p>
    <table>${rows}</table><script>function done(t){out.textContent=t+' '+q.value+' ${key}'}</script>`)
})
await new Promise(r=>server.listen(0,'127.0.0.1',r))
const clients=[],rows=[]
const builds={pilot:path.resolve('blood-pilot.exe')}
if(process.env.BEFORE) builds.before=path.resolve(process.env.BEFORE)
const hashes=Object.fromEntries(Object.entries(builds).map(([k,v])=>[k,createHash('sha256').update(fs.readFileSync(v)).digest('hex')]))
try {
  for(const name of [...Object.keys(builds),'library','pwMcp',...(process.env.DEVTOOLS_MCP?['devtools']:[])]){
    const br=await chrome('about:blank')
    const c={name,br,first:true}
    clients.push(c)
    if(name==='library'){
      c.browser=await require('playwright').chromium.connectOverCDP(br.http)
      c.page=c.browser.contexts()[0].pages()[0]
      c.page.setDefaultTimeout(5000)
    }else if(name==='devtools'){
      c.rpc=await mcp(process.execPath,[process.env.DEVTOOLS_MCP,'--browserUrl',br.http,'--usageStatistics=false','--performanceCrux=false'])
      c.pageId=Number((await c.rpc.call('list_pages')).match(/^(\d+): about:blank/m)[1])
    }else if(name==='pwMcp'){
      const cli=path.join(path.dirname(require.resolve('@playwright/mcp/package.json')),'cli.js')
      c.rpc=await mcp(process.execPath,[cli,'--cdp-endpoint',br.http,'--codegen','none','--output-dir',br.tmp])
    }else c.rpc=await mcp(builds[name],['mcp',br.port])
  }
  for(let round=0;round<=rounds;round++){
    clients.push(clients.shift())
    for(const job of jobs){
      const key=randomBytes(5).toString('hex'),value='Tea'+round
      const url='http://127.0.0.1:'+server.address().port+'/'+job+'/'+key
      const selector={article:'h1',table:'tr:nth-child(38) td:last-child'}[job]||'#out:not(:empty)'
      const form=selector.startsWith('#')
      const expected=(form?'Found '+value+' ':job==='article'?'Research ':'Price ')+key
      for(const c of clients){
        let calls=0,bytes=0,error,result=''
        const call=async (name,args={})=>{
          calls++
          const text=await c.rpc.call(name,c.pageId?{pageId:c.pageId,...args}:args)
          bytes+=Buffer.byteLength(text)
          return text
        }
        const start=performance.now()
        try{
          if(c.page){
            await c.page.goto(url)
            if(form){
              await c.page.fill('#q',value)
              await c.page.click('#go')
            }
            result=await c.page.locator(selector).innerText()
          }else if(c.name==='devtools'){
            await call('navigate_page',{type:'url',url})
            if(form){
              const tree=await call('take_snapshot')
              const field=tree.match(/uid=(\S+) textbox "Query"/)
              const button=tree.match(/uid=(\S+) button "Lookup"/)
              if(!field||!button) throw Error('Missing controls')
              await call('fill',{uid:field[1],value})
              result=await call('click',{uid:button[1],includeSnapshot:true})
              if(!result.includes(expected)) result=await call('wait_for',{text:['Found'],timeout:5000})
            }else result=await call('evaluate_script',{function:'()=>document.querySelector('+JSON.stringify(selector)+').innerText'})
          }else if(c.name==='pwMcp'){
            result=await call('browser_navigate',{url})
            if(form){
              await call('browser_type',{target:'#q',text:value})
              result=await call('browser_click',{target:'#go'})
            }
            if(!result.includes(expected)) result=await call('browser_snapshot')
          }else{
            const steps=[{op:c.first?'new':'goto',url,ready:form?'#q':selector}]
            if(form) steps.push({op:'fill',selector:'#q',value,ready:'[data-filled=true]'},{op:'click',selector:'#go',ready:selector})
            steps.push({op:'text',selector})
            if(c.name==='before') for(const step of steps) delete step.ready
            result=await call('run',{steps})
            c.first=false
          }
        }catch(e){error=e.message.slice(0,160)}
        const ms=performance.now()-start
        const answer=['pwMcp','devtools'].includes(c.name)
          ?result.split('\n').find(line=>line.includes(expected))?.trim() :result.trim()
        const ok=!!answer&&answer.includes(expected)&&(!builds[c.name]&&!c.page||answer===expected)
        rows.push({round,job,name:c.name,ms,ok,expected,answer:answer||result.slice(0,120),error,calls,bytes})
        if(!ok) console.error(rows.at(-1))
      }
    }
    console.log('round',round)
  }
  const versions={node:process.version,chrome:clients.find(c=>c.browser).browser.version(),pw:require('playwright/package.json').version,mcp:require('@playwright/mcp/package.json').version}
  if(process.env.DEVTOOLS_MCP) versions.devtools=JSON.parse(fs.readFileSync(path.resolve(path.dirname(process.env.DEVTOOLS_MCP),'../../../package.json'))).version
  fs.writeFileSync(process.env.OUTPUT||'tmp/daily/results.json',JSON.stringify({versions,hashes,rounds,rows},null,2))
  for(const {name} of clients){
    const data=rows.filter(r=>r.name===name&&r.round)
    console.log(name,data.filter(r=>r.ok).length,'/',data.length,Math.round(data.reduce((a,r)=>a+r.ms,0)),'ms')
  }
  if(rows.some(r=>!r.ok)) process.exitCode=1
} finally {
  for(const c of clients){
    c.rpc?.p.stdin.end()
    await c.browser?.close()
    c.br.proc.kill()
  }
  server.close()
}
