"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";

const BrightonForm = dynamic(() => import("@/components/BrightonForm"), {
  loading: () => (
    <div className="card p-12 flex items-center justify-center">
      <div
        className="spinner"
        style={{ borderColor: "var(--brand-primary)", borderTopColor: "transparent" }}
      />
    </div>
  ),
});

const ClinicalChatbot = dynamic(() => import("@/components/ClinicalChatbot"), {
  loading: () => (
    <div className="card p-12 flex items-center justify-center">
      <div
        className="spinner"
        style={{ borderColor: "var(--brand-primary)", borderTopColor: "transparent" }}
      />
    </div>
  ),
});

type Tab = "form" | "chatbot";

const LEVELS = [
  {
    level: 1,
    label: "Confirmado",
    color: "var(--level-1)",
    tooltip: "Nivel 1 — Caso confirmado: cumple todos los criterios clínicos, de LCR y NCS/EMG.",
  },
  {
    level: 2,
    label: "Probable",
    color: "var(--level-2)",
    tooltip:
      "Nivel 2 — Caso probable: cumple criterios clínicos y de LCR, pero sin NCS/EMG compatible o no realizado.",
  },
  {
    level: 3,
    label: "Sospechoso",
    color: "var(--level-3)",
    tooltip:
      "Nivel 3 — Caso sospechoso: cumple criterios clínicos, pero LCR y NCS/EMG no disponibles o incompletos.",
  },
  {
    level: 4,
    label: "Insuficiente",
    color: "var(--level-4)",
    tooltip: "Nivel 4 — Caso con información insuficiente para cumplir con cualquier nivel de certeza.",
  },
  {
    level: 5,
    label: "No es un caso",
    color: "var(--level-5)",
    tooltip:
      "Nivel 5 — No es un caso: con información suficiente, no cumple la definición de SGB (diagnóstico alternativo confirmado, o un criterio clínico esencial confirmado como ausente).",
  },
];

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<Tab>("form");

  // Cambio de pestaña con View Transition nativa (fallback transparente si no hay soporte)
  const switchTab = (tab: Tab) => {
    if (tab === activeTab) return;
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => void;
    };
    if (typeof doc.startViewTransition === "function") {
      doc.startViewTransition(() => setActiveTab(tab));
    } else {
      setActiveTab(tab);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* ── Header ───────────────────────────────────────────── */}
      <header className="glass sticky top-0 z-50">
        <div className="app-shell py-3 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="brand-mark w-10 h-10 rounded-xl text-sm shrink-0">SGB</div>
            <div>
              <h1 className="text-base font-bold leading-tight" style={{ color: "var(--text-primary)" }}>
                Verificador Brighton · SGB
              </h1>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Nivel de certeza diagnóstica
              </p>
            </div>
          </div>

          <span className="glass-pill">
            <span className="live-dot" />
            Motor determinístico activo
          </span>
        </div>
      </header>

      {/* ── Hero / bloque introductorio SGB ───────────────────── */}
      <section className="hero">
        <div className="app-shell pt-6 pb-12 sm:pt-8 sm:pb-14 lg:pt-10 lg:pb-16">
          <div className="hero-grid hero-rise">
            {/* Columna izquierda: kicker + título + niveles */}
            <div>
              <div className="flex items-center gap-3 mb-5 flex-wrap">
                <span className="kicker">Brighton Collaboration</span>
                <span className="glass-pill">Niveles 1–5</span>
                <span className="glass-pill">Herramienta educativa</span>
              </div>

              <h2 className="hero-title mb-7">
                Verificador de la definición de caso de Brighton para el{" "}
                <span className="text-gradient">Síndrome de Guillain-Barré</span>
              </h2>

              {/* Leyenda de niveles con tooltip */}
              <div className="flex gap-2 flex-wrap">
                {LEVELS.map((l) => (
                  <div key={l.level} className="group relative level-pill">
                    <span className="level-dot" style={{ background: l.color }} />
                    <span style={{ color: "var(--text-primary)", fontWeight: 600 }}>Nivel {l.level}</span>
                    <span style={{ color: "var(--text-muted)" }}>·</span>
                    <span style={{ color: "var(--text-secondary)" }}>{l.label}</span>
                    <span
                      className="pointer-events-none absolute left-0 top-full mt-2 z-50 text-xs leading-relaxed rounded-xl shadow-lg opacity-0 group-hover:opacity-100 transition-opacity duration-150"
                      style={{
                        background: "var(--ink)",
                        color: "var(--surface-base)",
                        border: "1px solid rgba(255,255,255,0.1)",
                        padding: "0.6rem 0.85rem",
                        width: "240px",
                        boxShadow: "0 12px 28px rgba(0,0,0,0.28)",
                        fontWeight: 400,
                        fontFamily: "var(--font-sans), sans-serif",
                      }}
                    >
                      {l.tooltip}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Columna derecha: definición clínica */}
            <div
              className="rounded-xl p-6 text-sm leading-relaxed card"
              style={{ color: "var(--text-secondary)" }}
            >
              <strong
                style={{
                  color: "var(--text-primary)",
                  fontFamily: "var(--font-display), serif",
                  fontSize: "1.1rem",
                  display: "block",
                  marginBottom: "0.5rem",
                }}
              >
                ¿Qué es el Síndrome de Guillain-Barré?
              </strong>
              <p>
                El Síndrome de Guillain-Barré (SGB) es una polirradiculoneuropatía inflamatoria aguda de
                origen autoinmune, caracterizada por debilidad muscular progresiva, simétrica y bilateral,
                generalmente de inicio en los miembros inferiores con ascenso posterior. Se acompaña de
                disminución o ausencia de reflejos osteotendinosos en los miembros afectados. La evolución es
                monofásica, con un nadir que ocurre entre 12 horas y 28 días desde el inicio de los síntomas.
                En el líquido cefalorraquídeo es frecuente la disociación albuminocitológica (proteínas
                elevadas con celularidad normal), y los estudios de neuroconducción suelen mostrar un patrón
                compatible. La Brighton Collaboration establece cinco niveles de certeza diagnóstica (1 a 5)
                para su uso en farmacovigilancia, vigilancia de ESAVI y estudios epidemiológicos.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ── Tab navigation ────────────────────────────────────── */}
      <div
        className="sticky top-[57px] z-40"
        style={{
          background: "color-mix(in oklab, var(--surface-card) 82%, transparent)",
          backdropFilter: "blur(16px) saturate(1.6)",
          WebkitBackdropFilter: "blur(16px) saturate(1.6)",
          borderBottom: "1px solid var(--border-subtle)",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        <div className="app-shell py-2.5">
          <div className="segmented">
            <button
              className={`tab-btn ${activeTab === "form" ? "active" : ""}`}
              onClick={() => switchTab("form")}
              id="tab-form"
            >
              <span>📋</span>
              <span>Formulario manual</span>
              <span className="hidden sm:inline text-xs opacity-60">Validación nivel de certeza</span>
            </button>
            <button
              className={`tab-btn ${activeTab === "chatbot" ? "active" : ""}`}
              onClick={() => switchTab("chatbot")}
              id="tab-chatbot"
            >
              <span>🧠</span>
              <span>Asistente clínico de IA</span>
              <span className="hidden sm:inline text-xs opacity-60">Validación nivel de certeza</span>
            </button>
          </div>
        </div>
      </div>

      {/* ── Main content ──────────────────────────────────────── */}
      <main className="flex-1 app-shell w-full py-8 sm:py-10">
        <div className="work-grid">
          {/* Columna principal */}
          <div className="min-w-0">
            {activeTab === "form" ? (
              <div className="animate-fade-in">
                <div className="flex items-center gap-3 mb-5">
                  <div className="brand-mark w-11 h-11 rounded-xl text-lg">📋</div>
                  <div>
                    <h2 className="font-bold text-lg" style={{ color: "var(--text-primary)" }}>
                      Formulario Brighton manual
                    </h2>
                    <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                      Diligencia las variables directamente · Clasificación instantánea
                    </p>
                  </div>
                </div>
                <BrightonForm />
              </div>
            ) : (
              <div className="animate-fade-in">
                <div className="flex items-center gap-3 mb-5">
                  <div className="brand-mark w-11 h-11 rounded-xl text-lg shrink-0">🧠</div>
                  <div>
                    <h2 className="font-bold text-lg leading-snug" style={{ color: "var(--text-primary)" }}>
                      Asistente clínico de IA · validación de certeza diagnóstica
                    </h2>
                    <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                      La IA extrae variables del texto y verifica el nivel de certeza Brighton
                    </p>
                  </div>
                </div>
                <ClinicalChatbot />
              </div>
            )}
          </div>

          {/* Columna lateral */}
          <div className="work-aside space-y-4">
            {/* Advertencia clínica */}
            <div
              className="card accent-card p-5 text-sm"
              style={{ ["--brand-primary" as string]: "var(--level-5)" }}
            >
              <p className="section-label mb-3 flex items-center gap-1.5" style={{ color: "var(--level-5)" }}>
                <span>⚕️</span> Advertencia clínica
              </p>
              <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                Esta herramienta es de soporte para clasificación Brighton. No reemplaza el juicio clínico ni
                la evaluación médica especializada.
              </p>
            </div>

            {/* Referencia */}
            <div className="card accent-card p-5">
              <p className="section-label mb-3">Referencia</p>
              <a
                href="https://brightoncollaboration.org/guillain-barre-and-miller-fisher-syndromes-2/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-medium flex items-center gap-1 transition-colors"
                style={{ color: "var(--brand-primary)" }}
              >
                Brighton Collaboration · GBS &amp; MFS Case Definition
                <span>↗</span>
              </a>
              <p className="text-sm mt-2 leading-relaxed" style={{ color: "var(--text-muted)" }}>
                Definición de caso para estudios de farmacovigilancia y epidemiología clínica.
              </p>
            </div>

            {/* Cómo usar */}
            <div className="card p-5">
              <p className="section-label mb-3">¿Cómo funciona?</p>
              <div className="space-y-3 text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                <div className="flex gap-3 items-start">
                  <span className="step-index shrink-0">1</span>
                  <span>
                    <strong>Formulario:</strong> complete directamente las variables clínicas para
                    clasificación instantánea.
                  </span>
                </div>
                <div className="flex gap-3 items-start">
                  <span className="step-index shrink-0">2</span>
                  <span>
                    <strong>Asistente de IA:</strong> pegue texto clínico libre; la IA extrae y verifica el
                    nivel de certeza diagnóstica.
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* ── Footer institucional ──────────────────────────────── */}
      <footer className="app-footer">
        <div style={{ maxWidth: "48rem", margin: "0 auto" }}>
          <p className="flex items-center justify-center flex-wrap gap-x-3 gap-y-2">
            <a
              href="https://www.linkedin.com/in/carlos-andres-pinto-diaz/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-3 no-underline group"
              aria-label="Perfil de LinkedIn de Carlos Andrés Pinto Díaz"
            >
              <Image
                src="/Mi-foto.webp"
                alt="Carlos Andrés Pinto Díaz"
                width={52}
                height={52}
                className="rounded-full object-cover shrink-0 transition-transform group-hover:scale-105"
                style={{
                  border: "2px solid var(--border-strong)",
                  boxShadow: "var(--shadow-sm)",
                  width: 52,
                  height: 52,
                }}
              />
              <span
                className="underline"
                style={{
                  fontFamily: "var(--font-display), serif",
                  fontSize: "1.15rem",
                  fontWeight: 600,
                  color: "var(--text-primary)",
                  textDecorationColor: "var(--border-strong)",
                  textUnderlineOffset: "4px",
                }}
              >
                Carlos Andrés Pinto Díaz MD, MPH
              </span>
            </a>
          </p>
          <p style={{ marginTop: "0.25rem" }}>
            Esta herramienta es de uso exclusivamente educativo y demostrativo. No sustituye el juicio
            clínico, el diagnóstico médico ni la toma de decisiones en salud.
          </p>
        </div>
      </footer>
    </div>
  );
}
