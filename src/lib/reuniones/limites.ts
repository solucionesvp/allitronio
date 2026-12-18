import type { SupabaseClient } from "@supabase/supabase-js";

// Límites por IP guardados en Supabase (en serverless cada invocación puede
// correr en una instancia distinta: la memoria del proceso no sirve).
// "entregas_fallido": códigos equivocados en /entregas (misma tabla).

export type TipoIntento = "reserva" | "login_fallido" | "entregas_fallido" | "panel_fallido";

export async function intentosRecientes(
  db: SupabaseClient,
  ip: string,
  tipo: TipoIntento,
  ventanaMin: number
): Promise<number> {
  const desde = new Date(Date.now() - ventanaMin * 60_000).toISOString();
  const { count } = await db
    .from("reuniones_intentos")
    .select("id", { count: "exact", head: true })
    .eq("ip", ip)
    .eq("tipo", tipo)
    .gt("creado_en", desde);
  return count ?? 0;
}

export async function registrarIntento(db: SupabaseClient, ip: string, tipo: TipoIntento) {
  await db.from("reuniones_intentos").insert({ ip, tipo });
}

export async function limpiarIntentos(db: SupabaseClient, ip: string, tipo: Exclude<TipoIntento, "reserva">) {
  await db.from("reuniones_intentos").delete().eq("ip", ip).eq("tipo", tipo);
}
