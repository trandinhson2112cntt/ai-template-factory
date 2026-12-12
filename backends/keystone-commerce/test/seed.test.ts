import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parsePrice, productsFromSite, slugify } from '../seed/seed.ts'

test('prices from AI site copy', () => {
  assert.equal(parsePrice('$19.99', 'usd'), 1999)
  assert.equal(parsePrice('$1,299', 'usd'), 129900)
  assert.equal(parsePrice('120.000đ', 'vnd'), 120000)
  assert.equal(parsePrice('', 'usd'), null)
  assert.equal(slugify('Cà phê Đà Lạt 250g'), 'ca-phe-da-lat-250g')
  const site = { screens: [{ sections: [{ role: 'product_grid', content: { items: [{ title: 'A', price: '$5' }, { title: '' }] } }, { role: 'hero', content: { items: [{ title: 'B' }] } }] }] }
  assert.deepEqual(productsFromSite(site, 'usd').map(p => [p.name, p.price]), [['A', 500]])
})
