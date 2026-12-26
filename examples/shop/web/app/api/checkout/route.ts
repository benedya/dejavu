import { after } from 'next/server'
import { currentCartId } from '@/lib/cart'
import { confirmOrder, createOrder } from '@/lib/orders'

export async function POST(request: Request) {
  const { email, cardNumber } = await request.json().catch(() => ({}))
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+$/.test(email))
    return Response.json({ error: 'Enter a valid email address' }, { status: 400 })
  // The card is only checked for shape. It is never stored or sent anywhere.
  if (typeof cardNumber !== 'string' || !/^\d{16}$/.test(cardNumber.replace(/\s/g, '')))
    return Response.json({ error: 'Enter a 16-digit card number' }, { status: 400 })

  const cartId = await currentCartId()
  const orderId = cartId && (await createOrder(cartId, email))
  if (!orderId) return Response.json({ error: 'Your cart is empty' }, { status: 400 })

  after(() => confirmOrder(orderId).catch((error) => console.error(`Order ${orderId} was not confirmed:`, error)))
  return Response.json({ orderId }, { status: 201 })
}
