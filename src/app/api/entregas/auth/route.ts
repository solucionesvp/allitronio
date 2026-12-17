import { NextRequest, NextResponse } from "next/server";
import { firmarValor } from "@/lib/cookieFirmada";
import { comparaSeguro } from "@/lib/reuniones/tokens";
import { getReunionesDb } from "@/lib/reuniones/db";
import { ipDe } from "@/lib/reuniones/admin";
import { intentosRecientes, limpiarIntentos, registrarIntento } from "@/lib/reuniones/limites";
import { LOGIN_MAX_FALLIDOS, LOGIN_VENTANA_MIN } from "@/lib/reuniones/config";

// ── /api/entregas/auth — valida el código y pone la cookie de sesión ───────
// Los códigos NUNCA viven en el bundle del cliente: solo existen en el
// servidor, vía variables de entorno. Sin ENTREGAS_CODE_* configurado en el
// hosting, el acceso a esa ruta queda bloqueado (falla cerrado, no abierto).
//
// La cookie va FIRMADA (cookieFirmada, propósito "entregas:<scope>"): antes
// guardaba "ok" en claro y cualquiera podía escribirla a mano. Además hay
// límite de intentos por IP (misma tabla y reglas que el panel interno).

const CODE_BY_SCOPE: Record<string, string | undefined> = {
  entregas_familia: process.env.ENTREGAS_CODE_FAMILIA,
  entregas_shineray: process.env.ENTREGAS_CODE_SHINERAY,
  entregas_fundadores: process.env.ENTREGAS_CODE_FUNDADORES,
  entregas_nayarit: process.env.ENTREGAS_CODE_NAYARIT,
  entregas_allitron_shineray: process.env.ENTREGAS_CODE_ALLITRON_SHINERAY,
  entregas_isuzu: process.env.ENTREGAS_CODE_ISUZU,
  entregas_nutrimontse: process.env.ENTREGAS_CODE_NUTRIMONTSE,
  entregas_viesaine: process.env.ENTREGAS_CODE_VIESAINE,
  entregas_ibs: process.env.ENTREGAS_CODE_IBS,
};

const VALID_SCOPES = new Set(Object.keys(CODE_BY_SCOPE));

export async function POST(req: NextRequest) {
  let body: { code?: string; scope?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  }

  const { code, scope } = body;

  if (!scope || !VALID_SCOPES.has(scope)) {
    return NextResponse.json({ ok: false, error: "invalid_scope" }, { status: 400 });
  }

  const expected = CODE_BY_SCOPE[scope];
  if (!expected) {
    // No configurado en este entorno — falla cerrado.
    return NextResponse.json({ ok: false, error: "not_configured" }, { status: 503 });
  }

  // Límite de intentos por IP. Si la base no está disponible no se bloquea a
  // nadie (las entregas no dependen de la base), pero el código sigue exigido.
  const db = getReunionesDb();
  const ip = ipDe(req);
  if (db && (await intentosRecientes(db, ip, "entregas_fallido", LOGIN_VENTANA_MIN)) >= LOGIN_MAX_FALLIDOS) {
    return NextResponse.json(
      { ok: false, error: "too_many_attempts", retryAfterSeconds: LOGIN_VENTANA_MIN * 60 },
      { status: 429 }
    );
  }

  if (!code || !comparaSeguro(code, expected)) {
    if (db) await registrarIntento(db, ip, "entregas_fallido");
    return NextResponse.json({ ok: false, error: "wrong_code" }, { status: 401 });
  }

  const firmada = await firmarValor(`entregas:${scope}`, "ok", 30);
  if (!firmada) return NextResponse.json({ ok: false, error: "not_configured" }, { status: 503 });
  if (db) await limpiarIntentos(db, ip, "entregas_fallido");

  const res = NextResponse.json({ ok: true });
  res.cookies.set(scope, firmada, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 30, // 30 días
    path: "/",
  });
  return res;
}
