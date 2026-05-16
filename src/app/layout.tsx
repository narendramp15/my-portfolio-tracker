import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CAS Portfolio Viewer",
  description: "View your Indian mutual fund holdings from a CAS PDF",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
