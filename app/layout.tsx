import { Analytics } from '@vercel/analytics/next'
import { Geist, Geist_Mono } from 'next/font/google'
import type { Metadata, Viewport } from 'next'
import './globals.css'
import { Footer } from '@/components/footer'

const geist = Geist({ subsets: ['latin'], variable: '--font-geist' })
const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono' })
export const metadata: Metadata = { metadataBase: new URL('https://fucklog.fr'), title: 'FuckLog — Observatoire citoyen', description: 'Dossiers, données et carte : explorez une démonstration fictive de l’observatoire citoyen FuckLog.', openGraph: { title: 'FuckLog — Observatoire citoyen', description: 'Dossiers, données et carte : une démonstration fictive.', locale: 'fr_FR', type: 'website' }, robots: { index: false, follow: false } }
export const viewport: Viewport = { themeColor: '#161616' }
export default function RootLayout({children}: Readonly<{children: React.ReactNode}>) { return <html lang="fr" className={`${geist.variable} ${geistMono.variable} bg-background motion-safe:scroll-smooth`}><body id="top" className="flex min-h-dvh flex-col bg-background font-sans text-foreground antialiased"><div className="grow">{children}</div><Footer/>{process.env.NODE_ENV === 'production' && <Analytics/>}</body></html> }
