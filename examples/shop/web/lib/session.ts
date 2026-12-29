import { cookies } from 'next/headers'
import { pool } from './db'

const COOKIE = 'session_id'
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

export interface User {
  id: number
  email: string
  name: string
}

/** The signed-in user, or null for a guest. */
export async function currentUser(): Promise<User | null> {
  const id = (await cookies()).get(COOKIE)?.value
  if (!id || !UUID.test(id)) {
    return null
  }
  const { rows } = await pool.query<User>(
    'select u.id, u.email, u.name from sessions s join users u on u.id = s.user_id where s.id = $1',
    [id],
  )
  return rows[0] ?? null
}

/** Checks the password and starts a session. Returns null when the email or the password is wrong. */
export async function signIn(email: string, password: string): Promise<User | null> {
  const { rows } = await pool.query<User>(
    'select id, email, name from users where email = lower($1) and password_hash = crypt($2, password_hash)',
    [email.trim(), password],
  )
  if (!rows[0]) {
    return null
  }
  const id = crypto.randomUUID()
  await pool.query('insert into sessions (id, user_id) values ($1, $2)', [id, rows[0].id])
  ;(await cookies()).set(COOKIE, id, { httpOnly: true, sameSite: 'lax', path: '/' })
  return rows[0]
}

export async function signOut(): Promise<void> {
  const store = await cookies()
  const id = store.get(COOKIE)?.value
  if (id && UUID.test(id)) {
    await pool.query('delete from sessions where id = $1', [id])
  }
  store.delete(COOKIE)
}
