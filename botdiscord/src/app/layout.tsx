import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import "./riverside-ui.css";

export const metadata: Metadata = {
  title: "Riverside Management",
  description: "Pannello amministrativo per la gestione del Discord di Riverside RP",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `
          (() => {
            let preference;
            try { preference = localStorage.getItem('riverside.theme'); } catch {}
            document.documentElement.dataset.riversideTheme =
              preference === 'dark' || preference === 'light' ? preference :
                matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
          })();
        ` }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
