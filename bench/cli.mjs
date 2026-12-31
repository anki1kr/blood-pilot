// Compare one CLI invocation per job on isolated, already-running Chrome instances.
import {chrome} from './client.mjs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {randomBytes} from 'node:crypto'
import http from 'node:http'
import path from 'node:path'
import fs from 'node:fs'
const run=promisify(execFile)
const ab=process.env.AGENT_BROWSER_BIN||'agent-browser.exe'
const session='pilotbench'+process.pid
const opts={timeout:30000,windowsHide:true}
const version=(await run(ab,['--version'],opts)).stdout.trim()
const server=http.createServer((req,res)=>{
  const key=req.url.slice(1)
  if(!/^[0-9a-f]{12}$/.test(key))return res.writeHead(404).end()
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Type','text/html')
  res.end(`<title>Catalog</title><h1>Book ${key}</h1><input id="q">
  <button id="go" onclick="setTimeout(()=>document.querySelector('p').textContent='Found '+document.querySelector('input').value+' ${key}',150)">Search</button><p></p>`)
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const pilot=await chrome('about:blank'),rust=await chrome('about:blank')
const file=path.join(pilot.tmp,'plan.json')
const flags=['--session',session,'--cdp',rust.port]
const rows=[]
try{
  for(let i=0;i<=7;i++)for(const form of [false,true]){
    const key=randomBytes(6).toString('hex')
    const url='http://127.0.0.1:'+server.address().port+'/'+key
    const value='tea'+i
    const expected=(form?'Found '+value+' ':'Book ')+key
    const sel=form?'p:not(:empty)':'h1'
    const steps=[{op:'active'},{op:'goto',url}]
    const commands=['open '+url]
    if(form){
      steps.push({op:'fill',selector:'#q',value,fast:true},{op:'click',selector:'#go',fast:true},{op:'wait',selector:sel})
      commands.push('fill #q '+value,'click #go','wait '+sel)
    }
    steps.push({op:'text',selector:sel})
    commands.push('get text '+sel)
    fs.writeFileSync(file,JSON.stringify(steps))
    for(const name of i%2?['pilot','rust']:['rust','pilot']){
      const t=performance.now()
      const {stdout}=name==='pilot'?await run(path.resolve('blood-pilot.exe'),['task',pilot.port,file],opts):
        await run(ab,[...flags,'batch','--bail',...commands],opts)
      const ms=performance.now()-t
      if(!stdout.trim().split(/\r?\n/).some(line=>line.trim()===expected))throw Error(name+' unexpected output '+stdout.slice(0,220))
      if(i) rows.push({name,form,ms})
    }
  }
  console.log(version)
  for(const name of ['pilot','rust']){
    const times=rows.filter(r=>r.name===name)
    console.log(name,times.length,'correct',times.reduce((a,r)=>a+r.ms,0),'ms total')
    for(const form of [false,true])console.log(form?'form':'read',times.filter(r=>r.form===form).map(r=>r.ms).sort((a,b)=>a-b)[3],'ms median')
  }
}finally{
  await run(ab,['--session',session,'close'],opts).catch(()=>{})
  pilot.proc.kill()
  rust.proc.kill()
  server.close()
}
