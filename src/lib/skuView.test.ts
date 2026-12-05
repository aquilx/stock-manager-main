import { test } from 'node:test'
import assert from 'node:assert/strict'
import { centsToYuan, yuanToCents } from './skuView'

test('blank price stays null (price is optional)', () => {
  assert.equal(yuanToCents(''), null)
  assert.equal(yuanToCents('   '), null)
})

test('yuan text converts to integer cents', () => {
  assert.equal(yuanToCents('12.5'), 1250)
  assert.equal(yuanToCents(' 99 '), 9900)
  assert.equal(yuanToCents('0.1'), 10)
})

test('invalid or negative input becomes null', () => {
  assert.equal(yuanToCents('abc'), null)
  assert.equal(yuanToCents('-3'), null)
})

test('centsToYuan formats for inputs', () => {
  assert.equal(centsToYuan(null), '')
  assert.equal(centsToYuan(9900), '99')
  assert.equal(centsToYuan(1250), '12.50')
})
