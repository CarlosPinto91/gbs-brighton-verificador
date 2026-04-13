# GBS Brighton Verificador

Sistema clínico de verificación diagnóstica del **Síndrome de Guillain-Barré (SGB)** usando la definición Brighton Collaboration. Clasificación determinística en 5 niveles de certeza.

---

## ⚕️ Advertencia clínica

> Esta herramienta es un sistema de **soporte para clasificación Brighton** en contextos de farmacovigilancia y ESAVI.  
> **No reemplaza el juicio clínico profesional.**  
> No apta para toma de decisiones terapéuticas sin evaluación médica especializada.  
> El LLM solo extrae variables desde texto libre — **no diagnostica ni toma decisiones clínicas**.

---

## Arquitectura por capas

```
Capa 1 → Ingesta         (texto libre o formulario manual)
Capa 2 → Extracción LLM  (openai/gpt-oss-20b:free via OpenRouter)
Capa 3 → Normalización   (→ Ternary: yes | no | unknown)
Capa 4 → Completitud     (variables faltantes, inconsistencias)
Capa 5 → Motor Brighton  (100% determinístico — lib/brighton.ts)
Capa 6 → Respuesta       (nivel, criterios, evidencia, JSON export)
```

**Regla crítica:** El LLM **solo** extrae variables estructuradas desde texto. La clasificación Brighton ocurre en `lib/brighton.ts` — código determinístico, auditable, sin LLM.

---

## Módulos

### Formulario manual (Vista 1)
- 12 variables Brighton con toggle `yes / no / unknown`
- Agrupadas por categoría: Criterios clínicos · Diagnóstico alternativo · LCR · NCS/EMG
- Clasificación inmediata al presionar "Clasificar Brighton"
- Exportación JSON del caso

### Chatbot clínico (Vista 2)
- Paste de texto clínico libre (historia clínica, LCR, EMG, etc.)
- LLM extrae las 12 variables con evidencia textual
- Motor Brighton clasifica el resultado
- Reporte de completitud y evidencia por variable

---

## Niveles Brighton

| Nivel | Certeza | Criterio |
|-------|---------|----------|
| **1** | Confirmado (máxima) | Clínico completo + EMG + LCR |
| **2** | Probable (alta) | Clínico + soporte parcial (EMG O LCR) |
| **3** | Posible (moderada) | Clínico completo, sin paraclínico |
| **4** | Insuficiente | Información clínica insuficiente |
| **5** | No caso | Criterio de exclusión presente |

---

## Instalación

### 1. Clonar el repositorio

```bash
git clone <repo-url>
cd "chatbot SGB"
```

### 2. Instalar dependencias

```bash
npm install
```

### 3. Configurar variables de entorno

```bash
cp .env.example .env.local
```

Editar `.env.local`:

```env
OPENROUTER_API_KEY=sk-or-v1-xxxxxxxxxxxx
OPENROUTER_MODEL=openai/gpt-oss-20b:free
```

Obtener API key gratuita: [openrouter.ai/keys](https://openrouter.ai/keys)

### 4. Ejecutar en desarrollo

```bash
npm run dev
```

Abrir [http://localhost:3000](http://localhost:3000)

---

## Variables de entorno

| Variable | Descripción | Default |
|----------|-------------|---------|
| `OPENROUTER_API_KEY` | API key de OpenRouter (requerida para chatbot) | — |
| `OPENROUTER_MODEL` | Modelo LLM para extracción | `openai/gpt-oss-20b:free` |

> **Nota:** El formulario manual funciona sin API key. Solo el chatbot requiere OpenRouter.

---

## Stack tecnológico

- **Framework:** Next.js 15 (App Router)
- **Lenguaje:** TypeScript
- **Estilos:** Tailwind CSS + CSS custom properties
- **Validación:** Zod (schema del output LLM)
- **LLM:** OpenRouter → openai/gpt-oss-20b:free
- **API:** Next.js API Routes (server-side, API key segura)

---

## Estructura del proyecto

```
├── app/
│   ├── api/extract/route.ts   # API route — extracción LLM (server-side)
│   ├── globals.css            # Design system
│   ├── layout.tsx             # Root layout
│   └── page.tsx               # Página principal (tabs)
├── components/
│   ├── BrightonForm.tsx        # Módulo 1: Formulario manual
│   ├── ClinicalChatbot.tsx     # Módulo 2: Chatbot + análisis
│   └── BrightonResultPanel.tsx # Resultado Brighton (reutilizable)
├── lib/
│   ├── types.ts               # Tipos TypeScript (GBSBrightonForm, etc.)
│   ├── brighton.ts            # Motor Brighton DETERMINÍSTICO
│   ├── openrouter.ts          # Cliente OpenRouter (solo extracción)
│   └── utils.ts               # Utilidades UI y datos
├── .env.example               # Template de variables de entorno
└── README.md
```

---

## Esquema de datos

```typescript
type Ternary = "yes" | "no" | "unknown";

interface GBSBrightonForm {
  // Criterios clínicos
  limb_weakness_present: Ternary;
  weakness_bilateral: Ternary;
  weakness_flaccid: Ternary;
  reflexes_decreased_absent_in_weak_limbs: Ternary;
  monophasic_course: Ternary;
  nadir_12h_to_28d: Ternary;
  // Diagnóstico alternativo
  alternative_diagnosis_present: Ternary;
  // LCR
  csf_done: Ternary;
  csf_protein_elevated: Ternary;
  csf_wbc_lt_50: Ternary;
  // NCS/EMG
  ncs_emg_done: Ternary;
  ncs_emg_compatible_gbs: Ternary;
}
```

---

## Ejemplo de export JSON

```json
{
  "brighton_classification": {
    "level": 1,
    "label": "Nivel 1 — Caso confirmado (máxima certeza)",
    "criteria_met": ["Debilidad en miembros", "Bilateralidad", ...],
    "criteria_missing": [],
    "exclusion_reasons": [],
    "timestamp": "2026-04-13T17:00:00.000Z"
  },
  "exported_at": "2026-04-13T17:00:00.000Z",
  "system": "GBS Brighton Verificador v1.0"
}
```

---

*Brighton Collaboration · GBS Case Definition:* https://brightoncollaboration.us/guillain-barre-syndrome/
