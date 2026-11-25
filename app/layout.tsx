import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TurGuessr",
  description: "Gjett sted, år og måned",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full">
      <body className="min-h-full flex flex-col bg-slate-900 text-slate-100">{children}</body>
    </html>
  );
}
