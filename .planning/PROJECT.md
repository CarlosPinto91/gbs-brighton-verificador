# GBS Brighton Verificador — PROJECT.md

## What This Is

Aplicación web clínica para verificación diagnóstica del Síndrome de Guillain-Barré (SGB) usando la definición Brighton. Integra en una sola interfaz:
1. Formulario manual de validación Brighton (entrada estructurada)
2. Chatbot clínico para texto libre → extracción LLM → clasificación determinística

## Core Value

Proveer un sistema de clasificación Brighton **100% auditable y determinístico** donde el LLM se limita estrictamente a extracción de variables estructuradas desde texto libre, sin rol en la decisión clínica final.

## Context

- Usuario objetivo: epidemiólogos, médicos de farmacovigilancia, personal ESAVI
- Dominio regulatorio: Brighton Collaboration Level classification
- Stack técnico: Next.js + TypeScript + Tailwind + shadcn/ui + Zod
- LLM: openai/gpt-oss-20b:free vía OpenRouter (solo extracción)
- Configuración: variables de entorno (.env)

## Requirements

### Validated

(None yet — ship to validate)

### Active

- [ ] Formulario manual con 12 variables Brighton (Ternary: yes/no/unknown)
- [ ] Motor Brighton determinístico separado en /lib (Niveles 1–5)
- [ ] Chatbot con entrada de texto clínico libre
- [ ] Extracción LLM via OpenRouter (openai/gpt-oss-20b:free)
- [ ] Normalización de output LLM a Ternary
- [ ] Validación de completitud con identificación de faltantes
- [ ] Display de: nivel Brighton, criterios cumplidos, faltantes, evidencia textual
- [ ] Exportación JSON de cada caso
- [ ] API key configurable por .env
- [ ] README con instalación, arquitectura y advertencia clínica

### Out of Scope

- Almacenamiento persistente de casos — MVP no requiere DB
- Autenticación/autorización — MVP público
- Variables Brighton adicionales a las 12 definidas
- Uso del LLM para tomar decisiones clínicas
- Duplicación del motor Brighton (reutilizar exactamente mismo motor)

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| LLM solo para extracción, no decisión | Arquitectura auditable tipo ESAVI/farmacovigilancia | Implementar |
| Motor Brighton en /lib/brighton.ts | Reutilizable por formulario y chatbot | Implementar |
| Next.js App Router + API routes | Stack completo con backend seguro para API key | Implementar |
| Zod para validación de schema | Type safety + runtime validation del JSON LLM | Implementar |
| Modelo: openai/gpt-oss-20b:free | Bajo costo, libre, adecuado para extracción estructurada | Implementar |

## Evolution

Este documento evoluciona en transiciones de fase y milestone.

---
*Last updated: 2026-04-13 — initialization*
