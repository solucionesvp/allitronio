import { NextRequest, NextResponse } from "next/server";
import { COOKIE_SESION, LOGIN_MAX_FALLIDOS, LOGIN_VENTANA_MIN, SESION_DURACION_DIAS } from "@/lib/reuniones/config";
import { ipDe } from "@/lib/reuniones/admin";
import { getReunionesDb } from "@/lib/reuniones/db";
import { intentosRecientes, limpiarIntentos, registrarIntento } from "@/lib/reuniones/limites";
import { firmarSesion } from "@/lib/reuniones/session";
import { firmarValor } from "@/lib/cookieFirmada";
import { FINANZAS_COOKIE, FINANZAS_PROPOSITO } from "@/lib/finanzasAuth";
import { personaDeCorreo } from "@/lib/panel/usuarios";
import {
  authConfigurado,
  enrolarTotp,
  entrarConPassword,
  factorVerificado,
  usuarioDeToken,
  verificarTotp,
} from "@/lib/panel/supabaseAuth";

// ── /api/panel/auth — inicio de sesión único del panel interno ──────────────
// Paso 1 "password": correo + contraseña (Supabase Auth) y el correo debe
//   estar en panel_usuarios. Deja una cookie temporal (10 min) solo para
//   terminar el paso 2. Nunca dice si falló el correo o la contraseña.
// Paso 2a "enrolar": primera vez → QR para la app autenticadora.
// Paso 2b "codigo": código de 6 dígitos. Solo aquí se emiten las cookies
//   firmadas de sesión (Agenda/Cobros/Inicio y Finanzas).
// DELETE: cerrar sesión (borra todo).
// 5 fallos (contraseña o código) en 15 min por IP → bloqueo.

const PRE_COOKIE = "panel_pre";
const TIPO = "panel_fallido" as const;

const prod = process.env.NODE_ENV === "production";
const base = { httpOnly: true, secure: prod, sameSite: "lax" as const };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

const CREDENCIALES = { ok: false, error: "credenciales" };

export async function POST(req: NextRequest) {
  const db = getReunionesDb();
  if (!db || !authConfigurado() || !process.env.REUNIONES_SESSION_SECRET) {
    return json({ ok: false, error: "not_configured" }, 503);
  }

  const ip = ipDe(req);
  if ((await intentosRecientes(db, ip, TIPO, LOGIN_VENTANA_MIN)) >= LOGIN_MAX_FALLIDOS) {
    return json({ ok: false, error: "too_many_attempts", retryAfterSeconds: LOGIN_VENTANA_MIN * 60 }, 429);
  }

  let body: { paso?: string; email?: string; password?: string; code?: string; factorId?: string };
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: "bad_request" }, 400);
  }

  // ── Paso 1: correo y contraseña ──────────────────────────────────────────
  if (body.paso === "password") {
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    if (!email || !password || email.length > 200 || password.length > 200) return json({ ok: false, error: "bad_request" }, 400);

    const sesion = await entrarConPassword(email, password);
    const persona = sesion ? await personaDeCorreo(sesion.usuario.email) : null;
    if (!sesion || !persona) {
      await registrarIntento(db, ip, TIPO);
      return json(CREDENCIALES, 401);
    }

    const res = json({ ok: true, siguiente: factorVerificado(sesion.usuario) ? "codigo" : "enrolar" });
    res.cookies.set(PRE_COOKIE, sesion.token, { ...base, path: "/api/panel", maxAge: 600 });
    return res;
  }

  // Pasos 2a y 2b requieren haber pasado el paso 1 hace menos de 10 min.
  const token = req.cookies.get(PRE_COOKIE)?.value;
  const usuario = token ? await usuarioDeToken(token) : null;
  const persona = usuario ? await personaDeCorreo(usuario.email) : null;
  if (!token || !usuario || !persona) return json({ ok: false, error: "expirado" }, 401);

  // ── Paso 2a: dar de alta la app autenticadora (solo si aún no tiene) ─────
  if (body.paso === "enrolar") {
    if (factorVerificado(usuario)) return json({ ok: false, error: "ya_enrolado" }, 409);
    const alta = await enrolarTotp(token, usuario);
    if (!alta) return json({ ok: false, error: "enrolar_fallo" }, 502);
    return json({
      ok: true,
      factorId: alta.factorId,
      qr: `data:image/svg+xml;utf-8,${encodeURIComponent(alta.qrSvg)}`,
      secreto: alta.secreto,
    });
  }

  // ── Paso 2b: código de 6 dígitos → sesión completa ───────────────────────
  if (body.paso === "codigo") {
    const code = String(body.code ?? "").replace(/\s/g, "");
    if (!/^\d{6}$/.test(code)) return json({ ok: false, error: "bad_request" }, 400);
    const factorId = factorVerificado(usuario)?.id ?? String(body.factorId ?? "");
    if (!factorId || !(await verificarTotp(token, factorId, code))) {
      await registrarIntento(db, ip, TIPO);
      return json({ ok: false, error: "codigo" }, 401);
    }

    const sesionPanel = await firmarSesion(persona);
    const sesionFinanzas = await firmarValor(FINANZAS_PROPOSITO, `admin:${persona}`, SESION_DURACION_DIAS);
    if (!sesionPanel || !sesionFinanzas) return json({ ok: false, error: "not_configured" }, 503);
    await limpiarIntentos(db, ip, TIPO);

    const dur = { ...base, path: "/", maxAge: 60 * 60 * 24 * SESION_DURACION_DIAS };
    const res = json({ ok: true, persona });
    res.cookies.set(COOKIE_SESION, sesionPanel, dur);
    res.cookies.set(FINANZAS_COOKIE, sesionFinanzas, dur);
    res.cookies.set(PRE_COOKIE, "", { ...base, path: "/api/panel", maxAge: 0 });
    return res;
  }

  return json({ ok: false, error: "bad_request" }, 400);
}

export async function DELETE() {
  const res = json({ ok: true });
  for (const nombre of [COOKIE_SESION, FINANZAS_COOKIE, "finanzas_persona"]) {
    res.cookies.set(nombre, "", { ...base, path: "/", maxAge: 0 });
  }
  res.cookies.set(PRE_COOKIE, "", { ...base, path: "/api/panel", maxAge: 0 });
  return res;
}
