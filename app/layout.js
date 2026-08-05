import './globals.css'
import { Toaster } from 'sonner'

export const metadata = {
  title: 'Regulars — Recipe Costing',
  description: 'Premium recipe costing and pricing for specialty cafés.',
}

export default function RootLayout({ children }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className="antialiased bg-background text-foreground">
        {children}
        <Toaster
          theme="dark"
          position="bottom-right"
          toastOptions={{
            style: {
              background: '#1A1A1A',
              border: '1px solid #2a2a2a',
              color: '#f2f2f2',
            },
          }}
        />
      </body>
    </html>
  )
}
