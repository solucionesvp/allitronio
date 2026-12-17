// Pruebas de src/lib/cookieFirmada.ts — correr con: node scripts/test-cookie-firmada.mjs
// Comprueba que una cookie escrita a mano o alterada NO pasa y una legítima sí.
import { readFileSync } from "node:fs";
import ts from "typescript";

process.env.REUNIONES_SESSION_SECRET = "prueba-local-0123456789abcdef0123456789abcdef";
const src = readFileSync(new URL("../src/lib/cookieFirmada.ts", import.meta.url), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { firmarValor, verificarValor } = await import("data:text/javascript," + encodeURIComponent(js));

let fallas = 0;
const prueba = (nombre, ok) => { console.log(`${ok ? "✓" : "✗"} ${nombre}`); if (!ok) fallas++; };

const fin = await firmarValor("finanzas", "admin:Lups", 30);
prueba("cookie legítima de Finanzas se acepta", (await verificarValor("finanzas", fin)) === "admin:Lups");
prueba("'admin' escrito a mano se rechaza", (await verificarValor("finanzas", "admin")) === null);
prueba("'viewer' escrito a mano se rechaza", (await verificarValor("finanzas", "viewer")) === null);
const [v, exp, firma] = fin.split(".");
prueba("cambiar el rol dentro de la cookie se rechaza", (await verificarValor("finanzas", `admin:Miki.${exp}.${firma}`)) === null);
prueba("extender el vencimiento se rechaza", (await verificarValor("finanzas", `${v}.${Number(exp) + 1}.${firma}`)) === null);
prueba("cookie de Finanzas no sirve como Entregas", (await verificarValor("entregas:entregas_isuzu", fin)) === null);
const ent = await firmarValor("entregas:entregas_isuzu", "ok", 30);
prueba("cookie legítima de Entregas se acepta", (await verificarValor("entregas:entregas_isuzu", ent)) === "ok");
prueba("'ok' escrito a mano se rechaza", (await verificarValor("entregas:entregas_isuzu", "ok")) === null);
prueba("cookie de Isuzu no abre la entrega de IBS", (await verificarValor("entregas:entregas_ibs", ent)) === null);
const vencida = await firmarValor("finanzas", "admin:Lups", -1);
prueba("cookie vencida se rechaza", (await verificarValor("finanzas", vencida)) === null);
delete process.env.REUNIONES_SESSION_SECRET;
prueba("sin secreto configurado nadie entra", (await verificarValor("finanzas", fin)) === null && (await firmarValor("finanzas", "admin:Lups", 1)) === null);

console.log(fallas ? `\n${fallas} prueba(s) fallaron` : "\nTodas las pruebas pasaron");
process.exit(fallas ? 1 : 0);
