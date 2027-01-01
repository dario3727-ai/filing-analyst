import { Analytics } from "@vercel/analytics/next";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { FilingPanelProvider } from "@/components/filing-panel";
import { LoadBar } from "@/components/load-bar";
import { Suspense } from "react";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Filer",
  description: "Read annual reports: numbers checked against XBRL, answers cited.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {/* The 10-K panel and its book button work on every page, and keep their place between pages. */}
        <FilingPanelProvider>
          {/* A company loading in the background shows its progress here, whatever page is open. */}
          <Suspense fallback={null}>
            <LoadBar />
          </Suspense>
          {children}
        </FilingPanelProvider>
	<Analytics />
      </body>
    </html>
  );
}
