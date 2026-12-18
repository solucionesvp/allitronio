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

// ── Panel interno (/interno) ─────────────────────────────────────────────
// Un solo inicio de sesión: correo + contraseña + código de app autenticadora
// (/interno/login → /api/panel/auth). Al entrar se emiten dos cookies
// FIRMADAS: la del panel (Inicio, Agenda, Cobros) y la de Finanzas.
// En producción vive en PANEL_HOST (panel.allitron.io): ahí "/" es el panel,
// y /interno en allitron.io redirige al subdominio. Sin PANEL_HOST (local o
// vistas previas de Vercel) funciona igual en /interno del mismo dominio.

const SITIO_PUBLICO = "https://www.allitron.io";

function aLogin(req: NextRequest, destino: string) {
  const url = req.nextUrl.clone();
  url.pathname = "/interno/login";
  url.search = "";
  if (destino !== "/interno") url.searchParams.set("next", destino);
  return NextResponse.redirect(url);
}

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const host = (req.headers.get("host") ?? "").split(":")[0].toLowerCase();
  const panelHost = (process.env.PANEL_HOST ?? "").toLowerCase();
  const enPanel = Boolean(panelHost) && host === panelHost;

  // ── Subdominio del panel: solo sirve el panel ───────────────────────────
  let ruta = pathname;
  if (enPanel) {
    if (pathname === "/") ruta = "/interno";
    else if (pathname === "/login") ruta = "/interno/login";
    else if (!pathname.startsWith("/interno")) return NextResponse.redirect(`${SITIO_PUBLICO}${pathname}${search}`);
  } else if (panelHost && (host === "allitron.io" || host === "www.allitron.io") && pathname.startsWith("/interno")) {
    return NextResponse.redirect(`https://${panelHost}${pathname}${search}`);
  }
  const reescribir = () => {
    if (ruta === pathname) return NextResponse.next();
    const url = req.nextUrl.clone();
    url.pathname = ruta;
    return NextResponse.rewrite(url);
  };

  // ── Entregas de clientes: siguen con su código por entrega ──────────────
  if (ruta.startsWith("/entregas/acceso")) return NextResponse.next();
  const entregasMatch = ENTREGAS_PROTECTED.find((p) => ruta.startsWith(p.prefix));
  if (entregasMatch) {
    // Cookie firmada: un "ok" escrito a mano ya no abre la entrega.
    const authed = (await verificarValor(`entregas:${entregasMatch.scope}`, req.cookies.get(entregasMatch.scope)?.value)) === "ok";
    if (authed) return NextResponse.next();

    const url = req.nextUrl.clone();
    url.pathname = "/entregas/acceso";
    url.search = "";
    url.searchParams.set("next", ruta);
    url.searchParams.set("scope", entregasMatch.scope);
    return NextResponse.redirect(url);
  }

  if (!ruta.startsWith("/interno")) return NextResponse.next();

  if (ruta.startsWith("/interno/login")) return reescribir();
  // Pantallas de código antiguas → el login nuevo.
  if (ruta.startsWith("/interno/reuniones/acceso") || ruta.startsWith("/interno/finanzas/acceso")) {
    return aLogin(req, req.nextUrl.searchParams.get("next") ?? "/interno");
  }

  const persona = await verificarSesion(req.cookies.get(COOKIE_SESION)?.value);
  if (!persona) return aLogin(req, ruta);

  if (ruta.startsWith("/interno/finanzas")) {
    const sesion = await leerSesionFinanzas(req.cookies.get(FINANZAS_COOKIE)?.value);
    if (!sesion || sesion.role !== "admin") return aLogin(req, ruta);
  }

  return reescribir();
}

// Todas las páginas (para poder atender el subdominio del panel), excepto
// las API y los archivos estáticos.
export const config = {
  matcher: ["/((?!api/|_next/|.*\\..*).*)"],
};
