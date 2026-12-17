import { NextRequest } from "next/server";
import { verificarValor } from "@/lib/cookieFirmada";

// ── Sesión de /interno/finanzas ─────────────────────────────────────────────
// La cookie "finanzas_session" lleva "<rol>:<persona>" FIRMADO (cookieFirmada).
// Antes guardaba "admin" en claro y cualquiera podía escribirla a mano.
// role: controla permisos (admin escribe, viewer solo lee).
// persona: identifica a quién pertenece la sesión, solo para la bitácora.

export type FinanzasRole = "admin" | "viewer";
export type FinanzasPersona = "Lups" | "Alejandro" | "Miki";

export const FINANZAS_COOKIE = "finanzas_session";
export const FINANZAS_PROPOSITO = "finanzas";

const ROLES = new Set<FinanzasRole>(["admin", "viewer"]);
const PERSONAS = new Set<FinanzasPersona>(["Lups", "Alejandro", "Miki"]);

export async function leerSesionFinanzas(
  valorCookie: string | undefined | null
): Promise<{ role: FinanzasRole; persona: FinanzasPersona } | null> {
  const v = await verificarValor(FINANZAS_PROPOSITO, valorCookie);
  if (!v) return null;
  const [role, persona] = v.split(":");
  if (!ROLES.has(role as FinanzasRole) || !PERSONAS.has(persona as FinanzasPersona)) return null;
  return { role: role as FinanzasRole, persona: persona as FinanzasPersona };
}

export async function getFinanzasRole(req: NextRequest): Promise<FinanzasRole | null> {
  return (await leerSesionFinanzas(req.cookies.get(FINANZAS_COOKIE)?.value))?.role ?? null;
}

export async function getFinanzasPersona(req: NextRequest): Promise<FinanzasPersona | "desconocido"> {
  return (await leerSesionFinanzas(req.cookies.get(FINANZAS_COOKIE)?.value))?.persona ?? "desconocido";
}

export function getClientIp(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "unknown";
}
