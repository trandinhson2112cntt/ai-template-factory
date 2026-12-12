// Seed products: `npm run seed` (demo products) or `npm run seed -- path/to/site.json`
// (takes the product_grid items the AI generated, so the shop matches the site).
// Existing slugs are left alone, so it is safe to run twice.
import fs from 'node:fs'
import { getContext } from '@keystone-6/core/context'
import config from '../keystone.ts'
import * as PrismaModule from '../generated/prisma/client.ts'
import { env } from '../src/env.ts'

type SeedProduct = { name: string; price: number; description: string; image: string; stock: number | null }

const ZERO_DECIMAL = ['vnd', 'jpy', 'krw']
const demo: SeedProduct[] = [
  { name: 'Ethiopia Yirgacheffe 250g', price: 1890, description: 'Hoa nhài, cam bergamot, rang sáng.', image: '', stock: 40 },
  { name: 'Colombia Huila 250g', price: 1590, description: 'Caramel, táo đỏ, cân bằng.', image: '', stock: 40 },
  { name: 'Đà Lạt Arabica 250g', price: 1290, description: 'Sô-cô-la sữa, hạt dẻ.', image: '', stock: 60 },
  { name: 'Espresso Blend 1kg', price: 4200, description: 'Đậm, ít chua, hợp pha máy.', image: '', stock: 20 },
  { name: 'Phin nhôm', price: 690, description: 'Phin truyền thống 2 người.', image: '', stock: null },
  { name: 'Gift box', price: 3900, description: 'Hai túi 250g và một phin.', image: '', stock: 10 },
]

/** "$19.99" -> 1999 (usd), "120.000đ" -> 120000 (vnd), "" -> null */
export function parsePrice(text: string | undefined, currency: string): number | null {
  if (!text) return null
  const digits = text.replace(/[^\d.,]/g, '')
  if (!digits) return null
  if (ZERO_DECIMAL.includes(currency)) return Number(digits.replace(/[.,]/g, ''))
  const m = digits.match(/^(.*?)[.,](\d{2})$/)
  return m ? Number(m[1].replace(/[.,]/g, '')) * 100 + Number(m[2]) : Number(digits.replace(/[.,]/g, '')) * 100
}

export function productsFromSite(site: any, currency: string): SeedProduct[] {
  const out: SeedProduct[] = []
  for (const screen of site.screens ?? []) {
    for (const section of screen.sections ?? []) {
      if (section.role !== 'product_grid') continue
      for (const it of section.content?.items ?? []) {
        if (!it.title) continue
        out.push({
          name: it.title,
          price: parsePrice(it.price, currency) ?? 1000,
          description: it.description ?? '',
          image: it.media?.src?.startsWith('http') ? it.media.src : '',
          stock: null,
        })
      }
    }
  }
  return out
}

export const slugify = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'product'

if (import.meta.main) {
  const file = process.argv[2]
  const items = file ? productsFromSite(JSON.parse(fs.readFileSync(file, 'utf8')), env.currency) : demo
  const context = getContext(config, PrismaModule).sudo()
  let created = 0
  for (const [i, p] of items.entries()) {
    const slug = slugify(p.name)
    if (await context.db.Product.findOne({ where: { slug } })) continue
    await context.db.Product.createOne({
      data: { name: p.name, slug, price: p.price, currency: env.currency, description: p.description, image: p.image, stock: p.stock, status: 'active', sortOrder: i },
    })
    created++
  }
  console.log(`Seeded ${created} product(s) (${items.length - created} already there)`)
  await context.prisma.$disconnect()
}
