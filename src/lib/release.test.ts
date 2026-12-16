// Run with `pnpm test` (Node's built-in test runner). These hit the network for real.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isNewer, latestRelease } from './release.ts'

test('isNewer compares release tags with the running version', () => {
  assert.equal(isNewer('v0.5.0', '0.4.1'), true)
  assert.equal(isNewer('v0.4.1', '0.4.1'), false)
  assert.equal(isNewer('v0.4.0', '0.4.1'), false)
  assert.equal(isNewer('v0.10.0', '0.9.9'), true)
  assert.equal(isNewer('garbage', '0.4.1'), false)
})

test('latestRelease reports an error, not a throw, when the server is unreachable', async () => {
  const r = await latestRelease('http://127.0.0.1:9/')
  assert.ok('error' in r, `expected an error, got ${JSON.stringify(r)}`)
})

test('latestRelease asks the real GitHub API and never throws', async () => {
  const r = await latestRelease()
  if ('error' in r) {
    // No release published yet (404) or rate-limited (403) are both fine answers.
    assert.match(r.error, /404|403|rate/i)
  } else {
    assert.match(r.tag, /^v\d+\.\d+\.\d+/)
    assert.match(r.url, /^https:\/\/github\.com\/ContextLab\/nuphy-config\/releases\//)
  }
})
