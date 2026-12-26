import { cookies } from 'next/headers'
import { pool } from './db'

const COOKIE = 'cart_id'
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

export interface CartItem {
  productId: number
  name: string
  quantity: number
  priceCents: number
}
export interface Cart {
  id: string | null
  items: CartItem[]
  count: number
  totalCents: number
}

export async function currentCartId(): Promise<string | null> {
  const value = (await cookies()).get(COOKIE)?.value
  return value && UUID.test(value) ? value : null
}

export async function ensureCartId(): Promise<string> {
  const id = (await currentCartId()) ?? crypto.randomUUID()
  await pool.query('insert into carts (id) values ($1) on conflict do nothing', [id])
  ;(await cookies()).set(COOKIE, id, { httpOnly: true, sameSite: 'lax', path: '/' })
  return id
}

export async function loadCart(id: string | null): Promise<Cart> {
  if (!id) return { id, items: [], count: 0, totalCents: 0 }
  const { rows } = await pool.query<CartItem>(
    `select p.id as "productId", p.name, i.quantity, p.price_cents as "priceCents"
       from cart_items i join products p on p.id = i.product_id
      where i.cart_id = $1 order by p.id`,
    [id],
  )
  return {
    id,
    items: rows,
    count: rows.reduce((sum, item) => sum + item.quantity, 0),
    totalCents: rows.reduce((sum, item) => sum + item.quantity * item.priceCents, 0),
  }
}
