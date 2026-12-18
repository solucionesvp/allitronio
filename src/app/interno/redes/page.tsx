import type { Metadata } from "next";
import PanelRedes from "@/components/redes/PanelRedes";

export const metadata: Metadata = { title: "Redes · interno", robots: { index: false, follow: false, nocache: true } };

// Protegida en el middleware con la sesión del panel.
export default function InternoRedesPage() {
  return <PanelRedes />;
}
