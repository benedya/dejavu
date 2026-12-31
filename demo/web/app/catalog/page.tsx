'use client'

import { useEffect, useState } from 'react'
import { formatMoney } from '@/lib/money'
import { useCart } from '../cart-context'

interface Product {
  id: number
  name: string
  description: string
  priceCents: number
}

export default function CatalogPage() {
  const { change } = useCart()
  const [products, setProducts] = useState<Product[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    fetch('/api/products')
      .then((response) => (response.ok ? response.json() : Promise.reject(response.status)))
      .then((data) => setProducts(data.products))
      .catch(() => setFailed(true))
  }, [])

  return (
    <>
      <h1>Catalog</h1>
      {failed && <p role="alert">Products could not be loaded. Reload the page to try again.</p>}
      {!products && !failed && <p>Loading products…</p>}
      <ul className="grid">
        {products?.map((product) => (
          <li key={product.id} className="card" data-testid="product-card">
            <h2>{product.name}</h2>
            <p>{product.description}</p>
            <div className="row">
              <strong>{formatMoney(product.priceCents)}</strong>
              <button onClick={() => change('POST', product.id)}>Add to cart</button>
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}
