import type { Metadata } from "next";

export const metadata: Metadata = {
  title: 'Simple Chat App',
  description: 'A basic chat application',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" style={{ height: "100%", margin: 0, padding: 0 }}>
      <body style={{ height: "100%", margin: 0, padding: 0 }}>{children}</body>
    </html>
  )
}
