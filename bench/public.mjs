// Small public read sample, no credentials or writes. Never retain page bodies.
import {chrome,mcp} from './client.mjs'
import fs from 'node:fs'
import path from 'node:path'
import {createRequire} from 'node:module'
const require=createRequire(path.resolve(process.env.PW_ROOT || '.', 'package.json'))
const pages=[
  ['https://books.toscrape.com/','h1','All products'],
  ['https://quotes.toscrape.com/','h1','Quotes to Scrape'],
  ['https://en.wikipedia.org/wiki/Ada_Lovelace','h1','Ada Lovelace'],
  ['https://developer.mozilla.org/en-US/docs/Web/API/Document/querySelector','h1','Document: querySelector() method']
]
const exe=path.resolve('blood-pilot.exe')
const a=await chrome('about:blank'),b=await chrome('about:blank')
let pilot,native,browser
const rows=[]
try{
  pilot=await mcp(exe,['mcp',a.port])
  native=await mcp(exe,['mcp','blood'])
  browser=await require('playwright').chromium.connectOverCDP(b.http)
  const tab=browser.contexts()[0].pages()[0]
  tab.setDefaultTimeout(15000)
  const clients=['pilot','native','library']
  let first=true
  for(const [url,selector,expected] of pages){
    clients.push(clients.shift())
    for(const name of clients){
      const start=performance.now()
      let ok=false,failed=false
      try {
        if(name==='native'){
          const text=await native.call('act',{steps:[{op:'goto',url},{op:'extract',schema:{heading:selector}}]})
          ok=JSON.parse(text.slice(text.indexOf('{'))).heading?.trim()===expected
        } else if(name==='library'){
          await tab.goto(url)
          ok=(await tab.locator(selector).first().innerText()).trim()===expected
        } else {
          const text=await pilot.call('run',{steps:[{op:first?'new':'goto',url,ready:selector},{op:'text',selector}]})
          first=false
          ok=text.trim()===expected
        }
      }catch{failed=true}
      const ms=Math.round(performance.now()-start)
      rows.push({name,url,expected,ok,failed,ms})
      console.log(name,url,ok,ms)
    }
  }
  fs.writeFileSync('tmp/daily/public.json',JSON.stringify(rows,null,2))
  if(rows.some(r=>!r.ok))process.exitCode=1
}finally{
  pilot?.p.stdin.end()
  native?.p.stdin.end()
  await browser?.close()
  a.proc.kill()
  b.proc.kill()
}
