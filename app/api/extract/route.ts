/**
 * app/api/extract/route.ts
 * API Route — Extracción LLM de texto clínico libre.
 * La API key permanece en el servidor. Nunca se expone al cliente.
 */

import { NextRequest, NextResponse } from "next/server";
import { extractFromClinicalText, generateCompletenessReport } from "@/lib/openrouter";
import { classifyBrighton } from "@/lib/brighton";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { text } = body;

    if (!text || typeof text !== "string" || text.trim().length < 20) {
      return NextResponse.json(
        { error: "Texto clínico insuficiente (mínimo 20 caracteres)." },
        { status: 400 }
      );
    }

    // Capa 2: Extracción LLM
    const { extraction, form } = await extractFromClinicalText(text);

    // Capa 3: Normalización (ya ocurre en extractFromClinicalText)

    // Capa 4: Validación de completitud
    const completeness = generateCompletenessReport(form);

    // Capa 5: Motor Brighton determinístico
    const brighton = classifyBrighton(form);

    // Capa 6: Respuesta estructurada
    return NextResponse.json({
      extraction,
      form,
      brighton,
      completeness,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error desconocido";
    console.error("[API /extract]", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
