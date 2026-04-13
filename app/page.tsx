"use client";

import { useState } from "react";
import dynamic from "next/dynamic";

// Lazy load tab content to reduce initial bundle
const BrightonForm = dynamic(() => import("@/components/BrightonForm"), {
  loading: () => (
    <div className="card p-12 flex items-center justify-center">
      <div className="spinner" />
    </div>
  ),
});

const ClinicalChatbot = dynamic(() => import("@/components/ClinicalChatbot"), {
  loading: () => (
    <div className="card p-12 flex items-center justify-center">
      <div className="spinner" />
    </div>
  ),
});

type Tab = "form" | "chatbot";

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<Tab>("form");

  return (
    <div className="min-h-screen flex flex-col">
      {/* ── Header ─────────────────────────────────────────── */}
      <header className="glass sticky top-0 z-50 border-b border-white/5">
        <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center text-white font-black text-sm"
              style={{
                background: "linear-gradient(135deg, #3b8cf8 0%, #8b5cf6 100%)",
                boxShadow: "0 4px 20px rgba(59,140,248,0.3)",
              }}
            >
              SGB
            </div>
            <div>
              <h1 className="text-base font-bold text-white leading-tight">
                Brighton Verificador
              </h1>
              <p className="text-xs text-slate-500">
                Síndrome de Guillain-Barré · Clasificación determinística
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium"
              style={{
                background: "rgba(16,185,129,0.1)",
                border: "1px solid rgba(16,185,129,0.25)",
                color: "#6ee7b7",
              }}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Motor determinístico activo
            </div>
          </div>
        </div>
      </header>

      {/* ── Hero section ────────────────────────────────────── */}
      <section className="border-b border-white/5">
        <div className="max-w-6xl mx-auto px-4 py-10">
          <div className="max-w-3xl">
            <div className="flex items-center gap-2 mb-3">
              <span className="text-xs font-semibold px-2.5 py-1 rounded-full"
                style={{
                  background: "rgba(59,140,248,0.12)",
                  border: "1px solid rgba(59,140,248,0.3)",
                  color: "#93c5fd",
                }}>
                Brighton Collaboration · Niveles 1–5
              </span>
              <span className="text-xs font-semibold px-2.5 py-1 rounded-full"
                style={{
                  background: "rgba(139,92,246,0.12)",
                  border: "1px solid rgba(139,92,246,0.3)",
                  color: "#c4b5fd",
                }}>
                LLM solo para extracción
              </span>
            </div>
            <h2 className="text-3xl font-bold text-white mb-3 leading-tight">
              Verificación diagnóstica de{" "}
              <span
                style={{
                  background: "linear-gradient(135deg, #3b8cf8, #8b5cf6)",
                  WebkitBackgroundClip: "text",
                  WebkitTextFillColor: "transparent",
                }}
              >
                Guillain-Barré
              </span>
            </h2>
            <p className="text-slate-400 text-sm leading-relaxed max-w-2xl">
              Sistema de clasificación Brighton auditable para uso en farmacovigilancia,
              ESAVI y validación regulatoria. El LLM extrae variables desde texto clínico
              libre; la clasificación Brighton es{" "}
              <strong className="text-slate-300">100% determinística en código</strong>.
            </p>
          </div>

          {/* Level legend */}
          <div className="flex gap-2 mt-6 flex-wrap">
            {([
              { level: 1, label: "Confirmado", color: "var(--level-1)" },
              { level: 2, label: "Probable", color: "var(--level-2)" },
              { level: 3, label: "Posible", color: "var(--level-3)" },
              { level: 4, label: "Insuficiente", color: "var(--level-4)" },
              { level: 5, label: "No caso", color: "var(--level-5)" },
            ] as { level: number; label: string; color: string }[]).map((l) => (
              <div
                key={l.level}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium"
                style={{
                  background: `${l.color}14`,
                  border: `1px solid ${l.color}33`,
                  color: l.color,
                }}
              >
                <span className="font-black">N{l.level}</span>
                <span className="opacity-70">·</span>
                <span>{l.label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Tab navigation ──────────────────────────────────── */}
      <div className="border-b border-white/5 sticky top-[61px] z-40 glass">
        <div className="max-w-6xl mx-auto px-4">
          <div className="flex gap-1 py-2">
            <button
              className={`tab-btn ${activeTab === "form" ? "active" : ""}`}
              onClick={() => setActiveTab("form")}
              id="tab-form"
            >
              <span>📋</span>
              <span>Formulario manual</span>
              <span className="hidden sm:inline text-xs opacity-60">Brighton validación</span>
            </button>
            <button
              className={`tab-btn ${activeTab === "chatbot" ? "active" : ""}`}
              onClick={() => setActiveTab("chatbot")}
              id="tab-chatbot"
            >
              <span>💬</span>
              <span>Chatbot clínico</span>
              <span className="hidden sm:inline text-xs opacity-60">Texto libre + LLM</span>
            </button>
          </div>
        </div>
      </div>

      {/* ── Main content ────────────────────────────────────── */}
      <main className="flex-1 max-w-6xl mx-auto w-full px-4 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left: Tab content */}
          <div className="lg:col-span-2">
            {activeTab === "form" ? (
              <div className="animate-fade-in">
                <div className="flex items-center gap-2 mb-5">
                  <span className="text-xl">📋</span>
                  <div>
                    <h2 className="font-semibold text-white">Formulario Brighton manual</h2>
                    <p className="text-xs text-slate-500">
                      Diligencia variables directamente · Clasificación instantánea
                    </p>
                  </div>
                </div>
                <BrightonForm />
              </div>
            ) : (
              <div className="animate-fade-in">
                <div className="flex items-center gap-2 mb-5">
                  <span className="text-xl">💬</span>
                  <div>
                    <h2 className="font-semibold text-white">Chatbot clínico</h2>
                    <p className="text-xs text-slate-500">
                      LLM extrae variables → Motor Brighton clasifica
                    </p>
                  </div>
                </div>
                <ClinicalChatbot />
              </div>
            )}
          </div>

          {/* Right: Info sidebar */}
          <div className="space-y-4">
            {/* Arquitectura */}
            <div className="card p-5">
              <p className="section-label mb-3">Arquitectura por capas</p>
              <div className="space-y-2">
                {[
                  { n: "1", label: "Ingesta", desc: "Texto libre o formulario", icon: "📥" },
                  { n: "2", label: "Extracción LLM", desc: "Variables estructuradas", icon: "🤖", highlight: true },
                  { n: "3", label: "Normalización", desc: "yes / no / unknown", icon: "⚙️" },
                  { n: "4", label: "Completitud", desc: "Faltantes + inconsistencias", icon: "🔍" },
                  { n: "5", label: "Motor Brighton", desc: "100% determinístico", icon: "⚡", accent: true },
                  { n: "6", label: "Respuesta", desc: "Nivel + evidencia + export", icon: "📊" },
                ].map((layer) => (
                  <div
                    key={layer.n}
                    className={`flex items-start gap-2.5 px-3 py-2 rounded-lg text-xs ${
                      layer.accent
                        ? "bg-brand-500/10 border border-brand-500/20"
                        : layer.highlight
                        ? "bg-purple-500/10 border border-purple-500/20"
                        : "bg-slate-800/50"
                    }`}
                  >
                    <span className="text-base shrink-0">{layer.icon}</span>
                    <div>
                      <span className="font-semibold text-slate-300">
                        Capa {layer.n}: {layer.label}
                      </span>
                      <div className="text-slate-500">{layer.desc}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Variables Brighton */}
            <div className="card p-5">
              <p className="section-label mb-3">Variables Brighton · Esquema</p>
              <div className="space-y-1">
                {([
                  ["C1–C6", "Criterios clínicos", "text-blue-400"],
                  ["D1", "Diagnóstico alternativo", "text-amber-400"],
                  ["L1–L3", "LCR", "text-purple-400"],
                  ["N1–N2", "NCS/EMG", "text-emerald-400"],
                ] as [string, string, string][]).map(([code, desc, color]) => (
                  <div key={code} className="flex items-center gap-2 text-xs">
                    <code className={`font-mono font-bold ${color} w-12 shrink-0`}>
                      {code}
                    </code>
                    <span className="text-slate-400">{desc}</span>
                  </div>
                ))}
              </div>
              <div className="mt-3 pt-3 border-t border-white/5 text-xs text-slate-500">
                Tipo: <code className="font-mono text-slate-400">Ternary</code> (yes | no | unknown)
              </div>
            </div>

            {/* Advertencia clínica */}
            <div
              className="rounded-xl p-4 text-xs"
              style={{
                background: "rgba(239,68,68,0.06)",
                border: "1px solid rgba(239,68,68,0.2)",
              }}
            >
              <div className="flex items-center gap-2 mb-2">
                <span>⚕️</span>
                <strong className="text-red-400">Advertencia clínica</strong>
              </div>
              <p className="text-slate-400 leading-relaxed">
                Este sistema es una herramienta de soporte para clasificación
                Brighton. No reemplaza el juicio clínico. No apto para toma
                de decisiones terapéuticas sin evaluación médica especializada.
              </p>
            </div>

            {/* Links */}
            <div className="card p-4">
              <p className="section-label mb-2">Referencia</p>
              <a
                href="https://brightoncollaboration.us/guillain-barre-syndrome/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-blue-400 hover:text-blue-300 transition-colors flex items-center gap-1"
              >
                Brighton Collaboration · GBS Case Definition
                <span>↗</span>
              </a>
            </div>
          </div>
        </div>
      </main>

      {/* ── Footer ──────────────────────────────────────────── */}
      <footer className="border-t border-white/5 mt-8">
        <div className="max-w-6xl mx-auto px-4 py-6 flex items-center justify-between gap-4 flex-wrap">
          <div className="text-xs text-slate-600">
            GBS Brighton Verificador · Motor Brighton determinístico · LLM solo para extracción
          </div>
          <div className="text-xs text-slate-700">
            openai/gpt-oss-20b:free vía OpenRouter
          </div>
        </div>
      </footer>
    </div>
  );
}
