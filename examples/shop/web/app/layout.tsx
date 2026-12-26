import type { Metadata } from 'next'
import { CartProvider } from './cart-context'
import { Header } from './header'
import './globals.css'

export const metadata: Metadata = { title: 'Demo Shop', description: 'A small shop for trying out Dejavu' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <CartProvider>
          <Header />
          <main>{children}</main>
        </CartProvider>
      </body>
    </html>
  )
}
