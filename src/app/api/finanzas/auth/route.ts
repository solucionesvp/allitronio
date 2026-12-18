import { NextResponse } from "next/server";

// Acceso por código RETIRADO. El panel interno usa un solo inicio de sesión
// (correo + contraseña + app autenticadora): /interno/login → /api/panel/auth.
// Esta ruta se deja respondiendo 410 para que ningún código viejo vuelva a abrir nada.
export async function POST() {
  return NextResponse.json({ ok: false, error: "retirado", usar: "/interno/login" }, { status: 410, headers: { "Cache-Control": "no-store" } });
}
