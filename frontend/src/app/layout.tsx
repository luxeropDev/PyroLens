import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: { default: "MycoMine KZ", template: "%s · MycoMine KZ" },
  description: "Платформа предварительной научной оценки потенциала биоремедиации техногенных отходов Казахстана.",
};

const themeScript = `try{if(localStorage.getItem("mm-theme")==="light")document.documentElement.dataset.theme="light"}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body><Providers>{children}</Providers></body>
    </html>
  );
}
