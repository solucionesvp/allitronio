import { NextRequest, NextResponse } from "next/server";
import { COOKIE_SESION } from "@/lib/reuniones/config";
import { verificarSesion } from "@/lib/reuniones/session";
import { verificarValor } from "@/lib/cookieFirmada";
import { FINANZAS_COOKIE, leerSesionFinanzas } from "@/lib/finanzasAuth";

// ── Candado de /entregas y /interno — protección real, del lado del servidor
// No es un truco de JS en el cliente: si no hay cookie válida, el servidor
// nunca manda el HTML de la página protegida, redirige a la pantalla de acceso.

type EntregasScope = "entregas_familia" | "entregas_shineray" | "entregas_fundadores" | "entregas_nayarit" | "entregas_allitron_shineray" | "entregas_isuzu" | "entregas_nutrimontse" | "entregas_viesaine" | "entregas_ibs";

const ENTREGAS_PROTECTED: { prefix: string; scope: EntregasScope }[] = [
  { prefix: "/entregas/valdes-menchaca-talavera", scope: "entregas_familia" },
  { prefix: "/entregas/shineray", scope: "entregas_shineray" },
  { prefix: "/entregas/fundadores-agosto26", scope: "entregas_fundadores" },
  { prefix: "/entregas/nayarit-innovador", scope: "entregas_nayarit" },
  { prefix: "/entregas/allitron-shineray", scope: "entregas_allitron_shineray" },
  { prefix: "/entregas/isuzu", scope: "entregas_isuzu" },
  { prefix: "/entregas/nutrimontse", scope: "entregas_nutrimontse" },
  { prefix: "/entregas/viesaine", scope: "entregas_viesaine" },
  { prefix: "/entregas/ibs", scope: "entregas_ibs" },
];

// ── /interno/finanzas — control financiero (no público, no indexado) ──────
// La cookie "finanzas_session" guarda "<rol>:<persona>" FIRMADO (cookieFirmada).
// admin puede cargar/editar/eliminar movimientos,
// viewer (Miki) solo puede consultar. La restricción de escritura real se
// aplica otra vez en cada API route — el middleware solo decide quién entra.
const FINANZAS_ROLES = new Set(["admin", "viewer"]);

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname.startsWith("/entregas/acceso")) {
    return NextResponse.next();
  }
  if (pathname.startsWith("/interno/finanzas/acceso")) {
    return NextResponse.next();
  }
  if (pathname.startsWith("/interno/reuniones/acceso")) {
    return NextResponse.next();
  }

  const entregasMatch = ENTREGAS_PROTECTED.find((p) => pathname.startsWith(p.prefix));
  if (entregasMatch) {
    // Cookie firmada: un "ok" escrito a mano ya no abre la entrega.
    const authed = (await verificarValor(`entregas:${entregasMatch.scope}`, req.cookies.get(entregasMatch.scope)?.value)) === "ok";
    if (authed) return NextResponse.next();

    const url = req.nextUrl.clone();
    url.pathname = "/entregas/acceso";
    url.search = "";
    url.searchParams.set("next", pathname);
    url.searchParams.set("scope", entregasMatch.scope);
    return NextResponse.redirect(url);
  }

  // ── /interno/reuniones — agenda del equipo. A diferencia de las cookies de
  // arriba (valor fijo), esta sesión va FIRMADA (HMAC): no se puede fabricar.
  if (pathname === "/interno" || pathname === "/interno/" || pathname.startsWith("/interno/reuniones") || pathname.startsWith("/interno/cobros")) {
    const persona = await verificarSesion(req.cookies.get(COOKIE_SESION)?.value);
    if (persona) return NextResponse.next();

    const url = req.nextUrl.clone();
    url.pathname = "/interno/reuniones/acceso";
    url.search = "";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  if (pathname.startsWith("/interno/finanzas")) {
    // Cookie firmada "<rol>:<persona>": un "admin" escrito a mano ya no entra.
    const sesion = await leerSesionFinanzas(req.cookies.get(FINANZAS_COOKIE)?.value);
    if (sesion && FINANZAS_ROLES.has(sesion.role)) return NextResponse.next();

    const url = req.nextUrl.clone();
    url.pathname = "/interno/finanzas/acceso";
    url.search = "";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/entregas/:path*", "/interno/:path*"],
};
