import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CartError, checkReturnUrl, parseCartInput, priceCart } from '../src/services/cart.ts'
import { sampleProducts } from './memory-repo.ts'

const code = (fn: () => unknown) => {
  try {
    fn()
  } catch (e) {
    assert.ok(e instanceof CartError)
    return e.code
  }
  assert.fail('expected a CartError')
}

test('parseCartInput merges duplicates and rejects bad input', () => {
  assert.deepEqual(parseCartInput({ items: [{ productId: 'p1', quantity: 1 }, { productId: 'p1', quantity: 2 }] }), [{ productId: 'p1', quantity: 3 }])
  assert.equal(code(() => parseCartInput({ items: [] })), 'empty_cart')
  assert.equal(code(() => parseCartInput({ items: [{ productId: 'p1', quantity: 0 }] })), 'bad_quantity')
  assert.equal(code(() => parseCartInput({ items: [{ productId: 'p1', quantity: 1.5 }] })), 'bad_quantity')
  assert.equal(code(() => parseCartInput({ items: [{ quantity: 1 }] })), 'bad_item')
  assert.equal(code(() => parseCartInput({ items: [{ productId: 'p1', quantity: 60 }, { productId: 'p1', quantity: 60 }] })), 'bad_quantity')
})

test('priceCart uses database prices and checks stock, status and currency', () => {
  const cart = priceCart([{ productId: 'p1', quantity: 2 }, { productId: 'p2', quantity: 1 }], sampleProducts(), 'usd')
  assert.equal(cart.total, 3700)
  assert.equal(cart.itemCount, 3)
  assert.equal(code(() => priceCart([{ productId: 'p1', quantity: 6 }], sampleProducts(), 'usd')), 'out_of_stock')
  assert.equal(code(() => priceCart([{ productId: 'p3', quantity: 1 }], sampleProducts(), 'usd')), 'unavailable')
  assert.equal(code(() => priceCart([{ productId: 'nope', quantity: 1 }], sampleProducts(), 'usd')), 'unavailable')
  assert.equal(code(() => priceCart([{ productId: 'p4', quantity: 1 }], sampleProducts(), 'usd')), 'currency')
})

test('checkReturnUrl only allows configured origins', () => {
  const allowed = ['http://localhost:4377', 'https://shop.example']
  assert.equal(checkReturnUrl('https://shop.example/thanks?x=1', allowed), 'https://shop.example/thanks?x=1')
  assert.equal(code(() => checkReturnUrl('https://shop.example.evil.com/', allowed)), 'bad_return_url')
  assert.equal(code(() => checkReturnUrl('javascript:alert(1)', allowed)), 'bad_return_url')
  assert.equal(code(() => checkReturnUrl(undefined, allowed)), 'bad_return_url')
})
