// Piezas comunes a todas las páginas: datos, tema, avisos y figura con descargas.
import { comparacion, html, redibujar, temporal } from "./grafico.js";
import { FRECUENCIAS, decimales, fechaFin, nombrePeriodo, numero, ultimo } from "./series.js";

const memoria = new Map();
export function datos(ruta) {
  if (!memoria.has(ruta)) memoria.set(ruta, fetch(`datos/${ruta}`, { cache: "no-cache" }).then((r) => {
    if (!r.ok) throw new Error(`No se pudo leer ${ruta} (${r.status})`);
    return r.json();
  }));
  return memoria.get(ruta);
}
export const serie = async (id) => {
  const [s, c] = await Promise.all([datos(`series/${id}.json`), datos("catalogo.json")]);
  const ficha = c.series.find((x) => x.id === id);
  return { ...s, atraso: ficha?.atraso, consultado: ficha?.consultado };
};
export const $ = (q) => document.querySelector(q);
export const color = (sector) => `var(--${sector})`;
export const PALETA = [1, 2, 3, 4, 5].map((n) => `var(--serie-${n})`);
export const inicial = (t) => t.charAt(0).toUpperCase() + t.slice(1);
export const fecha = (iso) => nombrePeriodo(iso.slice(0, 10));

export function avisoAtraso(s) {
  if (!s.atraso) return null;
  const detalle = s.atraso.criterio === "calendario"
    ? `El calendario oficial preveía el dato de ${nombrePeriodo(s.atraso.periodo, true)} para el ${nombrePeriodo(s.atraso.fecha, true)}.`
    : `Con su ritmo habitual, el dato de ${nombrePeriodo(s.atraso.periodo, true)} se esperaba hasta el ${nombrePeriodo(s.atraso.fecha, true)}.`;
  return html("span", { clase: "atraso", title: detalle }, "Dato atrasado");
}

export function guardar(nombre, contenido, tipo) {
  const a = html("a", { href: URL.createObjectURL(new Blob([contenido], { type: tipo })), download: nombre });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export async function descargar(formato, series, nombre, op = {}) {
  const { csv, excel } = await import("./exportar.js");
  const hoy = new Date().toISOString().slice(0, 10);
  if (formato === "csv") guardar(`${nombre}.csv`, csv(op.transformadas ?? series.map((s) => ({ ...s, datosT: s.datos, unidadT: s.unidad }))), "text/csv;charset=utf-8");
  else guardar(`${nombre}.xlsx`, excel(series, { hoy, bases: op.bases ?? {} }), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}

/** Recorta desde un número de años antes del último dato (0 = todo). */
export function recortar(s, anios, desde) {
  const u = ultimo(s.datos);
  if (!u) return [];
  const corte = anios ? fechaFin(u.periodo) - anios * 365.25 * 864e5 : 0;
  return s.datos.filter(([p]) => fechaFin(p) > corte && (!desde || anios === 0 || p >= desde));
}

export function tabla(series, puntos) {
  const periodos = [...new Set(puntos.flatMap((x) => x.map((d) => d[0])))].sort((a, b) => fechaFin(b) - fechaFin(a)).slice(0, 400);
  const mapas = puntos.map((x) => new Map(x));
  return html("div", { clase: "tabla", tabindex: 0 }, html("table", {},
    html("thead", {}, html("tr", {}, html("th", { scope: "col" }, "Periodo"), ...series.map((s) => html("th", { scope: "col", clase: "num" }, series.length > 1 ? s.corto : s.unidadT ?? s.unidad)))),
    html("tbody", {}, ...periodos.map((p) => html("tr", {}, html("th", { scope: "row" }, nombrePeriodo(p)), ...mapas.map((m, i) => html("td", { clase: "num" }, m.has(p) ? numero(m.get(p), decimales(series[i])) : "")))))));
}

const notas = (series) => [...new Set(series.map((s) => s.nota).filter(Boolean))];
export function pieFuente(series) {
  const fuentes = [...new Set(series.map((s) => s.fuente))], u = series.map((s) => ultimo(s.datos ?? s.ultimos)).filter(Boolean);
  const reciente = u.sort((a, b) => fechaFin(b.periodo) - fechaFin(a.periodo))[0], act = series.map((s) => s.actualizado).sort().at(-1);
  const atrasada = series.find((s) => s.atraso);
  return html("p", { clase: "pie" }, "Fuente: ", fuentes.join("; "), ". Último dato: ", html("strong", {}, nombrePeriodo(reciente.periodo)), ". Actualizado: ", fecha(act), ". ", atrasada ? avisoAtraso(atrasada) : "", ...notas(series).map((n) => html("span", { clase: "nota" }, n)));
}

/** Figura completa de un panel de sector. Devuelve { nodo, periodo(anios) }. */
export async function figura(panel, sector) {
  const catalogo = (await datos("catalogo.json")).series, ids = panel.series.filter((id) => catalogo.some((s) => s.id === id));
  const fichas = ids.map((id) => catalogo.find((s) => s.id === id));
  const caja = html("div", { clase: "grafico" }), cuerpo = html("figure", { clase: "panel" }), lugarTabla = html("div");
  if (!fichas.length) { cuerpo.append(html("h3", {}, panel.titulo), html("p", { clase: "vacio" }, "La fuente no entregó este dato todavía.")); return { nodo: cuerpo, periodo() {} }; }
  const archivo = panel.titulo.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, " ").trim().replaceAll(" ", "-").slice(0, 60);
  const bajar = (f) => async (ev) => {
    const b = ev.currentTarget; b.disabled = true;
    try { await descargar(f, await Promise.all(ids.map(serie)), archivo); } finally { b.disabled = false; }
  };
  const sub = html("p", { clase: "unidad" }), botonTabla = html("button", { type: "button", "aria-expanded": "false" }, "Ver tabla");
  let actual;
  botonTabla.addEventListener("click", () => {
    const abrir = botonTabla.getAttribute("aria-expanded") === "false";
    botonTabla.setAttribute("aria-expanded", String(abrir)); botonTabla.textContent = abrir ? "Ocultar tabla" : "Ver tabla";
    lugarTabla.replaceChildren(...(abrir ? [actual()] : []));
  });
  const acciones = html("div", { clase: "acciones" }, botonTabla, html("button", { type: "button", onclick: bajar("csv") }, "CSV"), html("button", { type: "button", onclick: bajar("xlsx") }, "Excel con fórmulas"),
    html("a", { href: `explorador.html?s=${ids.slice(0, 5).join(",")}` }, "Abrir en el explorador"));
  let periodo;

  if (panel.forma === "comparacion") {
    const cuenta = {};
    fichas.forEach((f) => { const u = ultimo(f.ultimos); if (u) cuenta[u.periodo] = (cuenta[u.periodo] ?? 0) + 1; });
    const p = Object.keys(cuenta).sort((a, b) => cuenta[b] - cuenta[a] || (a < b ? 1 : -1))[0];
    const filas = fichas.map((f) => ({ nombre: f.corto, serie: f, valor: f.ultimos.find((d) => d[0] === p)?.[1] ?? null })).filter((f) => f.valor !== null).sort((a, b) => b.valor - a.valor);
    const largo = nombrePeriodo(p, true);
    sub.textContent = `${inicial(fichas[0].unidad)}. ${inicial(largo)}`;
    actual = () => html("div", { clase: "tabla" }, html("table", {}, html("thead", {}, html("tr", {}, html("th", {}, "Serie"), html("th", { clase: "num" }, nombrePeriodo(p)))),
      html("tbody", {}, ...filas.map((f) => html("tr", {}, html("th", { scope: "row" }, f.serie.nombre), html("td", { clase: "num" }, numero(f.valor, decimales(f.serie))))))));
    cuerpo.append(html("h3", {}, panel.titulo), sub, caja, pieFuente(filas.map((f) => f.serie)), acciones, lugarTabla);
    queueMicrotask(() => comparacion(caja, filas, color(sector), { etiqueta: `${panel.titulo}, ${largo}` }));
    if (filas.length > 14) cuerpo.classList.add("alto");
    periodo = () => {};
  } else {
    const series = await Promise.all(ids.map(serie)), colores = series.length > 1 ? PALETA : [color(sector)];
    const leyenda = series.length > 1 ? html("ul", { clase: "leyenda breve" }, ...series.map((s, i) => html("li", {}, html("i", { style: `background:${colores[i]}` }), s.corto, " ", html("strong", {}, numero(ultimo(s.datos).valor, decimales(s)))))) : null;
    cuerpo.append(html("h3", {}, panel.titulo), sub, ...(leyenda ? [leyenda] : []), caja, pieFuente(series), acciones, lugarTabla);
    periodo = (anios) => {
      const puntos = series.map((s) => recortar(s, anios, panel.desde)), todos = puntos.flat().filter((d) => d[1] !== null).map((d) => d[0]).sort((a, b) => fechaFin(a) - fechaFin(b));
      sub.textContent = `${inicial(series[0].unidad)}. Frecuencia ${FRECUENCIAS[series[0].frecuencia]}, ${nombrePeriodo(todos[0])} a ${nombrePeriodo(todos.at(-1))}`;
      temporal(caja, series.map((s, i) => ({ ...s, puntos: puntos[i], color: colores[i] })), { forma: panel.forma, etiqueta: `${panel.titulo}. ${sub.textContent}` });
      actual = () => tabla(series, puntos);
      if (botonTabla.getAttribute("aria-expanded") === "true") lugarTabla.replaceChildren(actual());
    };
  }
  return { nodo: cuerpo, periodo };
}

export function fallo(donde, e) {
  console.error(e);
  donde.replaceChildren(html("p", { clase: "mensaje" }, "No se pudieron cargar los datos. Revise su conexión y vuelva a abrir la página."));
}

const boton = $(".tema"), raiz = document.documentElement;
const pintar = () => { boton.textContent = raiz.dataset.tema === "oscuro" ? "Modo claro" : "Modo oscuro"; };
boton.addEventListener("click", () => {
  raiz.dataset.tema = raiz.dataset.tema === "oscuro" ? "claro" : "oscuro";
  try { localStorage.setItem("tema", raiz.dataset.tema); } catch { /* sin almacenamiento */ }
  pintar();
});
pintar();
document.fonts?.ready.then(redibujar);
