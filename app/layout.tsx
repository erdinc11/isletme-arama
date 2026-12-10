import type { Metadata } from "next";
import "./globals.css";
import "./admin.css";

export const metadata: Metadata = {
  title: "İşletme Arama | Türkiye İşletme Rehberi",
  description: "Türkiye’deki işletmeleri sektöre, bölgeye, ile ve ilçeye göre arayın. Adres, telefon ve web sitesi bilgilerini inceleyin.",
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="tr"><body>{children}</body></html>;
}
