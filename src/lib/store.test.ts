import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pickValidStore } from './storePick'
import type { Store } from '../../shared/types'

const st = (id: number, status: 'active' | 'inactive' = 'active'): Store => ({ id, name: `店${id}`, status, created_at: '' })

test('nothing saved with several stores defaults to the first active store (一店)', () => {
  assert.equal(pickValidStore(null, [st(1), st(2)]), 1)
})

test('first store deactivated: default skips to the next active store', () => {
  assert.equal(pickValidStore(null, [st(1, 'inactive'), st(2), st(3)]), 2)
})

test('saved store missing falls back to the first active store', () => {
  assert.equal(pickValidStore(3, [st(1), st(2)]), 1)
})

test('saved store that was deactivated falls back to the first active store', () => {
  assert.equal(pickValidStore(2, [st(1), st(2, 'inactive')]), 1)
})

test('valid saved store is kept', () => {
  assert.equal(pickValidStore(2, [st(1), st(2)]), 2)
})

test('no active store at all yields null (shows add-store screen)', () => {
  assert.equal(pickValidStore(null, []), null)
  assert.equal(pickValidStore(1, [st(1, 'inactive')]), null)
})
