// Filtro de tiempo común a todo el portal: botones de rango y fechas "Desde" y "Hasta".
import { html } from "./grafico.js";
import { RANGOS, limites } from "./ventana.js";

export { RANGOS, extremos, limites, recortar } from "./ventana.js";

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** Mes y año en dos listas: el control de mes del navegador no existe en Safari ni en Firefox de escritorio. */
export function eligeMes(nombre, avisar) {
  const mes = html("select", { clase: "campo", "aria-label": `${nombre}, mes`, onchange: avisar }, ...MESES.map((m, i) => html("option", { value: String(i + 1).padStart(2, "0") }, m)));
  const anio = html("select", { clase: "campo", "aria-label": `${nombre}, año`, onchange: avisar });
  return { nodo: html("fieldset", {}, html("legend", {}, nombre), mes, anio), leer: () => `${anio.value}-${mes.value}`,
    poner: (t) => { const d = new Date(t); mes.value = String(d.getUTCMonth() + 1).padStart(2, "0"); anio.value = String(d.getUTCFullYear()); },
    limitar: (a, b) => { const x = new Date(a).getUTCFullYear(), y = new Date(b).getUTCFullYear(), v = anio.value; anio.replaceChildren(...Array.from({ length: y - x + 1 }, (_, i) => html("option", {}, String(y - i)))); if (v) anio.value = v; } };
}
function eligeDia(nombre, avisar) {
  const dia = html("input", { type: "date", clase: "campo", "aria-label": nombre, onchange: avisar });
  return { nodo: html("fieldset", {}, html("legend", {}, nombre), dia), leer: () => dia.value, poner: (t) => (dia.value = new Date(t).toISOString().slice(0, 10)),
    limitar: (a, b) => { [dia.min, dia.max] = [a, b].map((t) => new Date(t).toISOString().slice(0, 10)); } };
}

/**
 * op: { claves, inicial, alCambiar(rango), min, max (milisegundos), tipo: "mes" | "dia", fechas }
 * Las fechas muestran siempre la ventana vigente, también cuando se elige con los botones.
 */
export function control({ claves, inicial, alCambiar, min, max, fechas = true, tipo = "mes" }) {
  let rango = typeof inicial === "string" ? { clave: inicial } : inicial, lim = [min, max];
  const botones = claves.map((k) => html("button", { type: "button", value: k, "aria-label": RANGOS[k][0], onclick: () => poner({ clave: k }, true) }, html("span", { clase: "largo" }, RANGOS[k][0]), html("span", { clase: "corto" }, { EA: "Este año", TODO: "Todo" }[k] ?? k)));
  const manual = () => {
    const [a, b] = campos.map((c) => c.leer());
    if (a && b) poner(a <= b ? { desde: a, hasta: b } : { desde: b, hasta: a }, true); // fechas invertidas: se ordenan
  };
  const campos = fechas ? ["Desde", "Hasta"].map((n) => (tipo === "dia" ? eligeDia : eligeMes)(n, manual)) : [];
  const mostrar = (t0, t1) => campos.length && lim[0] !== undefined && (campos[0].poner(Math.max(lim[0], t0)), campos[1].poner(Math.min(lim[1], t1)));
  function poner(nuevo, avisar) {
    rango = nuevo;
    botones.forEach((b) => b.setAttribute("aria-pressed", String(b.value === rango.clave)));
    mostrar(...limites(rango, lim[1]));
    if (avisar) alCambiar(rango);
  }
  /** Cambia la cobertura disponible, por ejemplo al agregar una serie. */
  const cubrir = (a, b) => { lim = [a, b]; campos.forEach((c) => c.limitar(a, b)); poner(rango, false); };
  if (min !== undefined) cubrir(min, max); else poner(rango, false);
  return { nodo: html("div", { clase: "tiempo" }, html("div", { clase: "segmento", role: "group", "aria-label": "Periodo" }, ...botones), fechas ? html("div", { clase: "fechas" }, ...campos.map((c) => c.nodo)) : null), poner, cubrir,
    ventana: (t0, t1) => poner({ t0, t1 }, false) };
}
