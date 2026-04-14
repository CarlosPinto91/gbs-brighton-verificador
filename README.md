# GBS Brighton Verificador — v2.3

Sistema clínico de soporte para clasificación diagnóstica del **Síndrome de Guillain-Barré (SGB)** basado en los criterios Brighton Collaboration. Produce un nivel de certeza Brighton (1–5) mediante un motor 100% determinístico.

---

## ⚕️ Advertencia clínica

> Esta herramienta es de **soporte para clasificación Brighton** en contextos de farmacovigilancia y epidemiología clínica.
> **No reemplaza el juicio clínico profesional.**
> No apta para toma de decisiones terapéuticas sin evaluación médica especializada.
> El LLM solo extrae variables desde texto libre — **no diagnostica ni toma decisiones clínicas**.

---

## Inicio rápido

```bash
npm install
cp .env.example .env.local   # agregar al menos una API key
npm run dev                  # → http://localhost:3000
```

Obtener API key gratuita: [openrouter.ai/keys](https://openrouter.ai/keys) → agregar como `OPENROUTER_API_KEY` en `.env.local`.

---

## Niveles de certeza Brighton (v2.3)

| Nivel | Etiqueta | Criterio de activación |
|-------|----------|----------------------|
| **1** | Caso confirmado (máxima certeza) | Clínica completa + NCS/EMG compatible + LCR completo |
| **2** | Caso probable (certeza alta) | Clínica completa + soporte paraclínico parcial (EMG **o** LCR) |
| **3** | Caso sospechoso (certeza moderada) | Clínica completa, sin soporte paraclínico |
| **4** | Información insuficiente | Criterio esencial en `unknown` **o** criterio en `no` sin dx alternativo |
| **5** | Diagnóstico alternativo confirmado | **Exclusivamente:** `alternative_diagnosis_present = "yes"` |

> **Cambio v2.3:** El Nivel 5 ya no se activa por falla de criterios clínicos. Solo se activa ante diagnóstico alternativo explícitamente confirmado.

---

## Módulos

### Formulario manual
- 12 variables Brighton con toggle `Sí / No / ?` (desconocido)
- Clasificación instantánea sin API (100% determinística en cliente)
- Exportación JSON auditada

### Agente clínico de IA
- Ingesta de texto clínico libre (historia, evolución, paraclínicos)
- LLM extrae las 12 variables con cita textual de evidencia
- Motor Brighton determinístico clasifica el resultado
- Validación de consistencia previa (bloquea si hay contradicciones)

---

## Arquitectura por capas

```
Texto libre (Agente IA)   |   Formulario manual
         │                            │
         ▼                            ▼
 app/api/extract/route.ts         classifyBrighton()
  ├─ validateConsistency()             (client-side)
  ├─ extractWithLLM()
  └─ classifyBrighton()
              │
              ▼
         BrightonResult
    (nivel, criterios, motivos)
```

**Regla de seguridad:** Las API keys nunca llegan al cliente. Toda la extracción LLM ocurre en el API Route server-side.

---

## Variables de entorno (.env.local)

| Variable | Proveedor | Notas |
|----------|-----------|-------|
| `OPENROUTER_API_KEY` | OpenRouter | Key gratuita disponible |
| `OPENROUTER_MODEL` | OpenRouter | Default: `meta-llama/llama-3.3-70b-instruct:free` |
| `MISTRAL_API_KEY` | Mistral | Alternativa |
| `MISTRAL_MODEL` | Mistral | Default: `mistral-small-latest` |
| `NVIDIA_API_KEY` | NVIDIA NIM | Alternativa de alta capacidad |
| `NVIDIA_MODEL` | NVIDIA NIM | Default: `meta/llama-3.3-70b-instruct` |

El sistema intenta los proveedores en orden con reintentos automáticos. El formulario manual **no requiere API key**.

---

## Tests

```bash
# Suite determinística (no requiere servidor): 45 casos
node test_brighton.mjs

# Tests de extracción LLM (requiere servidor activo en :3000)
node test_extraction.mjs
```

---

## Stack

- **Framework:** Next.js 16 (App Router, Turbopack)
- **Lenguaje:** TypeScript 5
- **Estilos:** Tailwind CSS + CSS custom properties
- **Validación:** Zod
- **LLMs:** OpenRouter / Mistral / NVIDIA NIM (fallback en cascada)

---

## Estructura del proyecto

```
├── app/
│   ├── api/extract/route.ts    # API Route server-side (LLM + validación)
│   ├── globals.css
│   ├── layout.tsx
│   └── page.tsx                # Tabs: Formulario · Agente IA
├── components/
│   ├── BrightonForm.tsx         # Formulario manual
│   ├── BrightonResultPanel.tsx  # Panel de resultado (reutilizable)
│   └── ClinicalChatbot.tsx      # Agente clínico con extracción LLM
├── lib/
│   ├── brighton.ts             # ⚠️ Motor Brighton determinístico v2.3
│   ├── openrouter.ts           # Cliente multi-proveedor LLM
│   ├── types.ts                # Tipos del dominio clínico
│   └── utils.ts                # Utilidades
├── test_brighton.mjs           # 45 tests del motor (sin servidor)
├── test_extraction.mjs         # Tests E2E de extracción
├── AGENTS.md                   # Guía operativa para agentes LLM
└── .env.example
```

---

## Para agentes LLM

Ver [`AGENTS.md`](./AGENTS.md) — instrucciones completas de arquitectura, reglas del motor Brighton, restricciones de seguridad y FAQ operativo.

---

*Brighton Collaboration · GBS Case Definition:* https://brightoncollaboration.us/guillain-barre-syndrome/

*Elaborado por Carlos Andrés Pinto Díaz MD, MPH*
