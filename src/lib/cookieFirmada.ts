// ── Cookie firmada (HMAC-SHA256) ────────────────────────────────────────────
// Para accesos que antes guardaban un valor simple ("ok", "admin") que
// cualquiera podía escribir a mano en su navegador. Ahora el valor va con
// fecha de vencimiento y firma: sin el secreto no se puede fabricar ni editar.
//
// - Reutiliza REUNIONES_SESSION_SECRET (ya configurado en Vercel).
// - `proposito` entra en la firma: una cookie de Entregas no sirve en
//   Finanzas ni al revés, aunque usen el mismo secreto.
// - Web Crypto: funciona en el middleware (Edge) y en las API (Node).
// - Sin secreto configurado, nadie entra (falla cerrado).

const enc = new TextEncoder();

function secreto(): string | null {
  const s = process.env.REUNIONES_SESSION_SECRET;
  return s && s.length >= 32 ? s : null;
}

function b64url(bytes: ArrayBuffer): string {
  const u8 = new Uint8Array(bytes);
  let s = "";
  for (const b of u8) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function hmac(data: string, key: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", k, enc.encode(data)));
}

function iguales(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

const VALOR_OK = /^[A-Za-z0-9_:-]{1,64}$/;

/** Devuelve "<valor>.<vence>.<firma>" o null si no hay secreto / el valor no es válido. */
export async function firmarValor(proposito: string, valor: string, dias: number): Promise<string | null> {
  const key = secreto();
  if (!key || !VALOR_OK.test(valor)) return null;
  const exp = Date.now() + dias * 24 * 60 * 60 * 1000;
  const payload = `${valor}.${exp}`;
  return `${payload}.${await hmac(`${proposito}|${payload}`, key)}`;
}

/** Devuelve el valor si la firma es válida y no ha vencido; si no, null. */
export async function verificarValor(proposito: string, cookie: string | undefined | null): Promise<string | null> {
  const key = secreto();
  if (!key || !cookie) return null;
  const partes = cookie.split(".");
  if (partes.length !== 3) return null;
  const [valor, exp, firma] = partes;
  if (!VALOR_OK.test(valor) || !/^\d+$/.test(exp) || Number(exp) < Date.now()) return null;
  const esperada = await hmac(`${proposito}|${valor}.${exp}`, key);
  return iguales(firma, esperada) ? valor : null;
}
