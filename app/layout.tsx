import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Subconjuntos latinos de Google Fonts. Compilar sin descargas externas en Vercel.
// Licencias SIL OFL en public/licenses.
const fraunces = localFont({
  src: [
    { path: "./fonts/fraunces-latin.woff2", weight: "400 900", style: "normal" },
    { path: "./fonts/fraunces-latin-italic.woff2", weight: "400 900", style: "italic" },
  ],
  adjustFontFallback: "Times New Roman",
  variable: "--font-display",
  display: "swap",
});

// Cuerpo: grotesca técnica, legible y con personalidad clínica
const plexSans = localFont({
  src: "./fonts/ibm-plex-sans-latin.woff2",
  weight: "300 700",
  style: "normal",
  variable: "--font-sans",
  display: "swap",
});

// Monoespaciada para etiquetas, kickers y datos
const plexMono = localFont({
  src: [
    { path: "./fonts/ibm-plex-mono-latin-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-mono-latin-500.woff2", weight: "500", style: "normal" },
  ],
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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="es"
      className={`${fraunces.variable} ${plexSans.variable} ${plexMono.variable}`}
      suppressHydrationWarning
    >
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
