// Isolated Chrome and stdio MCP for local timing and public read checks.
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'


export const DIR = path.resolve('tmp','daily',String(process.pid))
export const sleep = ms => new Promise(r => setTimeout(r, ms))

export async function chrome(url) {
  fs.mkdirSync(DIR, {recursive:true})
  const tmp = fs.mkdtempSync(path.join(DIR,'client-'))
  const profile = path.join(tmp, 'BraveSoftware', 'Brave-Browser', 'User Data')
  const portFile = path.join(profile, 'DevToolsActivePort')

  const proc = spawn(process.env.ProgramFiles + '\\Google\\Chrome\\Application\\chrome.exe',
    ['--headless=new', '--disable-background-networking', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`, url], { stdio: 'ignore' })
  for (let i = 0; i < 200 && !fs.existsSync(portFile); i++) await sleep(50)
  await sleep(500)
  const [port, endpoint] = fs.readFileSync(portFile, 'utf8').split(/\r?\n/)
  return { proc, port, ws: `ws://127.0.0.1:${port}${endpoint}`, env: {...process.env, LOCALAPPDATA:tmp, TEMP:tmp, TMP:tmp}, http: `http://127.0.0.1:${port}`, tmp }
}

export async function mcp(cmd, args, env) {
  fs.mkdirSync(DIR, {recursive:true})
  const p = spawn(cmd, args, { env: env ?? process.env, windowsHide: true, cwd: DIR })
  let buf = '', seq = 0, err = ''; const wait = new Map()
  p.stderr.on('data', d => err += d)
  const fail = e => {
    for(const reply of wait.values()) reply({error:e})
    wait.clear()
  }
  p.on('error',fail)
  p.on('exit',code=>fail(new Error('MCP exit '+code+' '+err)))
  p.stdout.setEncoding('utf8')
  p.stdout.on('data', d => {
    buf += d
    for (let i; (i = buf.indexOf('\n')) >= 0;) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1)
      if (!line.trim()) continue
      const m = JSON.parse(line); wait.get(m.id)?.(m); wait.delete(m.id)
    }
  })
  const send = o => p.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n')
  const request = (method, params) => new Promise((resolve, reject) => {
    const id = ++seq; const t = setTimeout(() => reject(new Error(`mcp timeout ${method}\n${err}`)), 60000)
    wait.set(id, m => { clearTimeout(t); m.error ? reject(new Error(m.error.message)) : resolve(m.result) })
    send({ id, method, params })
  })
  await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'bench', version: '1' } })
  send({ method: 'notifications/initialized' })
  const tools = (await request('tools/list', {})).tools
  const call = async (name, a = {}) => {
    const r = await request('tools/call', { name, arguments: a })
    const text = r.content.map(c => c.text ?? '').join('\n')
    if (r.isError) throw new Error(`${name}: ${text}`)
    return text
  }
  return { p, tools, call }
}
