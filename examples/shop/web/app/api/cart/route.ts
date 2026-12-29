import { currentCartId, ensureCartId, loadCart } from '@/lib/cart'
import { pool } from '@/lib/db'

export async function GET() {
  return Response.json(await loadCart(await currentCartId()))
}

export async function POST(request: Request) {
  const { productId } = await request.json().catch(() => ({}))
  const known =
    Number.isInteger(productId) && (await pool.query('select 1 from products where id = $1', [productId])).rowCount
  if (!known) {
    return Response.json({ error: 'Unknown product' }, { status: 400 })
  }

  const cartId = await ensureCartId()
  await pool.query(
    `insert into cart_items (cart_id, product_id, quantity) values ($1, $2, 1)
     on conflict (cart_id, product_id) do update set quantity = cart_items.quantity + 1`,
    [cartId, productId],
  )
  return Response.json(await loadCart(cartId))
}

/** Removes one product, or every product when the body has no productId. */
export async function DELETE(request: Request) {
  const { productId } = await request.json().catch(() => ({}))
  if (productId !== undefined && !Number.isInteger(productId)) {
    return Response.json({ error: 'Unknown product' }, { status: 400 })
  }
  const cartId = await currentCartId()
  if (cartId && productId === undefined) {
    await pool.query('delete from cart_items where cart_id = $1', [cartId])
  } else if (cartId) {
    await pool.query('delete from cart_items where cart_id = $1 and product_id = $2', [cartId, productId])
  }
  return Response.json(await loadCart(cartId))
}
