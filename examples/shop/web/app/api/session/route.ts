import { currentUser, signIn, signOut } from '@/lib/session'

export async function GET() {
  return Response.json({ user: await currentUser() })
}

export async function POST(request: Request) {
  const { email, password } = await request.json().catch(() => ({}))
  const user = typeof email === 'string' && typeof password === 'string' ? await signIn(email, password) : null
  // The same answer for an unknown email and a wrong password, so the form does not reveal who has an account.
  if (!user) {
    return Response.json({ error: 'Wrong email or password' }, { status: 401 })
  }
  return Response.json({ user })
}

export async function DELETE() {
  await signOut()
  return Response.json({ user: null })
}
