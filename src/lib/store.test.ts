import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pickValidStore } from './storePick'
import type { Store } from '../../shared/types'

const st = (id: number, status: 'active' | 'inactive' = 'active'): Store => ({ id, name: `店${id}`, status, created_at: '' })

test('saved store missing from active stores yields null', () => {
  assert.equal(pickValidStore(3, [st(1), st(2)]), null)
})

test('single active store is auto-selected when nothing saved', () => {
  assert.equal(pickValidStore(null, [st(1)]), 1)
})

test('saved store that was deactivated yields null', () => {
  assert.equal(pickValidStore(2, [st(1), st(2, 'inactive')]), null)
})

test('valid saved store is kept', () => {
  assert.equal(pickValidStore(2, [st(1), st(2)]), 2)
})

test('nothing saved with several stores yields null', () => {
  assert.equal(pickValidStore(null, [st(1), st(2)]), null)
})
