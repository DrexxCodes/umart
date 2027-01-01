import { SplashScreen } from '@/components/splash-screen'
import { OfflineBanner } from '@/components/offline-banner'
import { AppFeel } from '@/components/app-feel'
import React from "react"
import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import { Analytics } from '@vercel/analytics/next'
// @ts-ignore: allow side-effect CSS import in Next.js app directory
import './globals.css'
import { Toaster } from 'sonner'
import { MobileGestures } from '@/components/mobile-gestures'
import { FooterWrapper } from '@/components/footer-wrapper'
import { ThemeProvider } from '@/components/theme-provider'
import { AuthProvider } from '@/components/auth-provider'
import { IosInstallPrompt } from '@/components/ios-install-prompt'
import { ServiceWorkerRegistrar } from '@/components/service-worker-registrar'
import { FcmPermissionPrompt } from '@/components/fcm-permission-prompt'

const _geist = Geist({ subsets: ["latin"] })
const _geistMono = Geist_Mono({ subsets: ["latin"] })

export const metadata: Metadata = {
  title: 'U Mart',
  description: 'A marketplace for students and communities',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Umart',
  },
  icons: {
    icon: [
      { url: '/icon-192x192.png', type: 'image/png' },
    ],
    apple: '/apple-icon.png',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: 'oklch(0.5 0.17 240)' },
    { media: '(prefers-color-scheme: dark)',  color: 'oklch(0.6 0.17 240)' },
  ],
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Runs before first paint so a reload doesn't flash the splash again */}
        <script dangerouslySetInnerHTML={{ __html: "try{if(sessionStorage.getItem('umart_splash_done'))document.documentElement.classList.add('splash-done')}catch(e){}" }} />
      </head>
      <body className="font-sans antialiased flex flex-col min-h-screen">
        <ThemeProvider>
          <AuthProvider>
            <div className="flex flex-col min-h-screen">
              <main id="app-main" className="flex-1">
                {children}
              </main>
              <FooterWrapper />
            </div>
          </AuthProvider>
        </ThemeProvider>
        <Analytics />
        {/* Registers firebase-messaging-sw.js */}
        <ServiceWorkerRegistrar />
        {/* Mounted globally so every signed-in device has a push token */}
        <AppFeel />
        <SplashScreen />
        <OfflineBanner />
        <FcmPermissionPrompt />
        <IosInstallPrompt />
        <MobileGestures />
        {/* Without this no toast() in the app is ever shown, including new-message alerts */}
        <Toaster position="top-center" richColors />
      </body>
    </html>
  )
}
