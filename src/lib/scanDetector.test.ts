import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ScanDetector } from './scanDetector'

function feedAll(d: ScanDetector, keys: string[], start: number, gap: number) {
  return keys.map((k, i) => d.feed(k, start + i * gap))
}

test('scanner burst (5ms apart) ending in Enter yields the code', () => {
  const d = new ScanDetector()
  const r = feedAll(d, [...'6901234', 'Enter'], 1000, 5)
  assert.equal(r[0], 'pass')
  assert.equal(r[1], 'pass')
  assert.equal(r[2], 'start')
  assert.ok(r.slice(3, 7).every((x) => x === 'swallow'))
  assert.deepEqual(r[7], { code: '6901234' })
})

test('human typing (150ms apart) is never intercepted', () => {
  const d = new ScanDetector()
  const r = feedAll(d, [...'36', 'Enter'], 1000, 150)
  assert.deepEqual(r, ['pass', 'pass', 'pass'])
})

test('two fast keys then a pause are left alone', () => {
  const d = new ScanDetector()
  assert.deepEqual([d.feed('1', 0), d.feed('2', 10), d.feed('Enter', 400)], ['pass', 'pass', 'pass'])
})

test('a new burst after a pause starts fresh', () => {
  const d = new ScanDetector()
  feedAll(d, [...'111', 'Enter'], 0, 5)
  const r = feedAll(d, [...'222', 'Enter'], 5000, 5)
  assert.deepEqual(r[3], { code: '222' })
})

test('non-printable keys reset the burst', () => {
  const d = new ScanDetector()
  d.feed('1', 0); d.feed('2', 5); d.feed('3', 10)
  assert.equal(d.feed('Shift', 12), 'pass')
  assert.equal(d.feed('Enter', 14), 'pass')
})
