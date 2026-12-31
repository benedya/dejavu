'use client'

import { useParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { formatMoney } from '@/lib/money'

interface Order {
  id: number
  status: string
  totalCents: number
}

export default function OrderPage() {
  const { id } = useParams<{ id: string }>()
  const [order, setOrder] = useState<Order | null>(null)
  const [missing, setMissing] = useState(false)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    let stopped = false
    async function load() {
      const response = await fetch(`/api/orders/${id}`).catch(() => null)
      if (stopped) {
        return
      }
      if (response?.status === 404) {
        return setMissing(true)
      }
      const next: Order | null = response?.ok ? await response.json() : null
      if (stopped) {
        return
      }
      if (next) {
        setOrder(next)
      }
      if (next?.status !== 'confirmed') {
        timer = setTimeout(load, 1000)
      }
    }
    void load()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [id])

  if (missing) {
    return <h1>Order not found</h1>
  }
  if (!order) {
    return <p>Loading order…</p>
  }
  return (
    <>
      <h1>Thank you</h1>
      <p>
        Order #{order.id} for {formatMoney(order.totalCents)}
      </p>
      <p>
        Status: <strong data-testid="order-status">{order.status}</strong>
      </p>
    </>
  )
}
