// Piezas comunes a todas las páginas: datos, tema, avisos y figura con descargas.
import { comparacion, html, redibujar, temporal } from "./grafico.js";
import { FRECUENCIAS, conSigno, decimales, fechaFin, nombrePeriodo, numero, ultimo } from "./series.js";
import { recortar } from "./tiempo.js";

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
  return { ...s, atraso: ficha?.atraso, consultado: ficha?.consultado, flujo: ficha?.flujo, proximo: ficha?.proximo };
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

/** Lista personal del visitante: vive solo en su navegador. */
export const lista = {
  leer() { try { const x = JSON.parse(localStorage.getItem("lista") ?? "[]"); return Array.isArray(x) ? x.filter((i) => typeof i === "string") : []; } catch { return []; } },
  alternar(id) {
    const x = this.leer(), n = x.includes(id) ? x.filter((i) => i !== id) : [...x, id];
    try { localStorage.setItem("lista", JSON.stringify(n)); } catch { /* sin almacenamiento */ }
    return n.includes(id);
  },
};
export const fichaUrl = (id) => `serie.html?id=${id}`;
/** Valor con su símbolo: 2,0 % o 11.603. */
export const valorTexto = (s, v) => numero(v, decimales(s)) + (s.unidad.startsWith("%") ? " %" : "");
export function lineaCambio(s, c, breve = false) {
  const d = c.unidad === "%" || c.unidad !== s.unidad ? (c.unidad === "%" || decimales(s) !== 2 ? 1 : 2) : decimales(s);
  return html("li", {}, html("i", { "aria-hidden": "true" }, Math.abs(c.valor) < 0.5 * 10 ** -d ? "=" : c.valor > 0 ? "▲" : "▼"),
    html("div", {}, html("strong", {}, `${conSigno(c.valor, d)} ${breve ? c.unidad.replace(/ (porcentuales|básicos)$/, "") : c.unidad}`), breve ? "" : html("span", {}, ` frente a ${nombrePeriodo(c.periodo)}`)));
}

export function tabla(series, puntos) {
  const periodos = [...new Set(puntos.flatMap((x) => x.map((d) => d[0])))].sort((a, b) => fechaFin(b) - fechaFin(a)).slice(0, 400);
  const mapas = puntos.map((x) => new Map(x));
  return html("div", { clase: "tabla", tabindex: 0 }, html("table", {},
    html("thead", {}, html("tr", {}, html("th", { scope: "col" }, "Periodo"), ...series.map((s) => html("th", { scope: "col", clase: "num" }, series.length > 1 ? s.corto : s.unidadT ?? s.unidad)))),
    html("tbody", {}, ...periodos.map((p) => html("tr", {}, html("th", { scope: "row" }, nombrePeriodo(p)), ...mapas.map((m, i) => html("td", { clase: "num" }, m.has(p) ? numero(m.get(p), decimales(series[i])) : "")))))));
}

// Si una nota solo amplía a otra, se muestra la más completa.
const notas = (series) => [...new Set(series.map((s) => s.nota).filter(Boolean))].filter((n, _, t) => !t.some((o) => o !== n && o.startsWith(n)));
export function pieFuente(series) {
  const fuentes = [...new Set(series.map((s) => s.fuente))], u = series.map((s) => ultimo(s.datos ?? s.ultimos)).filter(Boolean);
  const reciente = u.sort((a, b) => fechaFin(b.periodo) - fechaFin(a.periodo))[0], act = series.map((s) => s.actualizado).sort().at(-1);
  const atrasada = series.find((s) => s.atraso);
  return html("p", { clase: "pie" }, "Fuente: ", fuentes.join("; "), ". Último dato: ", html("strong", {}, nombrePeriodo(reciente.periodo)), ". Actualizado: ", fecha(act), ". ", atrasada ? avisoAtraso(atrasada) : "", ...notas(series).map((n) => html("span", { clase: "nota" }, n)));
}

/** Tabla de los últimos ocho periodos, con la jerarquía del cuadro oficial. */
function cuadro(series, niveles) {
  const periodos = [...new Set(series.flatMap((s) => s.datos.slice(-8).map((d) => d[0])))].sort().slice(-8), mapas = series.map((s) => new Map(s.datos));
  return html("div", { clase: "tabla libre", tabindex: 0 }, html("table", { clase: "cuadro" }, html("thead", {}, html("tr", {}, html("th", { scope: "col" }, series[0].unidad.replace(/^./, (x) => x.toUpperCase())), ...periodos.map((p) => html("th", { scope: "col", clase: "num" }, nombrePeriodo(p))))),
    html("tbody", {}, ...series.map((s, i) => html("tr", { clase: `nivel-${niveles?.[i] ?? 0}` }, html("th", { scope: "row" }, html("a", { href: fichaUrl(s.id) }, s.corto)), ...periodos.map((p) => html("td", { clase: "num" }, mapas[i].get(p) == null ? "" : numero(mapas[i].get(p), 0))))))));
}

/** Figura completa de un panel de sector. Devuelve { nodo, periodo(rango) }. */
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

  const titulo = html("h3", {}, ids.length === 1 ? html("a", { href: fichaUrl(ids[0]) }, panel.titulo) : panel.titulo);
  if (panel.forma === "tabla") {
    const series = await Promise.all(ids.map(serie));
    botonTabla.remove(); cuerpo.classList.add("ancha");
    acciones.lastChild.remove();
    cuerpo.append(titulo, cuadro(series, panel.niveles), pieFuente(series), acciones);
    return { nodo: cuerpo, periodo() {} };
  }
  if (panel.forma === "comparacion") {
    const cuenta = {};
    fichas.forEach((f) => { const u = ultimo(f.ultimos); if (u) cuenta[u.periodo] = (cuenta[u.periodo] ?? 0) + 1; });
    const p = Object.keys(cuenta).sort((a, b) => cuenta[b] - cuenta[a] || (a < b ? 1 : -1))[0];
    const filas = fichas.map((f) => ({ nombre: f.corto, serie: f, valor: f.ultimos.find((d) => d[0] === p)?.[1] ?? null })).filter((f) => f.valor !== null).sort((a, b) => b.valor - a.valor);
    const largo = nombrePeriodo(p, true);
    sub.textContent = `${inicial(fichas[0].unidad)}. ${inicial(largo)}`;
    actual = () => html("div", { clase: "tabla" }, html("table", {}, html("thead", {}, html("tr", {}, html("th", {}, "Serie"), html("th", { clase: "num" }, nombrePeriodo(p)))),
      html("tbody", {}, ...filas.map((f) => html("tr", {}, html("th", { scope: "row" }, f.serie.nombre), html("td", { clase: "num" }, numero(f.valor, decimales(f.serie))))))));
    cuerpo.append(titulo, sub, caja, pieFuente(filas.map((f) => f.serie)), acciones, lugarTabla);
    queueMicrotask(() => comparacion(caja, filas, color(sector), { etiqueta: `${panel.titulo}, ${largo}` }));
    if (filas.length > 14) cuerpo.classList.add("alto");
    periodo = () => {};
  } else {
    const series = await Promise.all(ids.map(serie)), colores = series.length > 1 ? PALETA : [color(sector)];
    const leyenda = series.length > 1 ? html("ul", { clase: "leyenda breve" }, ...series.map((s, i) => html("li", {}, html("i", { style: `background:${colores[i]}` }), s.corto, " ", html("strong", {}, numero(ultimo(s.datos).valor, decimales(s)))))) : null;
    cuerpo.append(titulo, sub, ...(leyenda ? [leyenda] : []), caja, pieFuente(series), acciones, lugarTabla);
    periodo = (rango) => {
      const t = Math.max(...series.map((s) => fechaFin(ultimo(s.datos).periodo)));
      const puntos = series.map((s) => recortar(s, rango, { t, datos: panel.desde && rango.clave !== "TODO" ? s.datos.filter((d) => d[0] >= panel.desde) : s.datos })), todos = puntos.flat().filter((d) => d[1] !== null).map((d) => d[0]).sort((a, b) => fechaFin(a) - fechaFin(b));
      if (!todos.length) { sub.textContent = inicial(series[0].unidad); caja.replaceChildren(html("p", { clase: "vacio" }, "Sin datos en el periodo elegido.")); actual = () => tabla(series, puntos); return; }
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

/** Buscador del encabezado: lleva a la ficha de cualquier serie. */
const limpio = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function buscar(series, texto, nombres = {}) {
  const palabras = limpio(texto).split(/\s+/).filter(Boolean);
  return series.map((s) => {
    const nombre = limpio(`${s.nombre} ${s.corto}`), resto = limpio(`${nombres[s.sector] ?? ""} ${s.unidad} ${s.fuente}`);
    if (!palabras.every((p) => nombre.includes(p) || resto.includes(p))) return null;
    return [s, palabras.reduce((a, p) => a + (nombre.startsWith(p) ? 4 : nombre.includes(` ${p}`) ? 3 : nombre.includes(p) ? 1 : 0), 0) + ({ D: 0.6, S: 0.4, M: 0.3, T: 0.2, A: 0 })[s.frecuencia]];
  }).filter(Boolean).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
}
const entrada = $("#buscar"), sugerencias = $("#sugerencias");
let activa = -1;
async function sugerir() {
  const texto = entrada.value.trim(); activa = -1;
  if (!texto) return cerrar();
  const [{ series }, { sectores }] = await Promise.all([datos("catalogo.json"), datos("sectores.json")]);
  if (entrada.value.trim() !== texto) return;
  const r = buscar(series, texto, Object.fromEntries(sectores.map((s) => [s.id, s.nombre]))).slice(0, 8);
  sugerencias.replaceChildren(...(r.length ? r.map((s, i) => {
    const u = ultimo(s.ultimos);
    return html("li", { role: "option", id: `op-${i}`, "aria-selected": "false" }, html("a", { href: fichaUrl(s.id), tabindex: -1, style: `--color:${color(s.sector)}` }, html("span", {}, s.nombre), html("small", {}, `${nombrePeriodo(u.periodo)}: ${valorTexto(s, u.valor)}`)));
  }) : [html("li", { clase: "nada" }, "Ninguna serie coincide. Pruebe con otra palabra.")]));
  sugerencias.hidden = false; entrada.setAttribute("aria-expanded", "true");
}
const cerrar = () => { sugerencias.hidden = true; entrada.setAttribute("aria-expanded", "false"); entrada.removeAttribute("aria-activedescendant"); };
entrada.addEventListener("input", () => sugerir().catch(console.error));
entrada.addEventListener("focus", () => entrada.value && sugerir().catch(console.error));
entrada.addEventListener("keydown", (ev) => {
  const ops = [...sugerencias.querySelectorAll("[role=option]")];
  if (ev.key === "Escape") cerrar();
  else if (["ArrowDown", "ArrowUp"].includes(ev.key) && ops.length) {
    ev.preventDefault(); activa = (activa + (ev.key === "ArrowDown" ? 1 : -1) + ops.length) % ops.length;
    ops.forEach((o, i) => o.setAttribute("aria-selected", String(i === activa))); entrada.setAttribute("aria-activedescendant", `op-${activa}`);
  } else if (ev.key === "Enter" && ops.length && !sugerencias.hidden) { ev.preventDefault(); ops[Math.max(0, activa)].querySelector("a").click(); }
});
document.addEventListener("click", (ev) => { if (!ev.target.closest(".busqueda")) cerrar(); });
document.addEventListener("keydown", (ev) => { if (ev.key === "/" && !/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)) { ev.preventDefault(); entrada.focus(); } });

const actualMenu = $(".menu [aria-current]");
if (actualMenu) actualMenu.parentElement.scrollLeft = actualMenu.offsetLeft - 90;

const boton = $(".tema"), raiz = document.documentElement;
const pintar = () => { boton.textContent = raiz.dataset.tema === "oscuro" ? "Modo claro" : "Modo oscuro"; };
boton.addEventListener("click", () => {
  raiz.dataset.tema = raiz.dataset.tema === "oscuro" ? "claro" : "oscuro";
  try { localStorage.setItem("tema", raiz.dataset.tema); } catch { /* sin almacenamiento */ }
  pintar();
});
pintar();
document.fonts?.ready.then(redibujar);
