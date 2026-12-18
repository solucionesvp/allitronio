// ── Supabase Auth (REST) para el login del panel ────────────────────────────
// Solo servidor. Usa el mismo proyecto de Supabase que Agenda/Cobros/Finanzas.
// Supabase guarda las contraseñas cifradas (bcrypt) y maneja el segundo factor
// (TOTP, app autenticadora). Nosotros NO guardamos contraseñas: al terminar el
// login emitimos nuestras propias cookies firmadas y olvidamos el token.

export interface FactorSupabase {
  id: string;
  factor_type: string;
  status: "verified" | "unverified";
}

export interface UsuarioSupabase {
  id: string;
  email: string;
  factors?: FactorSupabase[];
}

function base(): { url: string; key: string } | null {
  const url = process.env.REUNIONES_SUPABASE_URL;
  const key = process.env.REUNIONES_SUPABASE_SERVICE_KEY;
  return url && key ? { url: url.replace(/\/$/, ""), key } : null;
}

export function authConfigurado(): boolean {
  return base() !== null;
}

async function llamar(ruta: string, init: { method?: string; token?: string; body?: unknown } = {}) {
  const b = base();
  if (!b) return { ok: false, status: 503, data: null as unknown };
  const res = await fetch(`${b.url}/auth/v1${ruta}`, {
    method: init.method ?? "GET",
    headers: {
      apikey: b.key,
      "Content-Type": "application/json",
      ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });
  const data = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data: data as unknown };
}

/** Correo + contraseña. Devuelve el token temporal (nivel 1) o null. */
export async function entrarConPassword(email: string, password: string): Promise<{ token: string; usuario: UsuarioSupabase } | null> {
  const r = await llamar("/token?grant_type=password", { method: "POST", body: { email, password } });
  const d = r.data as { access_token?: string; user?: UsuarioSupabase } | null;
  if (!r.ok || !d?.access_token || !d.user) return null;
  return { token: d.access_token, usuario: d.user };
}

export async function usuarioDeToken(token: string): Promise<UsuarioSupabase | null> {
  const r = await llamar("/user", { token });
  return r.ok ? (r.data as UsuarioSupabase) : null;
}

export function factorVerificado(u: UsuarioSupabase): FactorSupabase | null {
  return u.factors?.find((f) => f.factor_type === "totp" && f.status === "verified") ?? null;
}

/** Alta del segundo factor: devuelve QR (SVG) y clave para la app autenticadora. */
export async function enrolarTotp(token: string, u: UsuarioSupabase): Promise<{ factorId: string; qrSvg: string; secreto: string } | null> {
  // Limpia altas a medias (si cerró la pantalla antes de confirmar).
  for (const f of u.factors ?? []) {
    if (f.status === "unverified") await llamar(`/factors/${f.id}`, { method: "DELETE", token });
  }
  const r = await llamar("/factors", {
    method: "POST",
    token,
    body: { factor_type: "totp", friendly_name: `Allitron ${Date.now()}`, issuer: "Allitron Panel" },
  });
  const d = r.data as { id?: string; totp?: { qr_code?: string; secret?: string } } | null;
  if (!r.ok || !d?.id || !d.totp?.qr_code || !d.totp.secret) return null;
  return { factorId: d.id, qrSvg: d.totp.qr_code, secreto: d.totp.secret };
}

/** Verifica el código de 6 dígitos contra el factor. */
export async function verificarTotp(token: string, factorId: string, code: string): Promise<boolean> {
  const ch = await llamar(`/factors/${factorId}/challenge`, { method: "POST", token, body: {} });
  const chId = (ch.data as { id?: string } | null)?.id;
  if (!ch.ok || !chId) return false;
  const v = await llamar(`/factors/${factorId}/verify`, { method: "POST", token, body: { challenge_id: chId, code } });
  return v.ok;
}
