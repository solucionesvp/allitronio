"use client";

// ── /privacidad-redes — política de la app de Meta "Allitron Publisher" ─────
// Meta exige una URL de política de privacidad para pasar la app a modo Live.
// La app es interna: el equipo de Allitron la usa (vía Postiz, en
// postiz.allitron.io) para programar publicaciones en las páginas de
// Facebook e Instagram que administra para sus clientes.
//
// Mismo responsable legal que /aviso-de-privacidad y los contratos. Si cambia
// allá, cambiar aquí también. Base operativa, no asesoría jurídica.

import MinimalHeader from "@/components/layout/MinimalHeader";
import { WHATSAPP_DISPLAY, waLink } from "@/config/contact";

const LAST_UPDATED = "15 de diciembre de 2026";

const LIGHT_VARS = {
  "--pv-bg": "#F8F9F8",
  "--pv-ink": "#101820",
  "--pv-muted": "#626D76",
  "--pv-line": "rgba(16,24,32,0.09)",
  "--pv-accent": "#09AFF2",
} as const;

const H2 = "font-display font-black text-[1.4rem] leading-[1.15] tracking-tight text-[var(--pv-ink)] mt-14 mb-4";
const BODY = "font-body text-[0.92rem] leading-[1.8] text-[var(--pv-muted)]";
const LI = "font-body text-[0.92rem] leading-[1.8] text-[var(--pv-muted)] pl-5 relative before:content-['—'] before:absolute before:left-0 before:text-[var(--pv-accent)]";
const A = "text-[var(--pv-accent)] underline underline-offset-2";

export default function PrivacidadRedesPage() {
  const contactLink = waLink(
    "PRIVACIDAD",
    "Hola, tengo una consulta sobre mis datos en Allitron Publisher.",
    "privacidad-redes"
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
            Política de privacidad de la app de redes sociales
          </h1>
          <p className={`${BODY} mt-4`}>Última actualización: {LAST_UPDATED}.</p>

          <p className={`${BODY} mt-10`}>
            Allitron Publisher es una herramienta interna que el equipo de Allitron usa para
            programar y publicar contenido en las páginas de Facebook y cuentas de Instagram que
            administra en nombre de sus clientes. No es una aplicación abierta al público. Esta
            política complementa nuestro{" "}
            <a href="/aviso-de-privacidad" className={A}>Aviso de Privacidad</a>.
          </p>

          <h2 className={H2}>1. Responsable</h2>
          <p className={BODY}>
            Distribuidor, Promotor y Asesor del Noroeste, S.A. de C.V., con domicilio en Calle
            Durango Sur número 12, interior 1, colonia Centro, código postal 63000, Tepic, Nayarit,
            operando bajo la marca comercial Allitron.
          </p>

          <h2 className={H2}>2. Qué información recibe la app</h2>
          <p className={BODY}>Cuando un administrador autorizado conecta una cuenta con el inicio de sesión de Meta, la app recibe solo lo necesario para funcionar:</p>
          <ul className="mt-4 flex flex-col gap-2">
            <li className={LI}>Identificador, nombre e imagen de perfil de quien autoriza la conexión</li>
            <li className={LI}>Lista de páginas de Facebook y cuentas de Instagram que esa persona administra, con sus identificadores y permisos de acceso</li>
            <li className={LI}>El contenido que el equipo programa: textos, imágenes, videos y fechas de publicación</li>
            <li className={LI}>Estadísticas agregadas de las publicaciones y de las páginas (alcance, interacciones)</li>
            <li className={LI}>Comentarios públicos en las publicaciones de las páginas administradas</li>
          </ul>

          <h2 className={H2}>3. Para qué la usamos</h2>
          <ul className="mt-4 flex flex-col gap-2">
            <li className={LI}>Publicar en la fecha y hora programadas el contenido que el equipo y el cliente aprueban</li>
            <li className={LI}>Mostrar al equipo el calendario de publicaciones y sus resultados</li>
            <li className={LI}>Responder y moderar comentarios en las publicaciones de las páginas administradas</li>
          </ul>
          <p className={`${BODY} mt-4`}>
            No vendemos ni compartimos esta información con terceros para fines publicitarios, ni la
            usamos para fines distintos a los aquí descritos.
          </p>

          <h2 className={H2}>4. Dónde se guarda</h2>
          <p className={BODY}>
            En un servidor privado administrado por Allitron, con acceso restringido al equipo
            autorizado y conexiones cifradas (HTTPS).
          </p>

          <h2 className={H2}>5. Conservación y eliminación</h2>
          <p className={BODY}>
            Conservamos la información mientras la página o cuenta siga conectada a la app. Puedes
            revocar el acceso en cualquier momento y pedirnos que borremos tus datos siguiendo las{" "}
            <a href="/eliminacion-de-datos" className={A}>instrucciones de eliminación de datos</a>.
          </p>

          <h2 className={H2}>6. Contacto</h2>
          <p className={BODY}>
            Para cualquier duda o para ejercer tus derechos ARCO, escríbenos por WhatsApp al{" "}
            <a href={contactLink} target="_blank" rel="noopener noreferrer" className={A}>{WHATSAPP_DISPLAY}</a>.
          </p>

          <h2 className={H2}>7. Cambios</h2>
          <p className={BODY}>
            Podemos actualizar esta política. La fecha al inicio de esta página indica la versión vigente.
          </p>
        </div>
      </main>
    </>
  );
}
