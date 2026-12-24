// Filtro de tiempo común a todo el portal: botones de rango y fechas "Desde" y "Hasta".
import { html } from "./grafico.js";
import { fechaFin, fechaInicio, ultimo } from "./series.js";

export const RANGOS = { "1M": ["1 mes", 1], "3M": ["3 meses", 3], "6M": ["6 meses", 6], EA: ["Este año", 0], "1A": ["1 año", 12], "2A": ["2 años", 24], "3A": ["3 años", 36], "5A": ["5 años", 60], "10A": ["10 años", 120], TODO: ["Todo", 0] };
const MINIMO = { A: 5, T: 4, M: 3, S: 4, D: 5 }; // observaciones que se muestran aunque el rango sea más corto

/** Límites [t0, t1] en milisegundos de un rango, contados hacia atrás desde t (el último dato). */
export function limites(rango, t) {
  if (rango.t0 !== undefined) return [rango.t0, rango.t1];
  if (!rango.clave) return [rango.desde ? fechaInicio(rango.desde) : -Infinity, rango.hasta ? fechaFin(rango.hasta) : Infinity];
  if (rango.clave === "TODO") return [-Infinity, Infinity];
  const d = new Date(t);
  if (rango.clave === "EA") return [Date.UTC(d.getUTCFullYear(), 0, 1), Infinity];
  return [Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - RANGOS[rango.clave][1], d.getUTCDate()) + 1, Infinity];
}
/** Datos dentro del rango. t: último dato de referencia (el de la serie si no se indica). */
export function recortar(s, rango, { t, datos = s.datos } = {}) {
  const u = ultimo(datos);
  if (!u) return [];
  const [t0, t1] = limites(rango, t ?? fechaFin(u.periodo));
  const dentro = datos.filter(([p]) => fechaFin(p) >= t0 && fechaInicio(p) <= t1);
  const n = MINIMO[s.frecuencia];
  return rango.clave && dentro.filter((d) => d[1] !== null).length < n ? datos.slice(Math.max(0, u.i - n + 1), u.i + 1) : dentro;
}

/** op: { claves, inicial, alCambiar(rango), fechas: true | false, tipo: "month" | "date" } */
export function control({ claves, inicial, alCambiar, fechas = true, tipo = "month" }) {
  const botones = claves.map((k) => html("button", { type: "button", value: k, "aria-label": RANGOS[k][0], onclick: () => poner({ clave: k }, true) }, html("span", { clase: "largo" }, RANGOS[k][0]), html("span", { clase: "corto" }, { EA: "Este año", TODO: "Todo" }[k] ?? k)));
  const campos = ["Desde", "Hasta"].map((n) => html("label", {}, html("span", {}, n), html("input", { type: tipo, clase: "campo", onchange: () => {
    const [desde, hasta] = campos.map((c) => c.querySelector("input").value);
    if (desde && hasta && desde > hasta) { campos[1].querySelector("input").setCustomValidity("La fecha final debe ser posterior a la inicial."); campos[1].querySelector("input").reportValidity(); return; }
    campos[1].querySelector("input").setCustomValidity("");
    poner(desde || hasta ? { desde, hasta } : { clave: claves.at(-1) }, true, false);
  } })));
  const nodo = html("div", { clase: "tiempo" }, html("div", { clase: "segmento", role: "group", "aria-label": "Periodo" }, ...botones), fechas ? html("div", { clase: "fechas" }, ...campos) : null);
  function poner(rango, avisar, limpiar = true) {
    botones.forEach((b) => b.setAttribute("aria-pressed", String(b.value === rango.clave)));
    if (limpiar) campos.forEach((c) => (c.querySelector("input").value = ""));
    if (avisar) alCambiar(rango);
  }
  /** Refleja en los campos una ventana elegida con el navegador. */
  const mostrar = (t0, t1) => {
    botones.forEach((b) => b.setAttribute("aria-pressed", "false"));
    [t0, t1].forEach((t, i) => (campos[i].querySelector("input").value = new Date(t).toISOString().slice(0, tipo === "month" ? 7 : 10)));
  };
  poner(typeof inicial === "string" ? { clave: inicial } : inicial, false);
  if (inicial.desde || inicial.hasta) ["desde", "hasta"].forEach((k, i) => (campos[i].querySelector("input").value = inicial[k] ?? ""));
  return { nodo, poner, mostrar };
}
