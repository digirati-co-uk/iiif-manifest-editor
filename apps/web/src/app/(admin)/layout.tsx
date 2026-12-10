import "./admin.css";
import type { Metadata } from "next";
import { Inter } from "next/font/google";

// Separate root layout: no analytics, editor styles or workspace packages on operator pages.
const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Release approvals · Manifest Editor",
  robots: { index: false, follow: false },
  icons: { icon: "/favicon-32x32.png" },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${inter.className} min-h-screen bg-me-50 text-slate-900 antialiased`}>{children}</body>
    </html>
  );
}
