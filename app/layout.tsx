import type { Metadata, Viewport } from "next";
import { Geist_Mono } from "next/font/google";
import "./globals.css";

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Ezra Maätoke",
  description: "Portfolio of Ezra Maätoke — Art Director and Designer.",
};

export const viewport: Viewport = {
  viewportFit: "cover",
  colorScheme: "light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistMono.variable} h-full antialiased`}
    >
      {/* Adobe Fonts (Typekit) kit for Helvetica Neue — the site's primary
          sans-serif (see the `body` font-family in globals.css). `precedence`
          is what makes React 19 treat this as a managed stylesheet resource:
          it hoists the tag into <head> and dedupes it, instead of rendering
          a plain <link> wherever it happens to sit in the tree (which, for
          an element outside an explicit <head>, the browser's own HTML
          parsing rules can otherwise relocate into <body>). Not self-hosted:
          Adobe serves the actual font files from use.typekit.net at request
          time. */}
      <link rel="stylesheet" href="https://use.typekit.net/xzz5zjj.css" precedence="default" />
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
