import { pool } from '@/lib/db'

// Order ids are guessable, so this returns nothing that identifies the customer.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { rows } = /^\d{1,9}$/.test(id)
    ? await pool.query('select id, status, total_cents as "totalCents" from orders where id = $1', [id])
    : { rows: [] }
  return rows[0] ? Response.json(rows[0]) : Response.json({ error: 'Order not found' }, { status: 404 })
}
