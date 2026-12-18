"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2, LockKeyhole, ShieldCheck, Smartphone } from "lucide-react";

type Paso = "password" | "enrolar" | "codigo";
type Aviso = null | "credenciales" | "codigo" | "bloqueado" | "expirado" | "sin_config" | "error";

const AVISOS: Record<Exclude<Aviso, null>, string> = {
  credenciales: "Correo o contraseña incorrectos.",
  codigo: "Código incorrecto. Revisa que sea el que aparece ahora en tu app.",
  bloqueado: "Demasiados intentos. Espera 15 minutos.",
  expirado: "Pasó demasiado tiempo. Vuelve a escribir tu contraseña.",
  sin_config: "El acceso aún no está configurado en este entorno.",
  error: "No pudimos conectar. Intenta de nuevo.",
};

const INPUT =
  "min-h-[56px] w-full rounded-[16px] border-2 border-[#101820]/10 bg-white px-4 font-body text-[1.05rem] text-[#101820] outline-none focus:border-allitron-blue focus-visible:ring-4 focus-visible:ring-allitron-blue/20";
const BOTON =
  "mt-5 inline-flex min-h-[58px] w-full items-center justify-center gap-2 rounded-[18px] bg-allitron-blue px-4 font-display text-[1.05rem] font-bold text-white shadow-[0_12px_28px_rgba(9,175,242,0.32)] disabled:opacity-40 disabled:shadow-none";

export default function LoginForm() {
  const params = useSearchParams();
  const destino = params.get("next") ?? "";
  // Solo destinos internos: evita que un enlace manipulado mande a otro sitio.
  const next = destino.startsWith("/interno") && !destino.startsWith("//") && !destino.startsWith("/interno/login") ? destino : "/interno";

  const [paso, setPaso] = useState<Paso>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [alta, setAlta] = useState<{ factorId: string; qr: string; secreto: string } | null>(null);
  const [cargando, setCargando] = useState(false);
  const [aviso, setAviso] = useState<Aviso>(null);

  async function llamar(body: Record<string, string>) {
    const res = await fetch("/api/panel/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const j = await res.json().catch(() => ({}));
    return { res, j };
  }

  function manejarError(status: number, error?: string) {
    if (status === 429) return setAviso("bloqueado");
    if (status === 503) return setAviso("sin_config");
    if (error === "expirado") {
      setPaso("password");
      setCode("");
      setAlta(null);
      return setAviso("expirado");
    }
    if (error === "credenciales") return setAviso("credenciales");
    if (error === "codigo") return setAviso("codigo");
    setAviso("error");
  }

  async function enviarPassword(e: React.FormEvent) {
    e.preventDefault();
    setCargando(true);
    setAviso(null);
    try {
      const { res, j } = await llamar({ paso: "password", email, password });
      if (!res.ok) return manejarError(res.status, j.error);
      setPassword("");
      if (j.siguiente === "enrolar") {
        const r2 = await llamar({ paso: "enrolar" });
        if (!r2.res.ok) return manejarError(r2.res.status, r2.j.error);
        setAlta({ factorId: r2.j.factorId, qr: r2.j.qr, secreto: r2.j.secreto });
        setPaso("enrolar");
      } else {
        setPaso("codigo");
      }
    } catch {
      setAviso("error");
    } finally {
      setCargando(false);
    }
  }

  async function enviarCodigo(e: React.FormEvent) {
    e.preventDefault();
    setCargando(true);
    setAviso(null);
    try {
      const { res, j } = await llamar({ paso: "codigo", code, factorId: alta?.factorId ?? "" });
      if (!res.ok) {
        setCode("");
        return manejarError(res.status, j.error);
      }
      window.location.assign(next);
    } catch {
      setAviso("error");
    } finally {
      setCargando(false);
    }
  }

  const icono = paso === "password" ? <LockKeyhole size={26} /> : paso === "enrolar" ? <Smartphone size={26} /> : <ShieldCheck size={26} />;

  return (
    <main className="flex min-h-svh items-center justify-center bg-[var(--color-light)] px-5 py-10">
      <div className="neu w-full max-w-[440px] rounded-[28px] px-8 py-10">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-[18px] bg-allitron-blue/10 text-allitron-blue">{icono}</div>
        <p className="text-center font-display text-[0.75rem] font-bold uppercase tracking-[0.3em] text-allitron-navy">Allitron · Panel</p>

        {paso === "password" && (
          <form onSubmit={enviarPassword} className="mt-3">
            <h1 className="text-center font-display text-[1.8rem] font-black leading-tight text-[#101820]">Entrar</h1>
            <label htmlFor="email" className="mt-7 block font-body text-[0.9rem] font-semibold text-[#101820]">Correo</label>
            <input id="email" type="email" autoComplete="username" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} className={`mt-1.5 ${INPUT}`} />
            <label htmlFor="password" className="mt-4 block font-body text-[0.9rem] font-semibold text-[#101820]">Contraseña</label>
            <input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={`mt-1.5 ${INPUT}`} />
            <button disabled={cargando || aviso === "bloqueado" || !email || password.length < 6} className={BOTON}>
              {cargando && <Loader2 className="h-5 w-5 animate-spin" />} Continuar
            </button>
          </form>
        )}

        {paso === "enrolar" && alta && (
          <form onSubmit={enviarCodigo} className="mt-3">
            <h1 className="text-center font-display text-[1.6rem] font-black leading-tight text-[#101820]">Protege tu cuenta</h1>
            <p className="mt-2 text-center font-body text-[0.98rem] leading-[1.6] text-secondary">
              Solo la primera vez. Abre Google Authenticator (o la app autenticadora que uses), toca <b>+</b> y escanea este código.
            </p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={alta.qr} alt="Código QR para la app autenticadora" className="mx-auto mt-5 h-48 w-48 rounded-[16px] bg-white p-2" />
            <details className="mt-3 text-center font-body text-[0.85rem] text-secondary">
              <summary className="cursor-pointer">¿No puedes escanear? Escribe la clave a mano</summary>
              <code className="mt-2 block break-all rounded-[10px] bg-white px-3 py-2 font-mono text-[0.85rem] text-[#101820]">{alta.secreto}</code>
            </details>
            <label htmlFor="code" className="mt-5 block font-body text-[0.9rem] font-semibold text-[#101820]">Código de 6 dígitos que muestra la app</label>
            <input id="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className={`mt-1.5 text-center tracking-[0.4em] ${INPUT}`} />
            <button disabled={cargando || code.length !== 6} className={BOTON}>
              {cargando && <Loader2 className="h-5 w-5 animate-spin" />} Activar y entrar
            </button>
          </form>
        )}

        {paso === "codigo" && (
          <form onSubmit={enviarCodigo} className="mt-3">
            <h1 className="text-center font-display text-[1.6rem] font-black leading-tight text-[#101820]">Código de verificación</h1>
            <p className="mt-2 text-center font-body text-[0.98rem] leading-[1.6] text-secondary">Escribe el código de 6 dígitos de tu app autenticadora.</p>
            <input id="code" aria-label="Código de 6 dígitos" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className={`mt-6 text-center tracking-[0.4em] ${INPUT}`} />
            <button disabled={cargando || aviso === "bloqueado" || code.length !== 6} className={BOTON}>
              {cargando && <Loader2 className="h-5 w-5 animate-spin" />} Entrar
            </button>
          </form>
        )}

        <p role="alert" className="mt-4 min-h-6 text-center font-body text-[0.95rem] font-semibold text-[#B4541B]">
          {aviso && AVISOS[aviso]}
        </p>
      </div>
    </main>
  );
}
