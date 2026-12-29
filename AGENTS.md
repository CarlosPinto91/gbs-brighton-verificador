# AGENTS.md — Instrucciones operativas para agentes LLM

> Este archivo contiene las instrucciones que cualquier agente de IA (Claude, Gemini, GPT, Codex, etc.) necesita para entender, modificar y ejecutar este proyecto sin romper su lógica clínica determinística.

---

## 1. Contexto del proyecto

**GBS Brighton Verificador** es una herramienta web de soporte clínico para clasificar el Síndrome de Guillain-Barré (SGB) según los criterios Brighton Collaboration. Produce un nivel de certeza diagnóstica del 1 al 5.

**Regla absoluta:** La clasificación Brighton ocurre exclusivamente en `lib/brighton.ts` mediante lógica determinística. El LLM solo extrae variables desde texto libre — nunca clasifica, nunca diagnostica.

---

## 2. Cómo levantar el proyecto

### Prerrequisitos
- Node.js ≥ 20.9
- npm ≥ 9
- Bun 1.5.0 para pruebas, lint, tipos y formato (ver `.bun-version`)
- Al menos una API key de los proveedores soportados (ver sección 3)

### Pasos

```bash
# 1. Instalar dependencias
npm ci

# 2. Configurar variables de entorno
cp .env.example .env.local
# Editar .env.local con las API keys (ver sección 3)

# 3. Levantar servidor de desarrollo
npm run dev
# → http://localhost:3000
```

### Comandos disponibles

| Comando | Acción |
|---------|--------|
| `npm run dev` | Servidor de desarrollo con hot reload |
| `npm run build` | Build de producción |
| `npm run start` | Servidor de producción (requiere build previo) |
| `bun test` | Suite del motor real (45 casos de clasificación y 5 de consistencia) |
| `bun run verify` | Pruebas, lint, tipos y verificación de formato |
| `bun fmt` | Aplicar formato |
| `bun run test:extraction` | Extracción LLM y carga (requiere servidor y proveedor activo) |

---

## 3. Variables de entorno

El archivo `.env.local` debe contener al menos una de las siguientes configuraciones. El sistema intenta los proveedores en orden: OpenRouter → Mistral → Groq → NVIDIA.

```env
# Proveedor 1: OpenRouter (recomendado — modelos gratuitos disponibles)
OPENROUTER_API_KEY=sk-or-v1-xxxxxxxxxxxx
OPENROUTER_MODEL=meta-llama/llama-3.3-70b-instruct:free

# Proveedor 2: Mistral
MISTRAL_API_KEY=xxxxxxxxxxxx
MISTRAL_MODEL=mistral-small-latest

# Proveedor 3: NVIDIA NIM
NVIDIA_API_KEY=nvapi-xxxxxxxxxxxx
NVIDIA_MODEL=meta/llama-3.3-70b-instruct
```

- API key gratuita de OpenRouter: https://openrouter.ai/keys
- El **formulario manual** funciona sin API key (clasificación instantánea client-side).
- El **Agente clínico de IA** requiere al menos un proveedor activo.

---

## 4. Arquitectura — NO modificar sin entender

```
Texto libre
    │
    ▼
app/api/extract/route.ts      ← API Route server-side (API key nunca llega al cliente)
    │  ├─ validateConsistency()    → bloquea si hay contradicciones lógicas
    │  ├─ extractWithLLM()         → lib/openrouter.ts → prompt + parseo JSON
    │  └─ classifyBrighton()       → lib/brighton.ts   → clasificación determinística
    │
    ▼
ChatbotAnalysisResult
    ├─ extraction.variables[]      → variables extraídas con valor y cita textual
    ├─ completeness                → score, critical_missing, inconsistencies
    └─ brighton                    → BrightonResult (nivel 1-5, criterios, motivos)
```

### Archivos críticos — leer antes de modificar

| Archivo | Rol | Riesgo si se modifica mal |
|---------|-----|--------------------------|
| `lib/brighton.ts` | Motor determinístico Brighton | Clasificación incorrecta de casos clínicos |
| `app/api/extract/route.ts` | Pipeline extracción + validación | Exposición de API keys o clasificación sin validar |
| `lib/openrouter.ts` | Cliente multi-proveedor LLM | Fallos silenciosos de extracción |
| `lib/types.ts` | Contratos de tipos TypeScript | Errores en cascada en toda la app |

---

## 5. Reglas del motor Brighton (lib/brighton.ts) — NO violar

### Niveles de clasificación

```
Nivel 1 → Clínica completa + NCS/EMG compatible + LCR completo (proteína elevada Y leucocitos <50/mm³)
Nivel 2 → Clínica completa + soporte parcial (EMG O LCR con ≥1 criterio positivo)
Nivel 3 → Clínica completa, sin soporte paraclínico confirmado
Nivel 4 → Algún criterio esencial en "unknown" (información insuficiente)
Nivel 5 → Información suficiente que NO cumple la definición: dx alternativo confirmado (yes), O un criterio clínico esencial confirmado ausente (no)
```

### Reglas críticas de clasificación (v2.4)

1. **Nivel 4 = información insuficiente**: cualquier criterio esencial en `unknown` → Nivel 4. Con datos ambiguos no se puede afirmar ni descartar el caso.
2. **Nivel 5 = "no es un caso"** (información suficiente que no cumple la definición), dos sub-casos:
   - **5a** `alternative_diagnosis_present = "yes"` → exclusión **dura**: prevalece sobre todo, incluso sobre `unknown`.
   - **5b** un criterio clínico esencial (C1-C6) confirmado como `no`, **sin** ningún criterio esencial en `unknown` (información suficiente). Ejemplo: todos los criterios en `no` → Nivel 5.
3. **Prioridad del árbol**: 5a (dx alternativo) → 4 (unknown) → 5b (criterio ausente con info suficiente) → 1/2/3.
4. **Consistencia estructural**: Si `csf_done = "no"` pero `csf_protein_elevated ≠ "unknown"` → bloqueo total (inconsistencia de datos).
5. **Nadir ambiguo**: Expresiones como "aproximadamente", "alrededor de", "no claro" → `nadir_12h_to_28d = "unknown"` → Nivel 4.

### Criterios esenciales (CRITICAL_KEYS)

```typescript
const CRITICAL_KEYS = [
  "limb_weakness_present",
  "weakness_bilateral",
  "weakness_flaccid",
  "reflexes_decreased_absent_in_weak_limbs",
  "monophasic_course",
  "nadir_12h_to_28d",
  "alternative_diagnosis_present",
];
```

---

## 6. El tipo Ternary — único valor permitido

Todas las variables del formulario son de tipo `"yes" | "no" | "unknown"`. No usar `null`, `undefined`, `true`, `false`, `0`, `1`.

```typescript
type Ternary = "yes" | "no" | "unknown";
```

---

## 7. Cómo agregar un nuevo proveedor LLM

1. Agregar variable en `.env.example` y `.env.local`
2. Crear función `callNuevoProveedor(prompt, systemPrompt)` en `lib/openrouter.ts`
3. Agregar al array de intentos en `extractWithProviders()` (mismo archivo)
4. El sistema ya tiene reintentos y fallback automático

---

## 8. Cómo correr los tests

```bash
# Verificaciones locales sin servidor ni credenciales
bun run verify

# Solo el motor, 50 casos
bun test
```

Los tests cubren:
- Clasificación N1-N5 (casos base)
- Regresiones de ambigüedad (sesgos LLM → unknown)
- Manejo de unidades en LCR
- Reflejos inconsistentes entre segmentos
- Validación de consistencia estructural

Si añades lógica al motor, **agrega un test** antes de hacer PR.

---

## 9. Seguridad — reglas que no se negocian

- Las API keys **nunca llegan al cliente**: solo viven en `app/api/extract/route.ts` (server component).
- No mover lógica de clasificación al frontend.
- No exponer variables de entorno en `console.log`, respuestas de API, o comentarios de código.
- El cliente solo recibe el `ChatbotAnalysisResult` ya procesado, nunca el raw LLM response.

---

## 10. Convenciones de código

- TypeScript estricto — no usar `any` sin justificación
- Nombres de variables en `snake_case` (para el formulario Brighton, por coherencia con el esquema clínico)
- Nombres de funciones en `camelCase`
- Comentarios en español (es el idioma del dominio clínico del proyecto)
- El motor `lib/brighton.ts` debe tener la versión en el comentario del header al modificarlo

---

## 11. FAQ para agentes

**¿Puedo modificar `lib/brighton.ts` para cambiar la lógica de clasificación?**
Solo si tienes una justificación clínica documentada (referencia Brighton Collaboration) y agregas tests de regresión. Cualquier cambio que mueva casos entre niveles sin evidencia clínica puede generar clasificaciones incorrectas de casos reales.

**¿Qué hago si el servidor falla al levantar?**
1. Verificar que `.env.local` existe con al menos una API key
2. Verificar que el puerto 3000 está libre
3. Correr `npm install` nuevamente (puede falta de dependencias)
4. Verificar versión de Node: `node -v` (requiere ≥ 20.9)

**¿El formulario manual funciona sin internet?**
Sí. La clasificación del formulario es 100% client-side, llama a `classifyBrighton()` directamente en el browser sin API calls.

**¿Cómo agrego un nuevo caso de ejemplo al Agente clínico?**
En `components/ClinicalChatbot.tsx`, agregar un objeto al array `EXAMPLE_CASES` con `label`, `text` y `preloadedForm` (los 12 campos completos en Ternary).

**¿Por qué el Nivel 5 no muestra criterios cumplidos ni barra de completitud?**
Por diseño clínico: cuando el caso "no es un caso" de SGB (Nivel 5) —ya sea por diagnóstico alternativo confirmado o por un criterio clínico esencial confirmado como ausente—, los datos de completitud diagnóstica de SGB son irrelevantes. Solo se muestra la razón de exclusión.

**¿Por qué "todo no" da Nivel 5 y no Nivel 4? (v2.4)**
Porque hay información *suficiente*: el clínico confirmó que los criterios esenciales están ausentes (no en `unknown`). Con información suficiente que no cumple la definición, el caso "no es un caso" (Nivel 5). El Nivel 4 se reserva para cuando falta información (`unknown`) y no se puede afirmar ni descartar el caso.

---

## 12. Estructura del proyecto

```
chatbot SGB/
├── app/
│   ├── api/extract/route.ts    # API Route: extracción LLM (SOLO server-side)
│   ├── globals.css             # Design system (CSS custom properties)
│   ├── layout.tsx              # Root layout + metadata SEO
│   └── page.tsx                # Página principal: tabs Formulario / Agente IA
├── components/
│   ├── BrightonForm.tsx         # Formulario manual (12 toggles)
│   ├── BrightonResultPanel.tsx  # Panel resultado Brighton (reutilizable)
│   └── ClinicalChatbot.tsx      # Agente clínico IA: texto → clasificación
├── lib/
│   ├── brighton.ts             # ⚠️ Motor determinístico Brighton (NO tocar sin tests)
│   ├── openrouter.ts           # Cliente multi-proveedor LLM
│   ├── types.ts                # Tipos TypeScript del dominio
│   └── utils.ts                # Utilidades menores
├── tests/brighton.test.ts      # Suite del motor real (Bun, sin servidor)
├── test_extraction.mjs         # Tests extracción LLM (requiere servidor activo)
├── .env.example                # Template de variables de entorno
└── AGENTS.md                   # ← Este archivo
```
