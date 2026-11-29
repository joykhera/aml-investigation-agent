import type { Metadata } from "next";
import { Caveat, IBM_Plex_Mono, IBM_Plex_Sans, Newsreader } from "next/font/google";
import "./globals.css";

const sans = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-plex-sans" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-mono" });
const hand = Caveat({ subsets: ["latin"], weight: ["400", "600", "700"], variable: "--font-hand" });
const serif = Newsreader({ subsets: ["latin"], weight: ["500", "600"], variable: "--font-serif-display" });

export const metadata: Metadata = {
  title: "AML Investigation Agent",
  description: "An AI agent that turns a fragmented bank investigation into a case file you can verify. Built by Joy Khera for Arva AI.",
};

// Applies a saved theme before paint, so there is no flash.
const themeScript = `try{var t=localStorage.getItem("theme");if(t)document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className={`${sans.variable} ${mono.variable} ${serif.variable} ${hand.variable}`}>{children}</body>
    </html>
  );
}
