"use client";

// ── Panel de Redes ──────────────────────────────────────────────────────────
// Lee el resumen de Postiz (solo lectura): qué sale hoy, qué viene, qué falló,
// qué cliente se queda sin contenido y las estadísticas de cada canal.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, BarChart3, CheckCircle2, Clock3, ExternalLink, Loader2, RefreshCw, XCircle } from "lucide-react";
import { ZONA_OFICINA } from "@/lib/reuniones/config";
import type { CanalResumen, PubResumen, ResumenRedes } from "@/lib/redes/resumen";

const POSTIZ = "https://postiz.allitron.io/launches";

const MOTIVOS: Record<string, string> = {
  sin_config: "Falta configurar POSTIZ_URL y POSTIZ_API_KEY en Vercel.",
  llave: "Postiz rechazó la llave de la API. Genera una nueva en Postiz (Settings → Public API) y actualízala en Vercel.",
  sin_conexion: "No hay conexión con el servidor de Postiz. Revisa que el servidor esté encendido.",
  respuesta: "Postiz respondió con un error. Intenta de nuevo en unos minutos.",
};

const hora = (iso: string) => new Intl.DateTimeFormat("es-MX", { hour: "numeric", minute: "2-digit", timeZone: ZONA_OFICINA }).format(new Date(iso));
const dia = (ymd: string) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
};
const num = (n: number) => new Intl.NumberFormat("es-MX", { maximumFractionDigits: 1 }).format(n);

function Estado({ e }: { e: PubResumen["estado"] }) {
  if (e === "publicada") return <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 font-body text-[0.78rem] font-bold text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" /> Publicada</span>;
  if (e === "fallida") return <span className="inline-flex items-center gap-1 rounded-full bg-[#B4541B]/10 px-2.5 py-1 font-body text-[0.78rem] font-bold text-[#B4541B]"><XCircle className="h-3.5 w-3.5" /> Falló</span>;
  return <span className="inline-flex items-center gap-1 rounded-full bg-allitron-blue/10 px-2.5 py-1 font-body text-[0.78rem] font-bold text-allitron-navy"><Clock3 className="h-3.5 w-3.5" /> Programada</span>;
}

function FilaPub({ p, conDia }: { p: PubResumen; conDia?: boolean }) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5">
      <div className="min-w-0 flex-1">
        <p className="font-display text-[0.98rem] font-bold text-[#101820]">
          <span className="font-mono text-[0.85rem] font-normal text-secondary">{conDia ? `${dia(p.ymd)} · ` : ""}{hora(p.fecha)}</span>{" "}
          {p.cliente} <span className="font-body text-[0.85rem] font-semibold text-secondary">· {p.red} · {p.canal}</span>
        </p>
        {p.texto && <p className="mt-0.5 truncate font-body text-[0.92rem] text-secondary">{p.texto}</p>}
        {p.error && <p className="mt-1 font-body text-[0.85rem] text-[#B4541B]">{p.error}</p>}
      </div>
      <span className="flex items-center gap-2">
        <Estado e={p.estado} />
        {p.url && <a href={p.url} target="_blank" rel="noopener noreferrer" aria-label="Ver publicación" className="flex h-8 w-8 items-center justify-center rounded-full bg-allitron-blue/10 text-allitron-blue hover:bg-allitron-blue hover:text-white"><ExternalLink className="h-4 w-4" /></a>}
      </span>
    </li>
  );
}

interface Metrica { nombre: string; total: number; cambio: number | null; porcentaje: "ratio" | "promedio" | null }

function Metricas({ canalId, dias }: { canalId: string; dias: 7 | 30 }) {
  const [m, setM] = useState<Metrica[] | "error" | null>(null);
  useEffect(() => {
    let vivo = true;
    fetch(`/api/redes/estadisticas?canal=${encodeURIComponent(canalId)}&dias=${dias}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => vivo && setM(j.ok ? j.metricas : "error"))
      .catch(() => vivo && setM("error"));
    return () => {
      vivo = false;
    };
  }, [canalId, dias]);
  if (m === null) return <Loader2 className="h-5 w-5 animate-spin text-secondary" />;
  if (m === "error") return <p className="font-body text-[0.92rem] text-secondary">No se pudieron leer las estadísticas de este canal ahora mismo.</p>;
  if (m.length === 0) return <p className="font-body text-[0.92rem] text-secondary">Esta red todavía no entrega estadísticas para este periodo.</p>;
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {m.map((x) => (
        <div key={x.nombre} className="rounded-[16px] bg-white p-4">
          <p className="font-display text-[1.5rem] font-black leading-none text-[#101820]">
            {x.porcentaje === "ratio" ? `${num(x.total * 100)}%` : x.porcentaje === "promedio" ? `${num(x.total)}%` : num(x.total)}
          </p>
          <p className="mt-1 font-body text-[0.88rem] text-secondary">{x.nombre}</p>
          {x.cambio !== null && x.cambio !== 0 && (
            <p className={`mt-1 font-body text-[0.8rem] font-bold ${x.cambio > 0 ? "text-emerald-700" : "text-[#B4541B]"}`}>{x.cambio > 0 ? "▲" : "▼"} {num(Math.abs(x.cambio))}% vs. periodo anterior</p>
          )}
        </div>
      ))}
    </div>
  );
}

function Estadisticas({ canal }: { canal: CanalResumen }) {
  const [dias, setDias] = useState<7 | 30>(7);
  return (
    <div className="border-t border-[#101820]/8 bg-[var(--color-light)] px-5 py-4">
      <div className="mb-3 flex gap-2">
        {([7, 30] as const).map((d) => (
          <button key={d} type="button" onClick={() => setDias(d)} className={`min-h-[36px] rounded-[10px] px-3 font-display text-[0.82rem] font-bold ${dias === d ? "bg-allitron-navy text-white" : "border-2 border-[#101820]/15 bg-white text-[#101820]"}`}>{d} días</button>
        ))}
      </div>
      <Metricas key={`${canal.id}-${dias}`} canalId={canal.id} dias={dias} />
    </div>
  );
}

export default function PanelRedes() {
  const router = useRouter();
  const [r, setR] = useState<ResumenRedes | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [abierto, setAbierto] = useState<string | null>(null);

  // Pide el resumen; solo actualiza estado en callbacks (nunca dentro del efecto directamente).
  const pedir = useCallback(() => {
    return fetch("/api/redes/resumen", { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401) {
          router.replace("/interno/login?next=/interno/redes");
          return;
        }
        const j = await res.json();
        if (j.ok) {
          setR(j);
          setError(null);
        } else setError(MOTIVOS[j.error] ?? MOTIVOS.respuesta);
      })
      .catch(() => setError(MOTIVOS.sin_conexion))
      .finally(() => setCargando(false));
  }, [router]);

  useEffect(() => {
    pedir();
  }, [pedir]);

  function cargar() {
    setCargando(true);
    pedir();
  }

  const card = "neu rounded-[22px] p-5";
  const seccion = "mb-4 font-display text-[1.4rem] font-bold text-[#101820]";
  const lista = "divide-y divide-[#101820]/8 overflow-hidden rounded-[22px] bg-white shadow-[0_8px_24px_rgba(16,24,32,0.06)]";

  return (
    <div className="min-h-svh bg-[var(--color-light)]">
      <div className="mx-auto flex w-full max-w-[1120px] flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-10">
        <Link href="/interno" className="inline-flex min-h-[44px] items-center gap-2 font-display text-[0.85rem] font-bold text-allitron-navy"><ArrowLeft className="h-4 w-4" /> Centro del negocio</Link>
        <span className="flex gap-2">
          <button type="button" onClick={cargar} disabled={cargando} className="inline-flex min-h-[44px] items-center gap-2 rounded-[14px] border-2 border-[#101820]/15 bg-white px-4 font-display text-[0.85rem] font-bold text-[#101820] hover:border-allitron-blue disabled:opacity-50">
            <RefreshCw className={`h-4 w-4 ${cargando ? "animate-spin" : ""}`} /> Actualizar
          </button>
          <a href={POSTIZ} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center gap-2 rounded-[14px] bg-allitron-navy px-4 font-display text-[0.85rem] font-bold text-white hover:bg-[#02303f]">Abrir Postiz <ExternalLink className="h-4 w-4" /></a>
        </span>
      </div>

      <main className="mx-auto w-full max-w-[1120px] px-4 pb-24 pt-2 sm:px-10">
        <h1 className="mb-6 font-display text-[2.2rem] font-black leading-[1.08] tracking-tight text-[#101820] sm:text-[3rem]">Redes</h1>

        {error && <p role="status" className="mb-6 rounded-[16px] border-2 border-allitron-orange/50 bg-allitron-orange/10 px-5 py-4 font-body text-[1rem] text-[#101820]">{error}</p>}
        {!r && cargando && <div className="flex justify-center py-10 text-secondary" role="status"><Loader2 className="h-6 w-6 animate-spin" /></div>}

        {r && (
          <>
            <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { n: r.hoy.programadas + r.hoy.publicadas, t: `Hoy · ${r.hoy.publicadas} ya publicadas` },
                { n: r.prox7, t: "Próximos 7 días" },
                { n: r.mes.publicadas, t: "Publicadas este mes", ok: true },
                { n: r.fallidasRecientes.length, t: "Fallidas · últimos 7 días", alerta: r.fallidasRecientes.length > 0 },
              ].map((x) => (
                <div key={x.t} className={card}>
                  <p className={`font-display text-[2.4rem] font-black leading-none ${x.alerta ? "text-[#B4541B]" : x.ok ? "text-emerald-700" : "text-[#101820]"}`}>{x.n}</p>
                  <p className="mt-2 font-body text-[0.98rem] text-secondary">{x.t}</p>
                </div>
              ))}
            </div>

            {r.alertas.length > 0 && (
              <section className="mb-10" aria-label="Alertas">
                <ul className="space-y-2">
                  {r.alertas.map((a) => (
                    <li key={a} className="flex items-start gap-3 rounded-[16px] border-2 border-allitron-orange/50 bg-allitron-orange/10 px-5 py-3 font-body text-[0.98rem] text-[#101820]">
                      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#B4541B]" /> {a}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="mb-10" aria-label="Hoy">
              <h2 className={seccion}>Hoy · {dia(r.hoyYmd)}</h2>
              {r.hoyLista.length ? (
                <ul className={lista}>{r.hoyLista.map((p) => <FilaPub key={p.id} p={p} />)}</ul>
              ) : (
                <p className="font-body text-[1rem] text-secondary">Hoy no hay publicaciones programadas.</p>
              )}
            </section>

            <section className="mb-10" aria-label="Por cliente">
              <h2 className={seccion}>Por cliente</h2>
              {r.clientes.length ? (
                <div className="overflow-x-auto rounded-[22px] bg-white shadow-[0_8px_24px_rgba(16,24,32,0.06)]">
                  <table className="w-full min-w-[640px] text-left font-body text-[0.95rem]">
                    <thead className="bg-[#101820]/[0.04] font-display text-[0.8rem] uppercase tracking-wider text-secondary">
                      <tr>
                        <th className="px-5 py-3">Cliente</th>
                        <th className="px-3 py-3">Canales</th>
                        <th className="px-3 py-3">Hoy</th>
                        <th className="px-3 py-3">Próx. 7 días</th>
                        <th className="px-3 py-3">Días sin contenido</th>
                        <th className="px-3 py-3">Publicadas mes</th>
                        <th className="px-3 py-3">Fallidas 7 d</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#101820]/8">
                      {r.clientes.map((c) => (
                        <tr key={c.cliente}>
                          <td className="px-5 py-3 font-display font-bold text-[#101820]">{c.cliente}{c.ultimaProgramada && <span className="block font-body text-[0.8rem] font-normal text-secondary">Programado hasta {dia(c.ultimaProgramada)}</span>}</td>
                          <td className="px-3 py-3">{c.canales}</td>
                          <td className="px-3 py-3">{c.hoy}</td>
                          <td className="px-3 py-3">{c.prox7}</td>
                          <td className={`px-3 py-3 font-bold ${c.diasSinContenido7 >= 4 ? "text-[#B4541B]" : "text-[#101820]"}`}>{c.diasSinContenido7} de 7</td>
                          <td className="px-3 py-3 text-emerald-700">{c.publicadasMes}</td>
                          <td className={`px-3 py-3 ${c.fallidas7 ? "font-bold text-[#B4541B]" : ""}`}>{c.fallidas7}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="font-body text-[1rem] text-secondary">Aún no hay canales conectados en Postiz.</p>
              )}
            </section>

            <section className="mb-10" aria-label="Próximos 7 días">
              <h2 className={seccion}>Próximos 7 días</h2>
              {r.proximas.length ? (
                <ul className={lista}>{r.proximas.map((p) => <FilaPub key={p.id} p={p} conDia />)}</ul>
              ) : (
                <p className="font-body text-[1rem] text-secondary">No hay nada programado para los próximos días.</p>
              )}
            </section>

            {r.fallidasRecientes.length > 0 && (
              <section className="mb-10" aria-label="Fallidas">
                <h2 className={seccion}>Fallidas · últimos 7 días</h2>
                <ul className={lista}>{r.fallidasRecientes.map((p) => <FilaPub key={p.id} p={p} conDia />)}</ul>
                <p className="mt-2 font-body text-[0.9rem] text-secondary">Para reintentar, ábrelas en Postiz. Si el canal está desconectado, reconéctalo primero.</p>
              </section>
            )}

            <section className="mb-10" aria-label="Canales y estadísticas">
              <h2 className={seccion}>Canales y estadísticas</h2>
              {r.canales.length ? (
                <ul className={lista}>
                  {r.canales.map((c) => (
                    <li key={c.id}>
                      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                        <span className="flex min-w-0 items-center gap-3">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {c.foto ? <img src={c.foto} alt="" className="h-10 w-10 rounded-full object-cover" /> : <span className="h-10 w-10 rounded-full bg-[#101820]/10" />}
                          <span className="min-w-0">
                            <span className="block truncate font-display font-bold text-[#101820]">{c.nombre}</span>
                            <span className="block font-body text-[0.85rem] text-secondary">{c.red} · {c.cliente}</span>
                          </span>
                        </span>
                        <span className="flex items-center gap-2">
                          {c.estado === "ok" ? (
                            <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-body text-[0.78rem] font-bold text-emerald-700">Conectado</span>
                          ) : (
                            <span className="rounded-full bg-[#B4541B]/10 px-2.5 py-1 font-body text-[0.78rem] font-bold text-[#B4541B]">{c.estado === "desconectado" ? "Desconectado" : "Reconectar"}</span>
                          )}
                          <button type="button" onClick={() => setAbierto(abierto === c.id ? null : c.id)} aria-expanded={abierto === c.id} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[12px] border-2 border-[#101820]/15 bg-white px-3 font-display text-[0.8rem] font-bold text-[#101820] hover:border-allitron-blue">
                            <BarChart3 className="h-4 w-4" /> Estadísticas
                          </button>
                        </span>
                      </div>
                      {abierto === c.id && <Estadisticas canal={c} />}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="font-body text-[1rem] text-secondary">Aún no hay canales conectados.</p>
              )}
            </section>

            <p className="font-body text-[0.85rem] text-secondary">Datos de Postiz · se actualizan cada 5 minutos · estadísticas cada hora.</p>
          </>
        )}
      </main>
    </div>
  );
}
