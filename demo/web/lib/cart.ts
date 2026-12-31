import { cookies } from 'next/headers'
import { pool } from './db'
import { currentUser, type User } from './session'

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
  /** Whose cart it is: the signed-in user, or null for a guest. */
  user: User | null
}

/** The signed-in user's cart, or else the guest cart in the cookie. */
export async function currentCartId(forUser?: User | null): Promise<string | null> {
  const user = forUser === undefined ? await currentUser() : forUser
  if (user) {
    const { rows } = await pool.query<{ id: string }>('select id from carts where user_id = $1', [user.id])
    return rows[0]?.id ?? null
  }
  const value = (await cookies()).get(COOKIE)?.value
  return value && UUID.test(value) ? value : null
}

export async function ensureCartId(): Promise<string> {
  const user = await currentUser()
  if (user) {
    await pool.query('insert into carts (id, user_id) values ($1, $2) on conflict (user_id) do nothing', [
      crypto.randomUUID(),
      user.id,
    ])
    return (await currentCartId(user))!
  }
  const id = (await currentCartId(null)) ?? crypto.randomUUID()
  await pool.query('insert into carts (id) values ($1) on conflict do nothing', [id])
  ;(await cookies()).set(COOKIE, id, { httpOnly: true, sameSite: 'lax', path: '/' })
  return id
}

export async function loadCart(id: string | null): Promise<Cart> {
  const user = await currentUser()
  if (!id) {
    return { id, items: [], count: 0, totalCents: 0, user }
  }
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
    user,
  }
}
