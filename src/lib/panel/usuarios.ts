import { getReunionesDb } from "@/lib/reuniones/db";
import type { Persona } from "@/lib/reuniones/session";

// ── Quién puede entrar al panel ─────────────────────────────────────────────
// Tener cuenta en Supabase Auth NO basta: el correo debe estar en la tabla
// panel_usuarios y activo. Así, aunque alguien lograra crear una cuenta, no
// entra. Hoy solo Lups y Alejandro (ambos admin).

export async function personaDeCorreo(email: string | undefined | null): Promise<Persona | null> {
  if (!email) return null;
  const db = getReunionesDb();
  if (!db) return null;
  const { data } = await db
    .from("panel_usuarios")
    .select("persona, activo")
    .eq("email", email.trim().toLowerCase())
    .maybeSingle();
  if (!data || !data.activo) return null;
  return data.persona === "Lups" || data.persona === "Alejandro" ? data.persona : null;
}
