// Recompute the totals from raw rows. Incomplete runs cannot win on speed.
import fs from 'node:fs'
import assert from 'node:assert/strict'
const {rounds,rows,versions,hashes}=JSON.parse(fs.readFileSync(process.argv[2]||'tmp/daily/results.json'))
const jobs=['article','table','form','fetch']
const names=[...Object.keys(hashes),'library','pwMcp',...(versions.devtools?['devtools']:[])]
const sum=values=>values.reduce((a,b)=>a+b,0)
const median=a=>a.toSorted((a,b)=>a-b)[Math.floor(a.length/2)]
console.log(versions)
assert.equal(rows.length,(rounds+1)*jobs.length*names.length)
const results={}
for(const name of names){
  const data=rows.filter(r=>r.name===name&&r.round>0)
  const totals=[]
  for(let i=1;i<=rounds;i++){
    const run=data.filter(r=>r.round===i)
    assert.deepEqual(run.map(r=>r.job),jobs)
    totals.push(sum(run.map(r=>r.ms)))
    for(const r of run){
      assert.equal(r.expected,rows.find(s=>s.round===i&&s.job===r.job).expected)
      assert(Number.isFinite(r.ms)&&r.ms>0)
    }
  }
  const passed=data.filter(r=>r.ok&&r.answer.includes(r.expected)&&!r.error).length
  const ms=sum(totals)
  const medians=jobs.map(j=>median(data.filter(r=>r.job===j).map(r=>r.ms)).toFixed(1))
  results[name]={passed,ms,totals}
  console.log(name,passed,ms.toFixed(1),medians,'MCP calls',sum(data.map(r=>r.calls)),'reply bytes',sum(data.map(r=>r.bytes)))
}
for(const name of names.slice(1)){
  const r=results[name],p=results.pilot
  if(Math.min(p.passed,r.passed)<jobs.length*rounds) continue
  console.log(name,'/ pilot',(r.ms/p.ms).toFixed(2),'pilot wins',r.totals.filter((t,i)=>t>p.totals[i]).length,'of',rounds)
}
