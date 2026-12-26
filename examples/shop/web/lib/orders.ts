import { pool } from './db'

/** Turns the cart into a pending order. Returns null when the cart is empty. */
export async function createOrder(cartId: string, email: string, userId: number | null): Promise<number | null> {
  const client = await pool.connect()
  try {
    await client.query('begin')
    // The lock makes a double-clicked "Place order" create one order, not two.
    await client.query('select 1 from carts where id = $1 for update', [cartId])
    const { rows: items } = await client.query<{ product_id: number; quantity: number; price_cents: number }>(
      `select i.product_id, i.quantity, p.price_cents
         from cart_items i join products p on p.id = i.product_id where i.cart_id = $1`,
      [cartId],
    )
    if (items.length === 0) {
      await client.query('rollback')
      return null
    }
    const total = items.reduce((sum, item) => sum + item.quantity * item.price_cents, 0)
    const { rows } = await client.query<{ id: number }>(
      'insert into orders (customer_email, user_id, total_cents) values ($1, $2, $3) returning id',
      [email, userId, total],
    )
    for (const item of items) {
      await client.query(
        'insert into order_items (order_id, product_id, quantity, price_cents) values ($1, $2, $3, $4)',
        [rows[0].id, item.product_id, item.quantity, item.price_cents],
      )
    }
    await client.query('delete from cart_items where cart_id = $1', [cartId])
    await client.query('commit')
    return rows[0].id
  } catch (error) {
    await client.query('rollback')
    throw error
  } finally {
    client.release()
  }
}

/**
 * Runs after the response is sent, like a job queue would: pretend to capture the payment,
 * then mark the order confirmed.
 */
export async function confirmOrder(orderId: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 1500))
  await pool.query("update orders set status = 'confirmed' where id = $1", [orderId])
}
