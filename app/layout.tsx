import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "GBS Brighton Verificador | Síndrome de Guillain-Barré",
  description:
    "Sistema clínico de verificación diagnóstica del Síndrome de Guillain-Barré usando la definición Brighton Collaboration. Clasificación determinística por niveles 1–5.",
  keywords: [
    "Guillain-Barré",
    "Brighton",
    "SGB",
    "GBS",
    "diagnóstico",
    "farmacovigilancia",
    "ESAVI",
    "clasificación clínica",
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" className="dark">
      <body className={`${inter.variable} font-sans antialiased`}>
        {children}
      </body>
    </html>
  );
}
