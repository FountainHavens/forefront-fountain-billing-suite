import type { Metadata } from "next";
import { Gelasio } from "next/font/google";
import { APP_NAME } from "@/lib/billing-format";
import "./globals.css";

const gelasio = Gelasio({
  variable: "--font-gelasio",
  weight: ["400", "700"],
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: APP_NAME,
  description: "Invoice and receipt generation for Forefront Development and Fountain Havens",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={gelasio.variable}>
      <body>{children}</body>
    </html>
  );
}
