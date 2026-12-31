// No actual browser should be contacted by preflight or validation failures.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
const exe = process.env.BP || path.resolve('blood-pilot.exe')
const requests = [
  ['initialize', { protocolVersion: '2025-06-18' }],
  ['tools/list', {}],
  ['missing', {}],
  ['tools/call', { name: 'unknown' }],
  ...[
    [[], /non-empty/],
    [[{ op: 'click' }], /start with new/],
    [[{ op: 'new', url: 'invalid' }], /Invalid URL/],
    [[{ op: 'active' }, { op: 'unknown' }], /Invalid step 1/],
    [[{ op: 'active' }, { op: 'text', ready: 'h1' }], /ready needs/],
    [[{ op: 'active' }, { op: 'scroll', count: 4 }], /needs the selector/],
  ].map(([steps, re]) => ['tools/call', { name: 'run', arguments: { steps } }, re]),
  ['tools/call', { name: 'status' }],
  ['ping', {}],
]
const input =
  [
    '{bad json',
    '{"jsonrpc":"2.0","method":"notifications/initialized"}',
    ...requests.map(([method, params], i) =>
      JSON.stringify({ jsonrpc: '2.0', id: 'case-' + i, method, params }),
    ),
  ].join('\n') + '\n'
const processResult = spawnSync(exe, ['mcp', '1'], {
  input,
  encoding: 'utf8',
  timeout: 15000,
  windowsHide: true,
})
assert.equal(processResult.status, 0)
const responses = processResult.stdout
  .trim()
  .split(/\r?\n/)
  .map((line) => JSON.parse(line))
assert.equal(responses.shift().error.code, -32700)
assert.equal(responses.length, requests.length)
responses.forEach(({ id, result }, i) => {
  assert.equal(id, 'case-' + i)
  if (requests[i][2]) {
    assert.equal(result.isError, true)
    assert.match(result.content[0].text, requests[i][2])
  }
})
assert.equal(responses[0].result.protocolVersion, '2025-06-18')
assert.deepEqual(
  responses[1].result.tools.map((t) => t.name),
  ['run', 'status'],
)
assert.equal(responses[2].error.code, -32601)
assert.equal(responses[3].result.isError, true)
assert.equal(JSON.parse(responses.at(-2).result.content[0].text).active, false)
assert.deepEqual(responses.at(-1).result, {})
console.log('PASS malformed JSON, notification silence, IDs, validation and session recovery')
