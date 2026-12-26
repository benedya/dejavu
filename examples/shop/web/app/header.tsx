'use client'

import Link from 'next/link'
import { useCart } from './cart-context'

export function Header() {
  const { cart } = useCart()
  return (
    <header>
      <Link href="/catalog" className="brand">Demo Shop</Link>
      <nav>
        <Link href="/catalog">Catalog</Link>
        <Link href="/cart">
          Cart{' '}
          <span className="badge" data-testid="cart-count" data-cart-id={cart?.id ?? ''}>{cart?.count ?? 0}</span>
        </Link>
      </nav>
    </header>
  )
}
