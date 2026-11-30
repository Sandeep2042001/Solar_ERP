import type { Metadata, Viewport } from "next";
import { Inter, Source_Code_Pro } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const sourceCodePro = Source_Code_Pro({ variable: "--font-source-code-pro", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Padmanaabh Solar ERP", template: "%s · Padmanaabh Solar ERP" },
  description: "Leads to project closure for a solar EPC business",
  applicationName: "Padmanaabh Solar ERP",
  appleWebApp: { capable: true, title: "Padmanaabh ERP", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#0B1F3A",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${sourceCodePro.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
