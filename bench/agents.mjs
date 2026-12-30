// Same model, same prompt, same fresh headless Chrome; only the browser MCP server differs.
// Agents run one at a time.  usage: node bench/agents.mjs [--tools a,b] [--tasks x,y] [--runs 3] [--tool-search]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { names, start } from './tasks.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i < 0 ? fallback : process.argv[i + 1] }
const model = arg('model', 'haiku')
const win = process.platform === 'win32'
// Claude Code can load MCP tool schemas on demand. Off: every schema is in every request.
const search = process.argv.includes('--tool-search')
const exe = process.env.BLOOD_PILOT ?? path.join(here, '..', win ? 'blood-pilot.exe' : 'blood-pilot')
// PLAYWRIGHT_MCP / DEVTOOLS_MCP point at an installed cli.js; otherwise the latest is fetched with npx
const npm = (local, pkg, args) => local ? { command: process.execPath, args: [local, ...args] }
  : win ? { command: 'cmd', args: ['/c', 'npx', '-y', pkg, ...args] } : { command: 'npx', args: ['-y', pkg, ...args] }
const tools = {
  'blood-pilot': br => ({ command: exe, args: ['mcp', br.port] }),
  'playwright': br => npm(process.env.PLAYWRIGHT_MCP, '@playwright/mcp@latest', ['--cdp-endpoint', br.http, '--output-dir', path.join(br.dir, 'out')]),
  'devtools': br => npm(process.env.DEVTOOLS_MCP, 'chrome-devtools-mcp@latest', ['--browserUrl', br.http, '--usageStatistics=false', '--performanceCrux=false']),
}

const chromePath = process.env.CHROME ?? [
  `${process.env.ProgramFiles}\\Google\\Chrome\\Application\\chrome.exe`,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
].find(p => fs.existsSync(p))
const sleep = ms => new Promise(r => setTimeout(r, ms))

async function chrome(dir) {
  const profile = path.join(dir, 'profile')
  const proc = spawn(chromePath, ['--headless=new', '--disable-background-networking', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' })
  const file = path.join(profile, 'DevToolsActivePort')
  for (let i = 0; i < 200 && !fs.existsSync(file); i++) await sleep(50)
  await sleep(300)
  const port = fs.readFileSync(file, 'utf8').split(/\r?\n/)[0]
  return { proc, port, dir, http: `http://127.0.0.1:${port}` }
}

async function run(tool, taskName) {
  // realpath: a short 8.3 temp path would not match the folder a server is allowed to upload from
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'bp-bench-')))
  const task = await start(taskName, dir)
  const br = await chrome(dir)
  const cfg = path.join(dir, 'mcp.json')
  fs.writeFileSync(cfg, JSON.stringify({ mcpServers: { [tool]: tools[tool](br) } }))
  const env = { ...process.env, ENABLE_TOOL_SEARCH: String(search) }
  delete env.CLAUDECODE
  const agent = spawn(process.env.CLAUDE ?? 'claude', ['-p', '--model', model, '--strict-mcp-config', '--mcp-config', cfg, '--setting-sources', '', '--tools', search ? 'ToolSearch' : '', '--disable-slash-commands', '--no-session-persistence', '--system-prompt', 'You are a browser agent. Do the task with the browser tools.', '--allowedTools', `mcp__${tool}`, '--max-budget-usd', '0.5', '--output-format', 'stream-json', '--verbose'], { cwd: dir, env, windowsHide: true })
  let out = '', err = ''
  agent.stdout.on('data', d => out += d)
  agent.stderr.on('data', d => err += d)
  agent.stdin.end(task.prompt)
  const began = Date.now()
  const limit = setTimeout(() => agent.kill(), 150000)
  await new Promise(r => agent.on('close', r))
  clearTimeout(limit)

  const events = out.split('\n').filter(Boolean).map(l => JSON.parse(l))
  const end = events.find(e => e.type === 'result')
  const blocks = events.flatMap(e => Array.isArray(e.message?.content) ? e.message.content : [])
  const urls = await fetch(br.http + '/json/list').then(r => r.json()).then(l => l.map(t => t.url), () => [])
  const usage = Object.values(end?.modelUsage ?? {})
  const row = {
    tool, task: taskName,
    ok: task.check(end?.result ?? '', urls),
    turns: blocks.filter(b => b.type === 'tool_use').length,
    errors: blocks.filter(b => b.type === 'tool_result' && b.is_error).length,
    input: usage.reduce((n, m) => n + m.inputTokens + m.cacheReadInputTokens + m.cacheCreationInputTokens, 0),
    output: usage.reduce((n, m) => n + m.outputTokens, 0),
    seconds: +((end?.duration_ms ?? Date.now() - began) / 1000).toFixed(1),
    usd: +(end?.total_cost_usd ?? 0).toFixed(4),
    model: Object.keys(end?.modelUsage ?? {}).join(),
    answer: String(end?.result ?? err).slice(0, 200),
  }
  fs.writeFileSync(path.join(results, `${rows.length}-${tool}-${taskName}.jsonl`), out)
  br.proc.kill()
  task.close()
  await sleep(500)
  // our own throwaway profile; a locked file is left for the OS to clean up
  try { fs.rmSync(dir, { recursive: true, force: true }) } catch {}
  return row
}

const results = path.resolve(arg('out', path.join(here, '..', 'tmp', 'bench')))
fs.mkdirSync(results, { recursive: true })
const wanted = arg('tools', Object.keys(tools).join()).split(',')
const taskNames = arg('tasks', names.join()).split(',')
const rows = []
for (let r = 0; r < +arg('runs', 1); r++) {
  for (const taskName of taskNames) {
    for (const tool of wanted) {
      const row = await run(tool, taskName)
      rows.push(row)
      fs.appendFileSync(path.join(results, 'runs.jsonl'), JSON.stringify(row) + '\n')
      console.log(`${row.ok ? 'ok  ' : 'FAIL'} ${tool.padEnd(12)} ${taskName.padEnd(9)} turns ${String(row.turns).padStart(2)}  tokens ${String(row.input + row.output).padStart(7)}  ${row.seconds}s${row.ok ? '' : '  -> ' + row.answer.replace(/\s+/g, ' ').slice(0, 90)}`)
    }
  }
}

console.log('\ntool         solved   turns   input tokens  output tokens  seconds    usd')
for (const tool of wanted) {
  const mine = rows.filter(r => r.tool === tool)
  const sum = k => mine.reduce((n, r) => n + r[k], 0)
  console.log(`${tool.padEnd(12)} ${String(mine.filter(r => r.ok).length + '/' + mine.length).padEnd(8)} ${String(sum('turns')).padEnd(7)} ${String(sum('input')).padEnd(13)} ${String(sum('output')).padEnd(14)} ${String(sum('seconds').toFixed(0)).padEnd(10)} ${sum('usd').toFixed(3)}`)
}
process.exit(0)
