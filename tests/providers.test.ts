import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { NextRequest } from "next/server";
import { POST } from "../app/api/extract/route";
import { extractFromClinicalText } from "../lib/openrouter";
import { VARIABLE_LABELS } from "../lib/types";

const providers = ["GROQ", "NVIDIA", "OPENROUTER", "MISTRAL"];
const text = "Caso sintético de prueba sin datos de personas.";
const variables = Object.keys(VARIABLE_LABELS).map((variable) => ({
  variable,
  value: variable === "alternative_diagnosis_present" ? "no" : "yes",
  evidence: "Dato de prueba",
  confidence: 1,
}));

function completion(content = JSON.stringify({ variables }), finish_reason = "stop") {
  return Response.json({ choices: [{ message: { content }, finish_reason }] });
}

function request() {
  return new NextRequest("http://localhost/api/extract", {
    method: "POST",
    body: JSON.stringify({ text }),
  });
}

const saved = new Map<string, string | undefined>();
const calls: { host: string; body: Record<string, unknown>; signal: AbortSignal | null | undefined }[] = [];
const responses: (Response | Error)[] = [];
const transport: { fetch(url: string, init?: RequestInit): Promise<Response> } = globalThis;
const mockFetch = () =>
  spyOn(transport, "fetch").mockImplementation(async (url, options) => {
    calls.push({
      host: new URL(String(url)).hostname,
      body: JSON.parse(String(options?.body)),
      signal: options?.signal,
    });
    const response = responses.shift();
    if (!response || response instanceof Error) throw response ?? new Error("Solicitud inesperada");
    return response;
  });
let fetchSpy: ReturnType<typeof mockFetch>;

beforeEach(() => {
  fetchSpy = mockFetch();
  for (const id of providers) {
    saved.set(id + "_API_KEY", process.env[id + "_API_KEY"]);
    saved.set(id + "_MODEL", process.env[id + "_MODEL"]);
    process.env[id + "_API_KEY"] = "simulado-" + id;
    delete process.env[id + "_MODEL"];
  }
});

afterEach(() => {
  fetchSpy.mockRestore();
  calls.length = responses.length = 0;
  for (const [name, value] of saved) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  saved.clear();
});

describe("Respaldo de extracción sin red", () => {
  test("con Groq disponible solo se consulta al principal", async () => {
    responses.push(completion());
    const result = await extractFromClinicalText(text);
    expect(result.extraction.model_used).toContain("groq/openai/gpt-oss-120b");
    expect(calls.map((c) => c.host)).toEqual(["api.groq.com"]);
    expect(calls[0].signal).toBeDefined();
  });

  test("Groq puede funcionar aunque sea la única clave configurada", async () => {
    for (const id of providers.slice(1)) delete process.env[id + "_API_KEY"];
    responses.push(completion());
    expect((await extractFromClinicalText(text)).extraction.variables).toHaveLength(12);
    expect(calls).toHaveLength(1);
  });

  test("un 429 de Groq activa NVIDIA y conserva la clasificación del motor", async () => {
    responses.push(new Response(null, { status: 429 }), completion());
    const res = await POST(request());
    expect(res.status).toBe(200);
    const result = await res.json();
    expect(result.brighton.level).toBe(1);
    expect(result.extraction.model_used).toContain("nemotron-3.5-lightning");
    expect(calls.map((c) => c.host)).toEqual(["api.groq.com", "integrate.api.nvidia.com"]);
    expect(calls[1].body.chat_template_kwargs).toEqual({ enable_thinking: false });
  });

  test("si Groq y NVIDIA fallan, se consulta un modelo gratuito de OpenRouter", async () => {
    responses.push(
      new DOMException("Tiempo agotado", "TimeoutError"),
      new Response(null, { status: 410 }),
      completion(),
    );
    const result = await extractFromClinicalText(text);
    expect(calls.map((c) => c.host)).toEqual(["api.groq.com", "integrate.api.nvidia.com", "openrouter.ai"]);
    expect(calls[2].body.model).toBe("nvidia/nemotron-3.5-super-vl:free");
    expect(calls[2].body.model).toBe(result.extraction.model_used);
  });

  test("Mistral puede resolver tras un fallo de los otros tres", async () => {
    responses.push(
      new Error("red"),
      new Response(null, { status: 503 }),
      new Response(null, { status: 404 }),
      completion(),
    );
    const result = await extractFromClinicalText(text);
    expect(result.extraction.model_used).toContain("mistral/mistral-small-latest");
    expect(calls.at(-1)?.host).toBe("api.mistral.ai");
    expect(calls).toHaveLength(4);
  });

  test("se omiten claves en blanco y se respeta el modelo configurado", async () => {
    process.env.GROQ_API_KEY = " ";
    process.env.NVIDIA_MODEL = "modelo-elegido";
    responses.push(completion());
    await extractFromClinicalText(text);
    expect(calls).toHaveLength(1);
    expect(calls[0].body.model).toBe("modelo-elegido");
    expect(calls[0].body.chat_template_kwargs).toBeUndefined();
  });

  test("rechaza truncamiento, duplicados y claves extrañas antes de elegir la respuesta", async () => {
    const rest = variables.slice(1);
    responses.push(
      completion(JSON.stringify({ variables }).slice(0, -2), "length"),
      completion(JSON.stringify({ variables: [rest[0], ...rest] })),
      completion(JSON.stringify({ variables: [{ ...variables[0], variable: "otra" }, ...rest] })),
      completion(),
    );
    const result = await extractFromClinicalText(text);
    expect(calls).toHaveLength(4);
    expect(result.extraction.model_used).toContain("mistral/");
  });

  test("12 variables desconocidas siguen siendo 422, sin buscar otra interpretación", async () => {
    responses.push(
      completion(JSON.stringify({ variables: variables.map((v) => ({ ...v, value: "unknown" })) })),
    );
    const res = await POST(request());
    expect(res.status).toBe(422);
    expect(calls).toHaveLength(1);
  });

  test("una solicitud ya cancelada no envía datos a ningún proveedor", async () => {
    await expect(extractFromClinicalText(text, AbortSignal.abort())).rejects.toThrow(/formulario manual/);
    expect(calls).toHaveLength(0);
  });

  test("sin credenciales responde 503 sin revelar detalles de configuración", async () => {
    for (const id of providers) delete process.env[id + "_API_KEY"];
    const res = await POST(request());
    expect(res.status).toBe(503);
    expect(await res.text()).not.toMatch(/API_KEY|env|Groq/);
    expect(calls).toHaveLength(0);
  });

  test("si todos fallan, el 503 es seguro y sugiere el formulario manual", async () => {
    responses.push(
      completion("texto privado"),
      new Error("contenido privado"),
      new Response("mensaje privado", { status: 401 }),
      Response.json({ code: 2314, message: "facturación privada" }, { status: 402 }),
    );
    const res = await POST(request());
    expect(res.status).toBe(503);
    const body = await res.text();
    expect(body).toMatch(/formulario manual/i);
    expect(body).not.toMatch(/privad|simulado|2314|GROQ|mistral/i);
    expect(calls).toHaveLength(4);
  });
});
