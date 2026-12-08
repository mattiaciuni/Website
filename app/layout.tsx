import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource/oswald/400.css";
import "@fontsource/oswald/500.css";
import "@fontsource/oswald/600.css";
import "@fontsource/oswald/700.css";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL || "http://localhost:3000"),
  title: {
    default: "Riverside RP — Portale Ufficiale",
    template: "%s · Riverside RP",
  },
  description:
    "Il portale ufficiale di Riverside RP. Accedi con Discord, completa la verifica, invia il background, richiedi la whitelist e candidati ai bandi della città.",
  keywords: ["Riverside RP", "FiveM", "roleplay", "whitelist", "GTA RP", "server RP italiano"],
  openGraph: {
    title: "Riverside RP — La tua storia. Le tue scelte. La tua città.",
    description:
      "Entra a far parte di Riverside RP: costruisci il tuo personaggio, scrivi la tua storia e diventa protagonista di una nuova realtà Roleplay.",
    type: "website",
    locale: "it_IT",
    siteName: "Riverside RP",
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#05070c",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it" className="dark">
      <body className="min-h-screen bg-ink-950 antialiased">{children}</body>
    </html>
  );
}
