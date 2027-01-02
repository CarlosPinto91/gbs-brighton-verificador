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
  ├─ extractFromClinicalText()        (client-side)
  ├─ validateConsistency()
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
| `GROQ_API_KEY` / `GROQ_MODEL` | Groq | Principal, `openai/gpt-oss-120b` |
| `NVIDIA_API_KEY` / `NVIDIA_MODEL` | NVIDIA NIM | Primer respaldo, `nvidia/nemotron-3.5-lightning-30b-a3b` |
| `OPENROUTER_API_KEY` / `OPENROUTER_MODEL` | OpenRouter | Segundo respaldo, `nvidia/nemotron-3.5-super-vl:free` |
| `MISTRAL_API_KEY` / `MISTRAL_MODEL` | Mistral | Último respaldo, `mistral-small-latest` |

Basta con una clave. El servidor omite proveedores sin clave y consulta uno a la vez en el orden de la tabla. Una respuesta HTTP fallida, una espera agotada o una salida con formato inválido activa el siguiente proveedor. Se exigen 12 variables únicas, sin combinar respuestas. Una extracción válida con valores `unknown` se conserva. El formulario manual funciona sin IA.

Un error 402 con código 2314 en Mistral requiere un [plan que incluya la API o crédito de pago por uso habilitado](https://docs.mistral.ai/admin/billing-usage/usage-limits/). Cambiar de modelo en esa cuenta no resuelve el bloqueo.

---

## Verificación con Bun

Ejecuta `bun run verify` para comprobar el proyecto sin modificar los archivos fuente. No requiere servidor ni claves. Los 45 casos de clasificación y los 5 de consistencia importan directamente `lib/brighton.ts`.

```bash
bun test             # Motor y respaldos simulados
bun lint             # Análisis estático
bun check            # Tipos de TypeScript
bun fmt --check      # Comprobar formato
bun fmt              # Aplicar formato
```

Para verificar únicamente la conmutación sin consumir cuota, ejecuta `bun test ./tests/providers.test.ts`. Para una prueba real usa un despliegue aislado con casos ficticios. Configura solo la clave del respaldo que quieras verificar o simula el fallo de los anteriores con identificadores de modelos retirados en ese despliegue. Comprueba el estado HTTP, `extraction.model_used` y las 12 variables. Los ejemplos precargados no llaman a la API.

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
- **LLMs:** Groq → NVIDIA NIM → OpenRouter → Mistral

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
   Configura al menos una de las claves de la tabla anterior en el entorno correspondiente. Si defines `*_MODEL`, ese valor prevalece sobre el predeterminado. Vuelve a desplegar tras cambiar una variable. Mantén separadas las credenciales de pruebas y producción.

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
- Un clic inicia una sola petición. El servidor dedica hasta 42 s a los proveedores dentro de los 45 s de la función. Cada intento tiene un máximo de 14 s y reserva tiempo para los siguientes.
- Si se agotan los proveedores, la API devuelve 503 y la interfaz ofrece el formulario manual. El límite de solicitudes por IP usa 429 y `Retry-After`.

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
│   ├── openrouter.ts           # Cliente LLM con respaldo secuencial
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

Con ayuda de [Codex](https://github.com/codex), [probé el proyecto con Bun](https://github.com/CarlosPinto91/gbs-brighton-verificador/pull/1) y [restauré el uso de proveedores alternativos cuando falla Groq](https://github.com/CarlosPinto91/gbs-brighton-verificador/pull/2).
