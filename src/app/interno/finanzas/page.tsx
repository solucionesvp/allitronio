import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { FINANZAS_COOKIE, leerSesionFinanzas } from "@/lib/finanzasAuth";
import { getFinanzasSupabase } from "@/lib/supabaseFinanzas";
import FinanzasDashboard, {
  type Movimiento,
  type Proyecto,
  type Servicio,
  type AuditoriaEntry,
  type Nota,
} from "@/components/finanzas/FinanzasDashboard";

export default async function FinanzasPage() {
  const cookieStore = await cookies();
  // Segunda revisión además del middleware: sin cookie firmada válida no se
  // lee ningún dato (antes bastaba con que existiera la cookie).
  const sesion = await leerSesionFinanzas(cookieStore.get(FINANZAS_COOKIE)?.value);
  if (!sesion) redirect("/interno/finanzas/acceso?next=/interno/finanzas");
  const role = sesion.role;

  const supabase = getFinanzasSupabase();

  let movimientos: Movimiento[] = [];
  let proyectos: Proyecto[] = [];
  let servicios: Servicio[] = [];
  let auditoria: AuditoriaEntry[] = [];
  let notas: Nota[] = [];
  let tipoCambio = 16.95;
  const configurado = Boolean(supabase);

  if (supabase) {
    const [{ data: movs }, { data: cfg }, { data: proys }, { data: servs }, { data: notasData }, auditRes] = await Promise.all([
      supabase.from("finanzas_movimientos").select("*").order("orden", { ascending: true }),
      supabase.from("finanzas_config").select("*").eq("id", 1).maybeSingle(),
      supabase.from("finanzas_proyectos").select("*").order("orden", { ascending: true }),
      supabase.from("finanzas_servicios").select("*").order("created_at", { ascending: true }),
      supabase.from("finanzas_notas").select("*").order("created_at", { ascending: false }),
      role === "admin"
        ? supabase.from("finanzas_auditoria").select("*").order("momento", { ascending: false }).limit(200)
        : Promise.resolve({ data: [] as AuditoriaEntry[] }),
    ]);
    movimientos = (movs as Movimiento[]) || [];
    proyectos = (proys as Proyecto[]) || [];
    servicios = (servs as Servicio[]) || [];
    notas = (notasData as Nota[]) || [];
    auditoria = (auditRes.data as AuditoriaEntry[]) || [];
    if (cfg?.tipo_cambio) tipoCambio = cfg.tipo_cambio;
  }

  return (
    <FinanzasDashboard
      role={role}
      initialMovimientos={movimientos}
      initialProyectos={proyectos}
      initialServicios={servicios}
      initialAuditoria={auditoria}
      initialNotas={notas}
      initialTipoCambio={tipoCambio}
      configurado={configurado}
    />
  );
}
