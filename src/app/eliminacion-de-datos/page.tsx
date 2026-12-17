"use client";

// ── /eliminacion-de-datos — instrucciones que Meta pide para la app ─────────
// "Allitron Publisher" (URL de instrucciones de eliminación de datos).

import MinimalHeader from "@/components/layout/MinimalHeader";
import { WHATSAPP_DISPLAY, waLink } from "@/config/contact";

const LIGHT_VARS = {
  "--pv-bg": "#F8F9F8",
  "--pv-ink": "#101820",
  "--pv-muted": "#626D76",
  "--pv-accent": "#09AFF2",
} as const;

const BODY = "font-body text-[0.92rem] leading-[1.8] text-[var(--pv-muted)]";
const A = "text-[var(--pv-accent)] underline underline-offset-2";

export default function EliminacionDeDatosPage() {
  const contactLink = waLink(
    "PRIVACIDAD",
    "Hola, quiero que eliminen mis datos de Allitron Publisher. Página o cuenta: ",
    "eliminacion-de-datos"
  );

  return (
    <>
      <MinimalHeader />
      <main style={LIGHT_VARS as React.CSSProperties} className="bg-[var(--pv-bg)]">
        <div className="mx-auto max-w-[720px] px-8 pb-28 pt-36 lg:px-0">
          <span className="mb-4 block font-display text-[0.52rem] font-bold tracking-[0.44em] text-[var(--pv-muted)]">
            LEGAL · ALLITRON PUBLISHER
          </span>
          <h1 className="font-display font-black text-[2rem] leading-[1.05] tracking-tight text-[var(--pv-ink)] lg:text-[2.6rem]">
            Cómo eliminar tus datos
          </h1>
          <p className={`${BODY} mt-8`}>Si conectaste tu página de Facebook o cuenta de Instagram a Allitron Publisher:</p>
          <ol className="mt-6 flex list-decimal flex-col gap-4 pl-5">
            <li className={BODY}>
              Entra a Facebook → <b>Configuración y privacidad</b> → <b>Configuración</b> →{" "}
              <b>Integraciones comerciales</b>.
            </li>
            <li className={BODY}>
              Busca <b>Allitron Publisher</b> y selecciona <b>Eliminar</b>. Con eso el acceso de la
              app queda revocado de inmediato.
            </li>
            <li className={BODY}>
              Para que también borremos la información guardada en nuestro servidor, escríbenos por
              WhatsApp al{" "}
              <a href={contactLink} target="_blank" rel="noopener noreferrer" className={A}>{WHATSAPP_DISPLAY}</a>{" "}
              indicando el nombre de la página o cuenta.
            </li>
          </ol>
          <p className={`${BODY} mt-8`}>
            Atendemos la solicitud en un plazo máximo de 30 días y te confirmamos cuando quede hecha.
          </p>
          <p className={`${BODY} mt-4`}>
            Más detalle en la <a href="/privacidad-redes" className={A}>política de privacidad de la app</a>.
          </p>
        </div>
      </main>
    </>
  );
}
