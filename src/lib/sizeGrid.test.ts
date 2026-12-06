import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cellKey, compareSizes, gridItems } from './sizeGrid'

test('sizes sort by common size order, unknown sizes last', () => {
  assert.deepEqual(['XL', '均码', 'S', 'M', '170/88A'].sort(compareSizes), ['S', 'M', 'XL', '均码', '170/88A'])
})

test('grid items keep only cells with a quantity, in row then column order', () => {
  const qty = { [cellKey('白色', 'M')]: '5', [cellKey('白色', 'S')]: '3', [cellKey('粉色', 'S')]: '', [cellKey('粉色', 'M')]: ' 2 ' }
  const r = gridItems(['白色', '粉色'], ['S', 'M'], qty)
  assert.deepEqual(r.items, [
    { color: '白色', size: 'S', qty: 3 },
    { color: '白色', size: 'M', qty: 5 },
    { color: '粉色', size: 'M', qty: 2 },
  ])
  assert.equal(r.total, 10)
  assert.deepEqual(r.invalid, [])
})

test('full-width digits are accepted', () => {
  assert.equal(gridItems(['白色'], ['S'], { [cellKey('白色', 'S')]: '１２' }).items[0].qty, 12)
})

test('non-integer, zero-or-less or over 9999 cells are reported invalid', () => {
  const qty = { [cellKey('白色', 'S')]: '1.5', [cellKey('白色', 'M')]: '-2', [cellKey('白色', 'L')]: '10000', [cellKey('白色', 'XL')]: 'abc', [cellKey('白色', 'XXL')]: '0' }
  const r = gridItems(['白色'], ['S', 'M', 'L', 'XL', 'XXL'], qty)
  assert.deepEqual(r.items, [])
  assert.deepEqual(r.invalid, ['白色 / S', '白色 / M', '白色 / L', '白色 / XL'])
})
