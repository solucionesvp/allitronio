// ── Resumen de redes para el panel ──────────────────────────────────────────
// Función pura (sin red): recibe canales y publicaciones de Postiz y arma lo
// que ve el panel. Fechas siempre en la zona de la oficina (Tepic).

import { sumarDias, ymdEnZona } from "@/lib/reuniones/tz";
import type { CanalPostiz, PostPostiz } from "./postiz";

export const SIN_CLIENTE = "Sin cliente asignado";
/** Días hacia adelante sin nada programado que disparan la alerta. */
export const DIAS_ALERTA_SIN_CONTENIDO = 3;

export type EstadoPub = "programada" | "publicada" | "fallida";

export interface PubResumen {
  id: string;
  fecha: string; // ISO
  ymd: string;
  canal: string;
  red: string;
  cliente: string;
  estado: EstadoPub;
  texto: string;
  url: string | null;
  error: string | null;
}

export interface CanalResumen {
  id: string;
  nombre: string;
  red: string;
  foto: string | null;
  cliente: string;
  estado: "ok" | "desconectado" | "reconectar";
}

export interface ClienteResumen {
  cliente: string;
  canales: number;
  hoy: number;
  prox7: number;
  diasSinContenido7: number;
  publicadasMes: number;
  fallidas7: number;
  ultimaProgramada: string | null; // ymd
}

export interface ResumenRedes {
  ok: true;
  actualizado: string;
  hoyYmd: string;
  canales: CanalResumen[];
  hoy: { programadas: number; publicadas: number; fallidas: number };
  prox7: number;
  mes: { publicadas: number; fallidas: number };
  hoyLista: PubResumen[];
  proximas: PubResumen[]; // próximos 7 días (sin hoy)
  fallidasRecientes: PubResumen[]; // últimos 7 días
  clientes: ClienteResumen[];
  alertas: string[];
}

const RED: Record<string, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  "instagram-standalone": "Instagram",
  threads: "Threads",
  tiktok: "TikTok",
  youtube: "YouTube",
  linkedin: "LinkedIn",
  "linkedin-page": "LinkedIn",
  x: "X",
  pinterest: "Pinterest",
  gmb: "Google Business",
};

export function nombreRed(identifier: string | undefined): string {
  if (!identifier) return "Red";
  return RED[identifier] ?? identifier.charAt(0).toUpperCase() + identifier.slice(1);
}

function textoPlano(html: string | null | undefined, max = 90): string {
  const t = (html ?? "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

const ESTADO: Record<string, EstadoPub | undefined> = { QUEUE: "programada", PUBLISHED: "publicada", ERROR: "fallida" };

export function armarResumen(canalesP: CanalPostiz[], postsP: PostPostiz[], ahora: Date, zona: string): ResumenRedes {
  const hoyYmd = ymdEnZona(ahora, zona);
  const en7 = sumarDias(hoyYmd, 6);
  const hace7 = sumarDias(hoyYmd, -7);
  const inicioMes = `${hoyYmd.slice(0, 7)}-01`;

  const canales: CanalResumen[] = canalesP.map((c) => ({
    id: c.id,
    nombre: c.name,
    red: nombreRed(c.identifier),
    foto: c.picture ?? null,
    cliente: c.customer?.name?.trim() || SIN_CLIENTE,
    estado: c.disabled ? "desconectado" : c.reconnectSuggested ? "reconectar" : "ok",
  }));
  const porId = new Map(canales.map((c) => [c.id, c]));

  const pubs: PubResumen[] = [];
  for (const p of postsP) {
    const estado = ESTADO[p.state];
    if (!estado || !p.publishDate) continue; // borradores fuera
    const canal = p.integration?.id ? porId.get(p.integration.id) : undefined;
    const fecha = new Date(p.publishDate);
    if (Number.isNaN(fecha.getTime())) continue;
    pubs.push({
      id: p.id,
      fecha: fecha.toISOString(),
      ymd: ymdEnZona(fecha, zona),
      canal: canal?.nombre ?? p.integration?.name ?? "Canal",
      red: canal?.red ?? nombreRed(p.integration?.providerIdentifier),
      cliente: canal?.cliente ?? SIN_CLIENTE,
      estado,
      texto: textoPlano(p.content),
      url: p.releaseURL || null,
      error: p.error ? textoPlano(p.error, 160) : null,
    });
  }
  pubs.sort((a, b) => a.fecha.localeCompare(b.fecha));

  const hoyLista = pubs.filter((p) => p.ymd === hoyYmd);
  const proximas = pubs.filter((p) => p.ymd > hoyYmd && p.ymd <= en7 && p.estado === "programada");
  const fallidasRecientes = pubs.filter((p) => p.estado === "fallida" && p.ymd >= hace7 && p.ymd <= hoyYmd).reverse();
  const delMes = pubs.filter((p) => p.ymd >= inicioMes && p.ymd <= hoyYmd);

  // Por cliente (incluye clientes con canales pero sin publicaciones).
  const nombres = new Set<string>([...canales.map((c) => c.cliente), ...pubs.map((p) => p.cliente)]);
  const dias7 = Array.from({ length: 7 }, (_, i) => sumarDias(hoyYmd, i));
  const clientes: ClienteResumen[] = [...nombres].map((cliente) => {
    const mias = pubs.filter((p) => p.cliente === cliente);
    const futuras = mias.filter((p) => p.ymd >= hoyYmd && p.estado !== "fallida");
    const diasCon = new Set(futuras.filter((p) => p.ymd <= en7).map((p) => p.ymd));
    const programadas = mias.filter((p) => p.estado === "programada" && p.ymd >= hoyYmd);
    return {
      cliente,
      canales: canales.filter((c) => c.cliente === cliente).length,
      hoy: mias.filter((p) => p.ymd === hoyYmd && p.estado !== "fallida").length,
      prox7: futuras.filter((p) => p.ymd <= en7).length,
      diasSinContenido7: dias7.filter((d) => !diasCon.has(d)).length,
      publicadasMes: mias.filter((p) => p.estado === "publicada" && p.ymd >= inicioMes).length,
      fallidas7: mias.filter((p) => p.estado === "fallida" && p.ymd >= hace7 && p.ymd <= hoyYmd).length,
      ultimaProgramada: programadas.length ? programadas[programadas.length - 1].ymd : null,
    };
  });
  clientes.sort((a, b) => (a.cliente === SIN_CLIENTE ? 1 : b.cliente === SIN_CLIENTE ? -1 : a.cliente.localeCompare(b.cliente, "es")));

  // Alertas, de lo más urgente a lo menos.
  const alertas: string[] = [];
  for (const c of canales) {
    if (c.estado === "desconectado") alertas.push(`${c.red} de ${c.cliente} (${c.nombre}) está desconectado: sus publicaciones no saldrán.`);
    else if (c.estado === "reconectar") alertas.push(`${c.red} de ${c.cliente} (${c.nombre}) pide volver a conectarse en Postiz.`);
  }
  if (fallidasRecientes.length) {
    alertas.push(`${fallidasRecientes.length} ${fallidasRecientes.length === 1 ? "publicación falló" : "publicaciones fallaron"} en los últimos 7 días.`);
  }
  const limite = sumarDias(hoyYmd, DIAS_ALERTA_SIN_CONTENIDO - 1);
  for (const c of clientes) {
    if (c.cliente === SIN_CLIENTE || c.canales === 0) continue;
    const proximo = pubs.some((p) => p.cliente === c.cliente && p.ymd >= hoyYmd && p.ymd <= limite && p.estado !== "fallida");
    if (!proximo) alertas.push(`${c.cliente} no tiene nada programado en los próximos ${DIAS_ALERTA_SIN_CONTENIDO} días.`);
  }
  if (canales.some((c) => c.cliente === SIN_CLIENTE)) {
    alertas.push("Hay canales sin cliente asignado en Postiz: muévelos a su cliente para que el resumen salga ordenado.");
  }

  return {
    ok: true,
    actualizado: ahora.toISOString(),
    hoyYmd,
    canales,
    hoy: {
      programadas: hoyLista.filter((p) => p.estado === "programada").length,
      publicadas: hoyLista.filter((p) => p.estado === "publicada").length,
      fallidas: hoyLista.filter((p) => p.estado === "fallida").length,
    },
    prox7: pubs.filter((p) => p.ymd >= hoyYmd && p.ymd <= en7 && p.estado !== "fallida").length,
    mes: {
      publicadas: delMes.filter((p) => p.estado === "publicada").length,
      fallidas: delMes.filter((p) => p.estado === "fallida").length,
    },
    hoyLista,
    proximas,
    fallidasRecientes,
    clientes,
    alertas,
  };
}
