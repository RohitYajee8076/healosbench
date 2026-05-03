import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "HEALOSBENCH - Eval Dashboard",
  description: "Clinical extraction evaluation harness",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="bg-gray-950 text-gray-100 min-h-screen">
        <nav className="border-b border-gray-800 px-6 py-4">
          <div className="max-w-7xl mx-auto flex items-center gap-6">
            <a href="/" className="text-xl font-bold text-white">
              HEALOSBENCH
            </a>
            <a href="/" className="text-gray-400 hover:text-white text-sm">
              Runs
            </a>
            <a
              href="/compare"
              className="text-gray-400 hover:text-white text-sm"
            >
              Compare
            </a>
          </div>
        </nav>
        <main className="max-w-7xl mx-auto px-6 py-6">{children}</main>
      </body>
    </html>
  );
}
