'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { formatMoney } from '@/lib/money'
import { useCart } from '../cart-context'

export default function CheckoutPage() {
  const { cart, refresh } = useCart()
  const router = useRouter()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function placeOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/checkout', {
        method: 'POST',
        body: JSON.stringify({ email: form.get('email'), cardNumber: form.get('cardNumber') }),
      })
      const body = await response.json()
      if (!response.ok) {
        throw new Error(body.error)
      }
      router.push(`/orders/${body.orderId}`)
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : 'The order could not be placed. Try again.')
      setBusy(false)
    }
  }

  return (
    <>
      <h1>Checkout</h1>
      {!cart && <p>Loading cart…</p>}
      {cart && (
        <form onSubmit={placeOrder}>
          <label>
            Email
            <input name="email" type="email" autoComplete="email" defaultValue={cart.user?.email} required />
          </label>
          <label>
            Card number
            <input name="cardNumber" inputMode="numeric" autoComplete="off" required />
          </label>
          <p className="hint">This is a demo. Use 4242 4242 4242 4242, never a real card.</p>
          {error && <p role="alert">{error}</p>}
          <button disabled={busy}>{busy ? 'Placing order…' : 'Place order'}</button>
          {cart.count > 0 && <p>You will pay {formatMoney(cart.totalCents)}.</p>}
        </form>
      )}
    </>
  )
}
