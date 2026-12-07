import { existsSync } from "node:fs";
import path from "node:path";
import type { CSSProperties } from "react";

import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Geist, Geist_Mono } from "next/font/google";

import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const cormorant = Cormorant_Garamond({
  variable: "--font-cormorant",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  display: "swap",
});

const PHOTO_NAMES = ["pagoda.jpg", "pagoda.jpeg", "pagoda.png", "pagoda.webp"];

/** Use the user's photo when present, otherwise the bundled ink-wash illustration. */
function pagodaImage(): string {
  const photo = PHOTO_NAMES.find((name) =>
    existsSync(path.join(process.cwd(), "public", "images", name)),
  );
  return photo ? `/images/${photo}` : "/images/pagoda.svg";
}

export const metadata: Metadata = {
  title: "Mandarin HSK · 汉语",
  description: "Learn Mandarin with HSK 3.0 vocabulary, spaced repetition and tone feedback.",
};

export const viewport: Viewport = {
  themeColor: "#f4ecdd",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const pagoda = pagodaImage();

  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${cormorant.variable}`}
    >
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Noto+Serif+SC:wght@400;500;600;700&display=swap"
        />
      </head>
      <body
        className="min-h-full antialiased"
        style={{ "--pagoda-image": `url("${pagoda}")` } as CSSProperties}
      >
        <div className="site-background" aria-hidden="true" />
        <div className="site-veil" aria-hidden="true" />
        <div className="relative z-10 flex min-h-screen flex-col">{children}</div>
      </body>
    </html>
  );
}
