// ── Cliente de la API pública de Postiz (solo servidor) ─────────────────────
// Postiz corre en el servidor propio (postiz.allitron.io). La llave
// POSTIZ_API_KEY también permite publicar y borrar, así que NUNCA llega al
// navegador: el panel solo LEE canales, publicaciones y estadísticas.
// Caché corta en memoria para no consultar Postiz (ni a Meta) en cada visita.

export interface CanalPostiz {
  id: string;
  name: string;
  identifier: string;
  picture?: string | null;
  disabled?: boolean;
  reconnectSuggested?: boolean;
  customer?: { id: string; name: string } | null;
}

export interface PostPostiz {
  id: string;
  content?: string | null;
  publishDate: string;
  releaseURL?: string | null;
  state: "QUEUE" | "PUBLISHED" | "ERROR" | "DRAFT";
  error?: string | null;
  integration?: { id: string; providerIdentifier?: string; name?: string; picture?: string | null } | null;
}

export interface MetricaPostiz {
  label: string;
  data?: { total: string; date: string }[];
  percentageChange?: number;
  total?: string;
  average?: boolean;
  ratio?: boolean;
}

export class PostizError extends Error {
  constructor(public motivo: "sin_config" | "sin_conexion" | "llave" | "respuesta") {
    super(motivo);
  }
}

function config(): { base: string; key: string } | null {
  const url = process.env.POSTIZ_URL;
  const key = process.env.POSTIZ_API_KEY;
  return url && key ? { base: `${url.replace(/\/$/, "")}/api/public/v1`, key } : null;
}

export function postizConfigurado(): boolean {
  return config() !== null;
}

const cache = new Map<string, { vence: number; valor: unknown }>();

async function pedir<T>(ruta: string, ttlSeg: number): Promise<T> {
  const c = config();
  if (!c) throw new PostizError("sin_config");
  const guardado = cache.get(ruta);
  if (guardado && guardado.vence > Date.now()) return guardado.valor as T;

  let res: Response;
  try {
    res = await fetch(`${c.base}${ruta}`, {
      headers: { Authorization: c.key, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new PostizError("sin_conexion");
  }
  if (res.status === 401 || res.status === 403) throw new PostizError("llave");
  if (!res.ok) throw new PostizError("respuesta");
  const valor = (await res.json().catch(() => null)) as T | null;
  if (valor === null) throw new PostizError("respuesta");
  cache.set(ruta, { vence: Date.now() + ttlSeg * 1000, valor });
  return valor;
}

export async function canales(): Promise<CanalPostiz[]> {
  const r = await pedir<CanalPostiz[]>("/integrations", 300);
  return Array.isArray(r) ? r : [];
}

export async function publicaciones(desde: Date, hasta: Date): Promise<PostPostiz[]> {
  // Fechas redondeadas a 5 minutos para que la caché sirva entre visitas seguidas.
  const r5 = (d: Date) => new Date(Math.floor(d.getTime() / 300_000) * 300_000).toISOString();
  const q = new URLSearchParams({ startDate: r5(desde), endDate: r5(hasta) });
  const r = await pedir<{ posts?: PostPostiz[] }>(`/posts?${q}`, 300);
  return Array.isArray(r?.posts) ? r.posts : [];
}

/** Estadísticas de un canal (Postiz las pide a Meta). Caché de 1 hora. */
export async function estadisticasCanal(canalId: string, dias: number): Promise<MetricaPostiz[]> {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(canalId)) throw new PostizError("respuesta");
  const r = await pedir<MetricaPostiz[]>(`/analytics/${canalId}?date=${dias}`, 3600);
  return Array.isArray(r) ? r : [];
}
