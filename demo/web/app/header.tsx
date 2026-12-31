'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCart } from './cart-context'

export function Header() {
  const { cart, refresh } = useCart()
  const router = useRouter()

  async function signOut() {
    await fetch('/api/session', { method: 'DELETE' })
    await refresh()
    router.push('/catalog')
  }

  return (
    <header>
      <Link href="/catalog" className="brand">
        Demo Shop
      </Link>
      <nav>
        <Link href="/catalog">Catalog</Link>
        <Link href="/cart">
          Cart{' '}
          <span className="badge" data-testid="cart-count" data-cart-id={cart?.id ?? ''}>
            {cart?.count ?? 0}
          </span>
        </Link>
        {cart?.user ? (
          <>
            <span data-testid="signed-in-as" data-user-id={cart.user.id}>
              {cart.user.name}
            </span>
            <button className="quiet" onClick={signOut}>
              Sign out
            </button>
          </>
        ) : (
          cart && <Link href="/login">Sign in</Link>
        )}
      </nav>
    </header>
  )
}
