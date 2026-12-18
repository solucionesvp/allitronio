import { NextRequest, NextResponse } from "next/server";
import { personaAdmin } from "@/lib/reuniones/admin";
import { ZONA_OFICINA } from "@/lib/reuniones/config";
import { canales, publicaciones, postizConfigurado, PostizError } from "@/lib/redes/postiz";
import { armarResumen } from "@/lib/redes/resumen";

// GET /api/redes/resumen — lo que se publica hoy, lo programado, lo que falló
// y qué cliente se queda sin contenido. Solo lectura; requiere sesión del panel.
export async function GET(req: NextRequest) {
  const h = { "Cache-Control": "no-store" };
  if (!(await personaAdmin(req))) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401, headers: h });
  if (!postizConfigurado()) return NextResponse.json({ ok: false, error: "sin_config" }, { status: 503, headers: h });

  const ahora = new Date();
  // Desde el inicio del mes anterior al día 1 (o 8 días atrás) hasta 8 días adelante.
  const inicioMes = new Date(ahora.getFullYear(), ahora.getMonth(), 1);
  const desde = new Date(Math.min(inicioMes.getTime() - 864e5, ahora.getTime() - 8 * 864e5));
  const hasta = new Date(ahora.getTime() + 8 * 864e5);

  try {
    const [c, p] = await Promise.all([canales(), publicaciones(desde, hasta)]);
    return NextResponse.json(armarResumen(c, p, ahora, ZONA_OFICINA), { headers: h });
  } catch (e) {
    const motivo = e instanceof PostizError ? e.motivo : "respuesta";
    return NextResponse.json({ ok: false, error: motivo }, { status: 502, headers: h });
  }
}
