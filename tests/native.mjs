// Run a deterministic stdio double instead of depending on a public catalog or live credentials.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { DIR, mcp } from '../bench/client.mjs'

const exe = process.env.BP || path.resolve('blood-pilot.exe')
fs.mkdirSync(DIR, { recursive: true })
// Blood Pilot starts "<configured executable> mcp". Node resolves mcp in the isolated cwd.
fs.writeFileSync(
  path.join(DIR, 'mcp'),
  `
const lines = require('node:readline').createInterface({input:process.stdin})
let title='Start'
lines.on('line', line=>{
  const {id,method,params}=JSON.parse(line)
  if(id===undefined)return
  const send=result=>console.log(JSON.stringify({jsonrpc:'2.0',id,result}))
  if(method==='initialize')return send({protocolVersion:'2025-06-18',capabilities:{}})
  const {name,arguments:a}=params
  if(name==='fill') title=a.value
  if(name==='click')return send({isError:true,content:[{type:'text',text:'private-fixture-error'}]})
  const text=name==='tree'?title+'\\nOther row':name==='extract'?JSON.stringify({title}):'Markdown'
  send({content:[{type:'text',text}]})
})
`,
)
const env = { ...process.env, BLOOD_PILOT_MCP_EXE: process.execPath }
delete env.BLOOD_PILOT_SECRET
delete env.BLOOD_PILOT_SECRET_ORIGIN
const s = await mcp(exe, ['mcp', 'blood'], env)
const act = (steps) => s.call('act', { steps })
try {
  assert.deepEqual(
    s.tools.map((t) => t.name),
    ['observe', 'act', 'extract'],
  )
  await assert.rejects(act([]), /non-empty/)
  await assert.rejects(act([{ op: 'eval' }]), /Unsupported/)
  const title = 'Title "✓" — 你好'
  await act([{ op: 'fill', selector: '#title', value: title }])
  const text = await s.call('observe', { find: 'Title' })
  assert(text.includes(title) && !text.includes('Other row'))
  assert.match(await s.call('observe', { find: 'absent' }), /No matching/)
  assert.equal(await s.call('extract'), 'Markdown')
  await assert.rejects(
    act([{ op: 'click' }, { op: 'fill', value: 'wrong' }]),
    (e) => e.message.includes('Step 0') && !e.message.includes('private-fixture-error'),
  )
  assert.deepEqual(JSON.parse(await s.call('extract', { schema: { title: 'h1' } })), { title })
  console.log('PASS native MCP handshake, filtering, unicode, error isolation, stop and recovery')
} finally {
  s.p.stdin.end()
}
