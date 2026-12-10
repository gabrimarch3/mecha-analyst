import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mecha Analyst · Meta Beyblade X",
  description: "Presenze a podio e trend del meta competitivo di Beyblade X, a cura di Mecha Roster.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it">
      <body className="min-h-screen">
        <header className="border-b border-zinc-800">
          <nav className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3 text-sm">
            <Link href="/" className="font-semibold text-orange-400">
              🌀 Mecha Analyst
            </Link>
            <Link href="/" className="text-zinc-300 hover:text-white">
              Meta
            </Link>
            <Link href="/wbo" className="text-zinc-300 hover:text-white">
              Classifica WBO
            </Link>
            <Link href="/qualita" className="text-zinc-300 hover:text-white">
              Qualità dati
            </Link>
          </nav>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
      </body>
    </html>
  );
}
