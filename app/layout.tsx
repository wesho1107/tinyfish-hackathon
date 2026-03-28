import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const serif = localFont({
  variable: "--font-display",
  src: "./fonts/TimesNewRoman.ttf",
});

const mono = localFont({
  variable: "--font-mono",
  src: "./fonts/SFNSMono.ttf",
});

export const metadata: Metadata = {
  title: "Matcha Intelligence Console",
  description:
    "Compare global ceremonial matcha prices, travel cost, and break-even thresholds in one Convex-backed workspace.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${serif.variable} ${mono.variable} h-full font-sans antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
