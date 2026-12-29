'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useCart } from '../cart-context'

export default function LoginPage() {
  const { refresh } = useCart()
  const router = useRouter()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/session', {
        method: 'POST',
        body: JSON.stringify({ email: form.get('email'), password: form.get('password') }),
      })
      const body = await response.json()
      if (!response.ok) {
        throw new Error(body.error)
      }
      await refresh()
      router.push('/catalog')
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : 'You could not be signed in. Try again.')
      setBusy(false)
    }
  }

  return (
    <>
      <h1>Sign in</h1>
      <form onSubmit={signIn}>
        <label>
          Email
          <input name="email" type="email" autoComplete="username" required />
        </label>
        <label>
          Password
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="hint">Demo users are listed in the shop's README.</p>
      </form>
    </>
  )
}
