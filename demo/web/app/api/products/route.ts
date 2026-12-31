import { pool } from '@/lib/db'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { rows } = await pool.query(
    'select id, name, description, price_cents as "priceCents" from products order by id',
  )
  return Response.json({ products: rows })
}
