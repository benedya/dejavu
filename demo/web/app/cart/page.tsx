'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { formatMoney } from '@/lib/money'
import { useCart } from '../cart-context'

export default function CartPage() {
  const { cart, change } = useCart()
  const router = useRouter()

  return (
    <>
      <div className="row">
        <h1>Your cart</h1>
        {cart && (
          <button className="quiet" onClick={() => change('DELETE')}>
            Empty cart
          </button>
        )}
      </div>
      {!cart && <p>Loading cart…</p>}
      {cart?.count === 0 && (
        <p>
          Your cart is empty. <Link href="/catalog">Browse the catalog</Link>
        </p>
      )}
      {cart && cart.count > 0 && (
        <>
          <ul className="lines">
            {cart.items.map((item) => (
              <li key={item.productId} className="row" data-testid="cart-item">
                <span>
                  {item.quantity} × {item.name}
                </span>
                <span className="row">
                  {formatMoney(item.quantity * item.priceCents)}
                  <button
                    className="quiet"
                    aria-label={`Remove ${item.name}`}
                    onClick={() => change('DELETE', item.productId)}
                  >
                    Remove
                  </button>
                </span>
              </li>
            ))}
          </ul>
          <div className="row total">
            <strong>
              Total <span data-testid="cart-total">{formatMoney(cart.totalCents)}</span>
            </strong>
            <button onClick={() => router.push('/checkout')}>Checkout</button>
          </div>
        </>
      )}
    </>
  )
}
