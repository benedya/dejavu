'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { Cart } from '@/lib/cart'

interface CartState {
  cart: Cart | null
  /** Without a productId, DELETE empties the cart. */
  change: (method: 'POST' | 'DELETE', productId?: number) => Promise<void>
  refresh: () => Promise<void>
}

const CartContext = createContext<CartState | null>(null)

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [cart, setCart] = useState<Cart | null>(null)

  const last = useRef<Promise<void>>(Promise.resolve())

  // One request at a time. The first change creates the cart and its cookie, so a second one sent before that answer
  // arrives would create another cart and lose a product. It also keeps an old answer from replacing a newer one.
  const send = useCallback((init?: RequestInit) => {
    const request = last.current.then(async () => {
      const response = await fetch('/api/cart', init)
      if (response.ok) {
        setCart(await response.json())
      }
    })
    last.current = request.catch(() => {})
    return request
  }, [])

  const refresh = useCallback(() => send(), [send])
  const change = useCallback(
    (method: 'POST' | 'DELETE', productId?: number) => send({ method, body: JSON.stringify({ productId }) }),
    [send],
  )

  useEffect(() => void refresh(), [refresh])

  return <CartContext value={{ cart, change, refresh }}>{children}</CartContext>
}

export function useCart() {
  const value = useContext(CartContext)
  if (!value) {
    throw new Error('useCart must be used inside CartProvider')
  }
  return value
}
