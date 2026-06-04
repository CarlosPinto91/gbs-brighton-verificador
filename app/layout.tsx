import type { Metadata } from "next";
import { Fraunces, IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";

// Display serif expresiva (titulares) — carácter editorial/clínico
const fraunces = Fraunces({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  style: ["normal", "italic"],
  variable: "--font-display",
  display: "swap",
});

// Cuerpo: grotesca técnica, legible y con personalidad clínica
const plexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

// Monoespaciada para etiquetas, kickers y datos
const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-mono",
  display: "swap",
});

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
    <html
      lang="es"
      className={`${fraunces.variable} ${plexSans.variable} ${plexMono.variable}`}
      suppressHydrationWarning
    >
      <body className="font-sans antialiased">
        {children}
      </body>
    </html>
  );
}
