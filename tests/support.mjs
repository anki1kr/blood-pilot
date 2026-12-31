// Use isolated Chrome for both numeric CDP and the simulated Brave profile.
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
export { chrome, mcp, DIR, sleep } from '../bench/client.mjs'
process.env.BP ??= path.resolve('blood-pilot.exe')
export async function run(command, args, { env, ms }) {
  return (await promisify(execFile)(command, args, { env, timeout: ms, windowsHide: true })).stdout
}

export async function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl)
  let seq = 0
  const wait = new Map()
  await new Promise((r, j) => {
    ws.onopen = r
    ws.onerror = j
  })
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data)
    const w = wait.get(m.id)
    if (w) {
      wait.delete(m.id)
      m.error ? w[1](new Error(m.error.message)) : w[0](m.result)
    }
  }
  return {
    ws,
    call: (method, params = {}, sessionId) =>
      new Promise((r, j) => {
        wait.set(++seq, [r, j])
        ws.send(JSON.stringify({ id: seq, method, params, sessionId }))
      }),
  }
}
