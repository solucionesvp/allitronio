"use client";

// ── HubInterno — el centro del negocio ──────────────────────────────────────
// Alli saluda, muestra lo de hoy y desde aquí se entra a cada módulo.
// Para sumar un módulo nuevo (Finanzas, Newsletter…) solo se agrega una
// entrada en MODULOS; el marco y el acceso ya están resueltos.

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, CalendarDays, Landmark, Loader2, LogOut, Mail, Megaphone, Wallet } from "lucide-react";
import { pesos } from "@/lib/cobros/calculos";
import { fechaYmd } from "@/lib/cobros/formato";
import { AlliEscena } from "@/components/propuestas/AlliEscena";
import { ZONA_OFICINA } from "@/lib/reuniones/config";
import { ymdEnZona } from "@/lib/reuniones/tz";

interface Resumen {
  persona: string;
  hoy: number;
  porMarcar: number;
  proximas: number;
}

interface ResumenCobros {
  porCobrar: number;
  nPorCobrar: number;
  vencido: number;
  nVencidos: number;
  cobradoMes: number;
  borradores: number;
  sinEnviar: number;
  pendientes: { id: string; folio: string; cliente: string; saldo: number; estado_pago: string; vence: string | null }[];
}

interface ResumenRedesHub {
  hoy: { programadas: number; publicadas: number; fallidas: number };
  prox7: number;
  fallidasRecientes: unknown[];
  alertas: string[];
  canales: unknown[];
}

// externo: herramienta en otro subdominio (servidor propio). Abre en pestaña
// nueva y tiene su propio acceso; no pasa por la sesión de /interno.
const MODULOS: { id: string; titulo: string; texto: string; href?: string; externo?: boolean; icono: React.ReactNode; nota?: string }[] = [
  { id: "reuniones", titulo: "Reuniones", texto: "Agenda, nuevas reuniones, productos, horarios y bloqueos.", href: "/interno/reuniones", icono: <CalendarDays className="h-7 w-7" /> },
  { id: "cobros", titulo: "Cobros", texto: "Comprobantes, abonos y saldos de cada cliente, ligados a sus citas.", href: "/interno/cobros", icono: <Wallet className="h-7 w-7" /> },
  { id: "finanzas", titulo: "Finanzas", texto: "Control financiero del negocio.", href: "/interno/finanzas", icono: <Landmark className="h-7 w-7" /> },
  { id: "redes", titulo: "Redes", texto: "Lo que se publica hoy, lo programado, lo que falló y estadísticas por cliente.", href: "/interno/redes", icono: <Megaphone className="h-7 w-7" /> },
  { id: "postiz", titulo: "Postiz", texto: "Crear y programar publicaciones en Facebook, Instagram y más.", href: "https://postiz.allitron.io/auth/login", externo: true, icono: <Megaphone className="h-7 w-7" />, nota: "Servidor propio · acceso aparte" },
  { id: "newsletter", titulo: "Newsletter", texto: "Correos a clientes y seguimiento.", icono: <Mail className="h-7 w-7" />, nota: "Próximamente" },
];

export default function HubInterno() {
  const router = useRouter();
  const [r, setR] = useState<Resumen | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [cb, setCb] = useState<ResumenCobros | "sin_esquema" | "error" | null>(null);
  const [rd, setRd] = useState<ResumenRedesHub | "sin_config" | "error" | null>(null);

  useEffect(() => {
    let vivo = true;
    fetch("/api/redes/resumen", { cache: "no-store" })
      .then(async (res) => {
        const j = await res.json().catch(() => ({}));
        if (!vivo) return;
        setRd(j.ok ? (j as ResumenRedesHub) : j.error === "sin_config" ? "sin_config" : "error");
      })
      .catch(() => vivo && setRd("error"));
    return () => {
      vivo = false;
    };
  }, []);

  useEffect(() => {
    let vivo = true;
    fetch("/api/cobros/admin/resumen", { cache: "no-store" })
      .then(async (res) => {
        const j = await res.json().catch(() => ({}));
        if (!vivo) return;
        setCb(j.ok ? (j as ResumenCobros) : j.error === "sin_esquema" ? "sin_esquema" : "error");
      })
      .catch(() => vivo && setCb("error"));
    return () => {
      vivo = false;
    };
  }, []);

  useEffect(() => {
    let vivo = true;
    fetch("/api/reuniones/admin/datos", { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401) return router.replace("/interno/login?next=/interno");
        const j = await res.json();
        if (!vivo) return;
        if (!j.ok) return setAviso("No pudimos leer la agenda ahora mismo. Los módulos siguen disponibles.");
        const ahora = Date.now();
        const hoyYmd = ymdEnZona(new Date(ahora), ZONA_OFICINA);
        const conf = (j.reuniones as { estado: string; inicio: string; fin: string }[]).filter((x) => x.estado === "confirmada");
        setR({
          persona: j.persona,
          hoy: conf.filter((x) => Date.parse(x.fin) > ahora && ymdEnZona(new Date(x.inicio), ZONA_OFICINA) === hoyYmd).length,
          porMarcar: conf.filter((x) => Date.parse(x.fin) <= ahora).length,
          proximas: conf.filter((x) => Date.parse(x.fin) > ahora).length,
        });
      })
      .catch(() => vivo && setAviso("Sin conexión con el servidor."));
    return () => {
      vivo = false;
    };
  }, [router]);

  async function salir() {
    await fetch("/api/panel/auth", { method: "DELETE" });
    router.replace("/interno/login");
  }

  const saludo = r
    ? r.hoy > 0
      ? `Hola, ${r.persona}. Hoy tienes ${r.hoy} ${r.hoy === 1 ? "reunión pendiente" : "reuniones pendientes"}.${r.porMarcar > 0 ? ` Y ${r.porMarcar} por marcar como realizada o sin asistencia.` : ""}`
      : `Hola, ${r.persona}. Hoy no tienes reuniones pendientes.${r.porMarcar > 0 ? ` Eso sí, ${r.porMarcar} esperan que las marques como realizadas o sin asistencia.` : ""}`
    : "Hola, soy Alli. Aquí está todo el negocio en un solo lugar.";
  const salenHoy = rd && typeof rd === "object" ? rd.hoy.programadas + rd.hoy.publicadas : 0;
  const notaRedes =
    rd && typeof rd === "object" && rd.canales.length > 0
      ? ` En redes: ${salenHoy === 0 ? "hoy no sale nada" : `hoy ${salenHoy === 1 ? "sale 1 publicación" : `salen ${salenHoy} publicaciones`}`}${rd.fallidasRecientes.length > 0 ? `, y ${rd.fallidasRecientes.length} ${rd.fallidasRecientes.length === 1 ? "falló" : "fallaron"} esta semana` : ""}.`
      : "";

  return (
    <div className="min-h-svh bg-[var(--color-light)]">
      <div className="mx-auto flex w-full max-w-[1120px] items-center justify-between px-4 py-4 sm:px-10">
        <span className="font-display text-[0.8rem] font-bold uppercase tracking-[0.3em] text-allitron-navy">Allitron · Interno</span>
        <button type="button" onClick={salir} className="inline-flex min-h-[44px] items-center gap-2 rounded-[14px] border-2 border-[#101820]/15 bg-white px-4 font-display text-[0.85rem] font-bold text-[#101820] hover:border-allitron-blue">
          <LogOut className="h-4 w-4" /> Salir
        </button>
      </div>
      <main className="mx-auto w-full max-w-[1120px] px-4 pb-24 pt-4 sm:px-10">
        <h1 className="mb-6 font-display text-[2.2rem] font-black leading-[1.08] tracking-tight text-[#101820] sm:text-[3rem]">Centro del negocio</h1>
        <div className="mb-10">
          <AlliEscena escena="plan" mensaje={`${saludo}${notaRedes}`} prioridad compacta />
        </div>
        {aviso && <p role="status" className="mb-6 rounded-[16px] border-2 border-allitron-orange/50 bg-allitron-orange/10 px-5 py-4 font-body text-[1rem] text-[#101820]">{aviso}</p>}

        {r === null && !aviso ? (
          <div className="flex justify-center py-8 text-secondary" role="status"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : r ? (
          <div className="mb-10 grid gap-4 sm:grid-cols-3">
            {[
              { n: r.hoy, t: "Hoy" },
              { n: r.proximas, t: "Próximas en total" },
              { n: r.porMarcar, t: "Por marcar", alerta: r.porMarcar > 0 },
            ].map((x) => (
              <div key={x.t} className="neu rounded-[22px] p-5">
                <p className={`font-display text-[2.6rem] font-black leading-none ${x.alerta ? "text-[#B4541B]" : "text-[#101820]"}`}>{x.n}</p>
                <p className="mt-2 font-body text-[1rem] text-secondary">{x.t}</p>
              </div>
            ))}
          </div>
        ) : null}

        <section className="mb-10" aria-label="Cobros">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <h2 className="font-display text-[1.5rem] font-bold text-[#101820]">Cobros</h2>
            <span className="flex flex-wrap gap-2">
              <Link href="/interno/cobros" className="inline-flex min-h-[44px] items-center rounded-[14px] border-2 border-[#101820]/15 bg-white px-4 font-display text-[0.85rem] font-bold text-[#101820] hover:border-allitron-blue">Ver todos</Link>
              <Link href="/interno/cobros?nuevo=1" className="inline-flex min-h-[44px] items-center rounded-[14px] bg-allitron-navy px-4 font-display text-[0.85rem] font-bold text-white hover:bg-[#02303f]">Nuevo cobro</Link>
            </span>
          </div>
          {cb === null ? (
            <div className="flex justify-center py-6 text-secondary" role="status"><Loader2 className="h-6 w-6 animate-spin" /></div>
          ) : cb === "sin_esquema" ? (
            <p role="status" className="rounded-[16px] border-2 border-allitron-orange/50 bg-allitron-orange/10 px-5 py-4 font-body text-[1rem] text-[#101820]">Falta correr <code>supabase/cobros-schema.sql</code> en Supabase para activar Cobros.</p>
          ) : cb === "error" ? (
            <p role="status" className="rounded-[16px] border-2 border-allitron-orange/50 bg-allitron-orange/10 px-5 py-4 font-body text-[1rem] text-[#101820]">No pudimos leer los cobros ahora mismo. Entra al módulo para revisar.</p>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-3">
                {[
                  { v: pesos(cb.porCobrar), t: `Por cobrar · ${cb.nPorCobrar} ${cb.nPorCobrar === 1 ? "cobro" : "cobros"}` },
                  { v: pesos(cb.vencido), t: `Vencido · ${cb.nVencidos}`, alerta: cb.nVencidos > 0 },
                  { v: pesos(cb.cobradoMes), t: "Cobrado este mes", ok: true },
                ].map((x) => (
                  <div key={x.t} className="neu rounded-[22px] p-5">
                    <p className={`font-display text-[1.9rem] font-black leading-none ${x.alerta ? "text-[#B4541B]" : x.ok ? "text-emerald-700" : "text-[#101820]"}`}>{x.v}</p>
                    <p className="mt-2 font-body text-[1rem] text-secondary">{x.t}</p>
                  </div>
                ))}
              </div>
              {(cb.borradores > 0 || cb.sinEnviar > 0) && (
                <p className="mt-3 font-body text-[0.92rem] text-secondary">
                  {cb.sinEnviar > 0 && <span>{cb.sinEnviar} {cb.sinEnviar === 1 ? "cobro emitido sin enviar por correo" : "cobros emitidos sin enviar por correo"}. </span>}
                  {cb.borradores > 0 && <span>{cb.borradores} {cb.borradores === 1 ? "borrador sin emitir" : "borradores sin emitir"}.</span>}
                </p>
              )}
              {cb.pendientes.length > 0 ? (
                <ul className="mt-4 divide-y divide-[#101820]/8 overflow-hidden rounded-[22px] bg-white shadow-[0_8px_24px_rgba(16,24,32,0.06)]">
                  {cb.pendientes.map((p) => (
                    <li key={p.id}>
                      <Link href={`/interno/cobros?id=${p.id}`} className="flex min-h-[56px] flex-wrap items-center justify-between gap-2 px-5 py-3 hover:bg-allitron-blue/5">
                        <span className="min-w-0"><span className="font-mono text-[0.82rem] text-secondary">{p.folio}</span> <span className="font-display font-bold text-[#101820]">{p.cliente}</span>{p.vence && <span className="ml-2 font-body text-[0.82rem] text-secondary">vence {fechaYmd(p.vence)}</span>}</span>
                        <span className={`font-display font-black ${p.estado_pago === "vencido" ? "text-[#B4541B]" : "text-[#101820]"}`}>{pesos(p.saldo)}{p.estado_pago === "vencido" && <span className="ml-2 text-[0.72rem] uppercase tracking-wider">vencido</span>}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 font-body text-[1rem] text-secondary">No hay cobros pendientes. Todo al corriente.</p>
              )}
            </>
          )}
        </section>

        <section className="mb-10" aria-label="Redes">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <h2 className="font-display text-[1.5rem] font-bold text-[#101820]">Redes</h2>
            <Link href="/interno/redes" className="inline-flex min-h-[44px] items-center rounded-[14px] border-2 border-[#101820]/15 bg-white px-4 font-display text-[0.85rem] font-bold text-[#101820] hover:border-allitron-blue">Ver detalle</Link>
          </div>
          {rd === null ? (
            <div className="flex justify-center py-6 text-secondary" role="status"><Loader2 className="h-6 w-6 animate-spin" /></div>
          ) : rd === "sin_config" ? (
            <p role="status" className="rounded-[16px] border-2 border-allitron-orange/50 bg-allitron-orange/10 px-5 py-4 font-body text-[1rem] text-[#101820]">Falta configurar <code>POSTIZ_URL</code> y <code>POSTIZ_API_KEY</code> en Vercel para ver Redes aquí.</p>
          ) : rd === "error" ? (
            <p role="status" className="rounded-[16px] border-2 border-allitron-orange/50 bg-allitron-orange/10 px-5 py-4 font-body text-[1rem] text-[#101820]">No pudimos leer Postiz ahora mismo. Entra a Redes para revisar.</p>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-3">
                {[
                  { n: salenHoy, t: `Salen hoy · ${rd.hoy.publicadas} ya publicadas` },
                  { n: rd.prox7, t: "Próximos 7 días" },
                  { n: rd.fallidasRecientes.length, t: "Fallidas esta semana", alerta: rd.fallidasRecientes.length > 0 },
                ].map((x) => (
                  <div key={x.t} className="neu rounded-[22px] p-5">
                    <p className={`font-display text-[2.6rem] font-black leading-none ${x.alerta ? "text-[#B4541B]" : "text-[#101820]"}`}>{x.n}</p>
                    <p className="mt-2 font-body text-[1rem] text-secondary">{x.t}</p>
                  </div>
                ))}
              </div>
              {rd.alertas.length > 0 && (
                <ul className="mt-4 space-y-2">
                  {rd.alertas.slice(0, 4).map((a) => (
                    <li key={a} className="rounded-[14px] border-2 border-allitron-orange/50 bg-allitron-orange/10 px-4 py-2.5 font-body text-[0.95rem] text-[#101820]">{a}</li>
                  ))}
                  {rd.alertas.length > 4 && <li className="font-body text-[0.9rem] text-secondary">Y {rd.alertas.length - 4} más en Redes.</li>}
                </ul>
              )}
            </>
          )}
        </section>

        <h2 className="mb-4 font-display text-[1.5rem] font-bold text-[#101820]">Módulos</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {MODULOS.map((m) => {
            const dentro = (
              <>
                <span className="flex w-full items-start justify-between">
                  <span className="flex h-14 w-14 items-center justify-center rounded-[16px] bg-allitron-blue/10 text-allitron-blue">{m.icono}</span>
                  {m.href && <span className="flex h-10 w-10 items-center justify-center rounded-full bg-allitron-blue/10 text-allitron-blue transition-colors group-hover:bg-allitron-blue group-hover:text-white"><ArrowUpRight size={20} /></span>}
                </span>
                <span className="mt-5 block font-display text-[1.4rem] font-bold text-[#101820]">{m.titulo}</span>
                <span className="mt-1 block font-body text-[1rem] leading-[1.6] text-secondary">{m.texto}</span>
                {m.nota && <span className="mt-3 inline-block rounded-full bg-[#101820]/[0.07] px-3 py-1 font-body text-[0.85rem] font-semibold text-secondary">{m.nota}</span>}
              </>
            );
            const clases = "neu neu-hover group flex min-h-[200px] flex-col rounded-[26px] p-6 focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-allitron-orange";
            if (m.href && m.externo) {
              return <a key={m.id} href={m.href} target="_blank" rel="noopener noreferrer" className={clases}>{dentro}</a>;
            }
            return m.href ? (
              <Link key={m.id} href={m.href} className="neu neu-hover group flex min-h-[200px] flex-col rounded-[26px] p-6 focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-allitron-orange">{dentro}</Link>
            ) : (
              <div key={m.id} className="flex min-h-[200px] flex-col rounded-[26px] border-2 border-dashed border-[#101820]/15 p-6 opacity-80">{dentro}</div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
