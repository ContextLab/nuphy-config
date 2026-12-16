import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sameOrigin } from './api.ts'

test('the dev API only answers pages served by the dev server itself', () => {
  assert.equal(sameOrigin(undefined, 'localhost:4322'), true) // curl and same-origin GETs send no Origin
  assert.equal(sameOrigin('http://localhost:4322', 'localhost:4322'), true)
  assert.equal(sameOrigin('https://evil.example', 'localhost:4322'), false)
  assert.equal(sameOrigin('http://localhost:4322.evil.example', 'localhost:4322'), false)
  assert.equal(sameOrigin('null', 'localhost:4322'), false)
  assert.equal(sameOrigin('http://localhost:4322', undefined), false)
  // DNS rebinding: an outside name pointed at 127.0.0.1 sends a matching Origin and Host.
  assert.equal(sameOrigin('http://evil.example:4322', 'evil.example:4322'), false)
  assert.equal(sameOrigin(undefined, 'evil.example:4322'), false)
  assert.equal(sameOrigin('http://127.0.0.1:4322', '127.0.0.1:4322'), true)
})
