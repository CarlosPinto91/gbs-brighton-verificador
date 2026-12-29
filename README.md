# GBS Brighton Verificador — v2.4

Sistema clínico de soporte para clasificación diagnóstica del **Síndrome de Guillain-Barré (SGB)** basado en los criterios Brighton Collaboration. Produce un nivel de certeza Brighton (1–5) mediante un motor 100% determinístico.

---

## ⚕️ Advertencia clínica

> Esta herramienta es de **soporte para clasificación Brighton** en contextos de farmacovigilancia y epidemiología clínica.
> **No reemplaza el juicio clínico profesional.**
> No apta para toma de decisiones terapéuticas sin evaluación médica especializada.
> El LLM solo extrae variables desde texto libre — **no diagnostica ni toma decisiones clínicas**.

---

## Inicio rápido

Usa Node.js 20.9 o superior con npm para Next.js. Para las pruebas, el análisis estático y el formato instala [Bun](https://bun.com/docs/installation) 1.5.0 (versión de `.bun-version`). El despliegue conserva `package-lock.json` y el runtime de Node.js.

```bash
npm ci
cp .env.example .env.local   # agregar al menos una API key
npm run dev                  # → http://localhost:3000
```

Obtener API key gratuita: [openrouter.ai/keys](https://openrouter.ai/keys) → agregar como `OPENROUTER_API_KEY` en `.env.local`.

---

## Niveles de certeza Brighton (v2.4)

| Nivel | Etiqueta | Criterio de activación |
|-------|----------|----------------------|
| **1** | Caso confirmado (máxima certeza) | Clínica completa + NCS/EMG compatible + LCR completo |
| **2** | Caso probable (certeza alta) | Clínica completa + soporte paraclínico parcial (EMG **o** LCR) |
| **3** | Caso sospechoso (certeza moderada) | Clínica completa, sin soporte paraclínico |
| **4** | Información insuficiente | ≥1 criterio esencial en `unknown` (no se puede afirmar ni descartar) |
| **5** | No es un caso | Dx alternativo confirmado (`alternative_diagnosis_present = "yes"`) **o** un criterio clínico esencial confirmado ausente (`= "no"`) con información suficiente |

> **Cambio v2.4 (corrección clínica):** se restaura el marco Brighton estándar para la distinción Nivel 4 vs 5. **Nivel 4 = información insuficiente** (hay `unknown`). **Nivel 5 = no es un caso**: información suficiente que **no** cumple la definición. Esto incluye, además del diagnóstico alternativo confirmado, los casos en que un criterio clínico esencial está confirmado como ausente (p. ej., todos los criterios en `no`). El diagnóstico alternativo confirmado sigue siendo una exclusión "dura" (prevalece incluso sobre `unknown`).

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

## Verificación con Bun

Ejecuta `bun run verify` para comprobar el proyecto sin modificar los archivos fuente. No requiere servidor ni claves. Los 45 casos de clasificación y los 5 de consistencia importan directamente `lib/brighton.ts`.

```bash
bun test             # 50 casos del motor
bun lint             # Análisis estático
bun check            # Tipos de TypeScript
bun fmt --check      # Comprobar formato
bun fmt              # Aplicar formato
```

La prueba de extracción y carga se lanza aparte con `bun run test:extraction`. Necesita el servidor en `localhost:3000` con un proveedor configurado y consume cuota. Incluye la prueba de bloqueo de datos contradictorios.

### Cómo repetir la comparación

Desde esta rama y después de `npm ci`, prepara una copia limpia de la revisión anterior en una carpeta nueva. El script mide las dos versiones en el mismo equipo, sin contactar al servidor. Ejecuta una ronda de calentamiento y calcula la mediana de otras 11 rondas con el orden alternado.

```bash
git worktree add --detach ../anterior e435228
npm ci --prefix ../anterior --ignore-scripts
node scripts/compare-bun.mjs ../anterior
```

La prueba anterior usaba una réplica en JavaScript. El informe incluye esa misma réplica ejecutada con Bun como control y las nuevas pruebas del motor real. Para comparar los verificadores de tipos se usa el mismo código anterior, sin caché incremental.

---

## Stack

- **Framework:** Next.js 16 (App Router, Turbopack)
- **Lenguaje:** TypeScript 5
- **Estilos:** Tailwind CSS + CSS custom properties
- **Validación:** Zod
- **LLMs:** Groq / OpenRouter / Mistral / NVIDIA NIM (carrera paralela — gana el más rápido)

---

## Despliegue en Vercel

El proyecto está listo para producción. Pasos:

1. **Sube el código a GitHub** (sin `.env.local` — está protegido por `.gitignore`).
   ```bash
   git add .
   git commit -m "Deploy: GBS Brighton Verificador"
   git push origin main
   ```

2. **Importa el repo en Vercel** → [vercel.com/new](https://vercel.com/new). Detecta Next.js automáticamente.

3. **Configura las variables de entorno** en Vercel → *Project Settings → Environment Variables*.
   Agrega al menos una API key (las mismas de tu `.env.local`):

   | Variable | Valor |
   |----------|-------|
   | `GROQ_API_KEY` | tu key de Groq (recomendado — el más rápido) |
   | `GROQ_MODEL` | `llama-3.3-70b-versatile` |
   | `OPENROUTER_API_KEY` | tu key de OpenRouter |
   | `OPENROUTER_MODEL` | `meta-llama/llama-3.3-70b-instruct:free` |
   | `MISTRAL_API_KEY` | tu key de Mistral |
   | `MISTRAL_MODEL` | `mistral-small-latest` |
   | `NVIDIA_API_KEY` | tu key de NVIDIA |
   | `NVIDIA_MODEL` | `meta/llama-3.3-70b-instruct` |

   > Márcalas para los entornos *Production*, *Preview* y *Development*.

4. **Deploy.** Vercel ejecuta `next build` y publica.

### Seguridad de las API keys
- Las keys **viven solo en variables de entorno del servidor** (nunca en el bundle del cliente).
- Toda llamada LLM ocurre en el API Route `app/api/extract/route.ts` (runtime Node.js), que corre en el servidor de Vercel.
- El cliente solo recibe el `ChatbotAnalysisResult` ya procesado — nunca la key ni el raw del LLM.
- `.env.local` está en `.gitignore` y `.vercelignore`: no se sube al repo ni al deploy.
- **Nunca** pongas keys reales en `.env.example` ni en código.

### Velocidad en producción
- El API Route está fijado a **runtime Node.js** (`export const runtime = "nodejs"`) porque el cliente usa `node:dns` para forzar DNS público (corrige hosts que algunos resolutores rechazan).
- Región fijada a `iad1` (US East) en `vercel.json` — cercana a la mayoría de proveedores LLM, baja latencia.
- Carrera paralela entre los 4 proveedores: el agente responde a la misma velocidad que en local (~1-3s típico).
- `maxDuration: 30s` da holgura sin colgar la función (el timeout interno por proveedor es 12s).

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
│   ├── brighton.ts             # ⚠️ Motor Brighton determinístico v2.4
│   ├── openrouter.ts           # Cliente multi-proveedor LLM (carrera paralela)
│   ├── dns-resolver.ts         # Fuerza DNS público en el servidor
│   ├── types.ts                # Tipos del dominio clínico
│   └── utils.ts                # Utilidades
├── tests/brighton.test.ts      # Pruebas del motor real (sin servidor)
├── scripts/compare-bun.mjs     # Medición de tiempos frente a e435228
├── test_extraction.mjs         # Tests E2E de extracción
├── vercel.json                 # Config de despliegue (región + maxDuration)
├── AGENTS.md                   # Guía operativa para agentes LLM
└── .env.example
```

---

## Para agentes LLM

Ver [`AGENTS.md`](./AGENTS.md) — instrucciones completas de arquitectura, reglas del motor Brighton, restricciones de seguridad y FAQ operativo.

---

*Brighton Collaboration · GBS Case Definition:* https://brightoncollaboration.us/guillain-barre-syndrome/

*Elaborado por Carlos Andrés Pinto Díaz MD, MPH*
