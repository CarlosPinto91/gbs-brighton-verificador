/**
 * lib/rate-limit.ts
 * Limitador de tasa por IP, en memoria (ventana deslizante simple).
 *
 * Objetivo: proteger la cuota de los proveedores LLM frente a abuso o bots,
 * sin afectar el uso legítimo. NO requiere base de datos ni dependencias.
 *
 * Limitaciones conocidas (aceptables para esta escala):
 *  - El estado vive en memoria del proceso. En Vercel, cada instancia
 *    serverless tiene su propio contador; bajo escalado horizontal el límite
 *    efectivo es algo mayor, pero suficiente para frenar abuso básico.
 *  - Para límites estrictos y distribuidos se usaría Upstash Redis / Vercel KV.
 */

interface Bucket {
  count: number;
  resetAt: number; // epoch ms en que se reinicia la ventana
}

// Mapa IP → bucket. Se limpia perezosamente al consultar.
const buckets = new Map<string, Bucket>();

export interface RateLimitConfig {
  /** Máximo de peticiones permitidas dentro de la ventana. */
  limit: number;
  /** Duración de la ventana en milisegundos. */
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  /** Peticiones restantes en la ventana actual. */
  remaining: number;
  /** Segundos hasta que se reinicie la ventana (para Retry-After). */
  retryAfterSec: number;
}

/**
 * Registra una petición de `key` (normalmente la IP) y decide si se permite.
 */
export function checkRateLimit(key: string, config: RateLimitConfig): RateLimitResult {
  const now = Date.now();
  const bucket = buckets.get(key);

  // Sin bucket o ventana expirada → abrir ventana nueva.
  if (!bucket || now >= bucket.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + config.windowMs });
    return { allowed: true, remaining: config.limit - 1, retryAfterSec: 0 };
  }

  // Dentro de la ventana.
  if (bucket.count < config.limit) {
    bucket.count += 1;
    return {
      allowed: true,
      remaining: config.limit - bucket.count,
      retryAfterSec: 0,
    };
  }

  // Límite excedido.
  return {
    allowed: false,
    remaining: 0,
    retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
  };
}

/**
 * Extrae la IP del cliente de los headers estándar de proxies (Vercel usa
 * x-forwarded-for). Cae a "unknown" si no hay información (todos compartirían
 * el mismo bucket, lo cual es seguro: limita en lugar de dejar pasar todo).
 */
export function getClientIp(headers: Headers): string {
  const xff = headers.get("x-forwarded-for");
  if (xff) {
    // x-forwarded-for puede traer "ip_cliente, proxy1, proxy2"
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  return headers.get("x-real-ip")?.trim() || "unknown";
}

/**
 * Limpieza periódica opcional para evitar crecimiento ilimitado del mapa
 * en procesos de larga vida. Elimina buckets cuya ventana ya expiró.
 */
export function cleanupExpired(): void {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (now >= bucket.resetAt) buckets.delete(key);
  }
}
