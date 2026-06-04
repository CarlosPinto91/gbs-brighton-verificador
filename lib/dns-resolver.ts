/**
 * lib/dns-resolver.ts
 * Corrige la resolución DNS en el servidor cuando el resolutor del sistema
 * rechaza ciertos dominios de proveedores LLM (NVIDIA, Mistral).
 *
 * Contexto: en algunas redes/ISPs el DNS local devuelve "operación rechazada"
 * (REFUSED) para api.mistral.ai e integrate.api.nvidia.com, aunque los hosts
 * existen y son alcanzables. Forzar DNS públicos (Cloudflare/Google/Quad9)
 * para el `fetch` nativo de Node resuelve el problema sin dependencias nuevas.
 *
 * Solo se ejecuta en el servidor (Node), nunca en el cliente.
 * Es idempotente: se aplica una sola vez por proceso.
 */

import dns from "node:dns";

// DNS públicos en orden de preferencia. El resolutor c-ares de Node los usa
// para todas las resoluciones, incluido el fetch global.
const PUBLIC_DNS_SERVERS = ["1.1.1.1", "8.8.8.8", "9.9.9.9"];

let applied = false;

/**
 * Configura los servidores DNS públicos para el proceso de Node.
 * Conserva los servidores del sistema como respaldo (al final de la lista),
 * de modo que las resoluciones que el sistema sí maneja siguen funcionando.
 */
export function ensurePublicDns(): void {
  if (applied) return;
  applied = true;

  try {
    const current = dns.getServers();
    // Coloca los DNS públicos primero; añade los del sistema como respaldo,
    // evitando duplicados.
    const merged = [
      ...PUBLIC_DNS_SERVERS,
      ...current.filter((s) => !PUBLIC_DNS_SERVERS.includes(s)),
    ];
    dns.setServers(merged);
    // Prioriza el primer resultado que responda (menor latencia de resolución).
    dns.setDefaultResultOrder("ipv4first");
  } catch (err) {
    // Si algo falla, no rompemos el arranque: el fetch usará el DNS por defecto.
    console.warn(
      "[dns-resolver] No se pudo aplicar DNS público:",
      err instanceof Error ? err.message : err
    );
  }
}
