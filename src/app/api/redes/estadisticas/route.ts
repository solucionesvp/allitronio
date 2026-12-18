import { NextRequest, NextResponse } from "next/server";
import { personaAdmin } from "@/lib/reuniones/admin";
import { estadisticasCanal, postizConfigurado, PostizError } from "@/lib/redes/postiz";

// GET /api/redes/estadisticas?canal=<id>&dias=7|30 — métricas del canal que
// Postiz obtiene de la red (alcance, interacción…). Caché de 1 hora.
export async function GET(req: NextRequest) {
  const h = { "Cache-Control": "no-store" };
  if (!(await personaAdmin(req))) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401, headers: h });
  if (!postizConfigurado()) return NextResponse.json({ ok: false, error: "sin_config" }, { status: 503, headers: h });

  const canal = req.nextUrl.searchParams.get("canal") ?? "";
  const dias = req.nextUrl.searchParams.get("dias") === "30" ? 30 : 7;
  try {
    const metricas = (await estadisticasCanal(canal, dias)).map((m) => {
      const serie = (m.data ?? []).map((d) => Number(d.total) || 0);
      const total = m.total !== undefined ? Number(m.total) || 0 : m.average ? serie.reduce((a, b) => a + b, 0) / (serie.length || 1) : serie.reduce((a, b) => a + b, 0);
      return { nombre: m.label, total, cambio: typeof m.percentageChange === "number" ? m.percentageChange : null, porcentaje: m.ratio ? "ratio" : m.average ? "promedio" : null, serie };
    });
    return NextResponse.json({ ok: true, dias, metricas }, { headers: h });
  } catch (e) {
    const motivo = e instanceof PostizError ? e.motivo : "respuesta";
    return NextResponse.json({ ok: false, error: motivo }, { status: 502, headers: h });
  }
}
