import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const sans = localFont({ src: [{ path: "./fonts/plex-sans-400.woff2", weight: "400 600" }], variable: "--font-plex-sans" });
const mono = localFont({ src: [{ path: "./fonts/plex-mono-400.woff2", weight: "400" }, { path: "./fonts/plex-mono-500.woff2", weight: "500" }], variable: "--font-plex-mono" });
const hand = localFont({ src: [{ path: "./fonts/caveat-400.woff2", weight: "400 700" }], variable: "--font-hand" });
const serif = localFont({ src: [{ path: "./fonts/newsreader-500.woff2", weight: "500 600" }], variable: "--font-serif-display" });

export const metadata: Metadata = {
  title: "AML Investigation Agent",
  description: "An AI agent that turns a fragmented bank investigation into a case file you can verify. Built by Joy Khera.",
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
