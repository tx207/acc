import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Genshin Farm Manager",
  description: "Ghi chép, quản lý và tính toán tài nguyên farm nhiều tài khoản Genshin Impact.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi">
      <body className="bg-slate-100 text-slate-900 antialiased">{children}</body>
    </html>
  );
}