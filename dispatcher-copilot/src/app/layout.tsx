import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Dispatcher Copilot — FieldPulse',
  description: 'AI-Powered Route & Schedule Optimization',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
