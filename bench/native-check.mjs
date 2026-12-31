// Public demo catalog, read-only. Verify state, filtered refs and recovery.
import assert from 'node:assert/strict'
import path from 'node:path'
import {mcp} from './client.mjs'
const s=await mcp(process.env.BP||path.resolve('blood-pilot.exe'),['mcp','blood'])
try{
  assert.deepEqual(s.tools.map(t=>t.name),['observe','act','extract'])
  const act=steps=>s.call('act',{steps})
  await act([{op:'goto',url:'https://books.toscrape.com/'}])
  const found=await s.call('observe',{find:'Travel'})
  assert.match(found,/Travel/)
  assert.doesNotMatch(found,/Mystery/)
  await act([{op:'click',selector:'a[href*="travel_2"]'}])
  await assert.rejects(act([{op:'unknown'}]),/Unsupported step/)
  const text=await s.call('extract',{schema:{category:'h1'}})
  assert.equal(JSON.parse(text.slice(text.indexOf('{'))).category,'Travel')
  console.log('PASS native tools, filtered tree, click, invalid step and extraction')
}finally{s.p.stdin.end()}
