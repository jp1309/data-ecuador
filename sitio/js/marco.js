// Piezas comunes a todas las páginas: datos, tema, avisos y figura con descargas.
import { ausente, consultar, limpio } from "./buscador.js";
import { altura, comparacion, conVacios, empalmeVisible, html, redibujar, temporal } from "./grafico.js";
import { conSigno, decimales, fechaFin, nombrePeriodo, numero, transformar, ultimo } from "./series.js";
import { extremos, recortar } from "./ventana.js";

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
/** Montos en dólares corrientes de fuentes internas: tiene sentido descontarles la inflación del país. */
const conInflacion = (s) => ["fiscal", "dinero", "empleo", "actividad"].includes(s.sector) && "MT".includes(s.frecuencia) && ["millones de USD", "USD por mes"].includes(s.unidad) && !/real/.test(s.nombre);
export async function conPrecios(series) {
  if (!series.some(conInflacion)) return series;
  const { datos: ipc } = await datos("series/ipc.json");
  return series.map((s) => (conInflacion(s) ? { ...s, ipc } : s));
}
export const NOTA_REAL = "Valores reales: se descuenta la inflación con el índice de precios al consumidor (IPC) general del INEC.";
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
  else guardar(`${nombre}.xlsx`, excel(await conPrecios(series), { hoy, bases: op.bases ?? {} }), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}

/** Botones de compartir, iguales en todos los gráficos. `op()` describe la imagen en el momento de pedirla. */
export const botonImagen = (op, clase) => html("button", { type: "button", clase, onclick: async (ev) => {
  const b = ev.currentTarget, antes = b.textContent; b.disabled = true;
  try { const { descargarImagen } = await import("./imagen.js"); await descargarImagen(op()); } catch (e) { console.error(e); b.textContent = "No se pudo crear"; setTimeout(() => (b.textContent = antes), 2500); } finally { b.disabled = false; }
} }, clase ? "Descargar imagen" : "Imagen");
export const botonEnlace = (direccion, clase) => html("button", { type: "button", clase, onclick: async (ev) => {
  const b = ev.currentTarget, antes = b.textContent, u = new URL(direccion(), location.href).href;
  try { await navigator.clipboard.writeText(u); b.textContent = "Enlace copiado"; setTimeout(() => (b.textContent = antes), 2000); } catch { prompt("Copie este enlace:", u); }
} }, "Copiar enlace");
export const ancla = (t) => limpio(t).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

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
/** Cada serie y sector tiene, en el sitio publicado, una página propia con su título y su último dato (descarga/paginas.py). */
const PUBLICO = "https://jp1309.github.io/data-ecuador/", publicado = location.href.startsWith(PUBLICO);
export const idDePagina = () => document.documentElement.dataset.id ?? new URLSearchParams(location.search).get("id");
export const consultaDe = (id, resto) => `?${new URLSearchParams({ ...(document.documentElement.dataset.id ? {} : { id }), ...resto })}`.replace(/^\?$/, "") || location.pathname;
export function direccionPropia(tipo, id, resto = {}) {
  const q = new URLSearchParams(publicado ? resto : { id, ...resto }).toString();
  return `${publicado ? `${PUBLICO}${tipo}-${id}` : tipo}.html${q ? `?${q}` : ""}`;
}
/** Indica a los buscadores cuál es la dirección principal de esta página. */
export function canonica(tipo, id) {
  const l = document.querySelector("link[rel=canonical]") ?? document.head.appendChild(html("link", { rel: "canonical" }));
  l.href = `${PUBLICO}${tipo}-${id}.html`;
}
/** Valor con su símbolo: 2,0 % o 11.603. */
export const valorTexto = (s, v) => numero(v, decimales(s)) + (s.unidad.startsWith("%") ? " %" : "");
export function lineaCambio(s, c, breve = false) {
  const d = c.unidad === "%" || c.unidad !== s.unidad ? (c.unidad === "%" ? 1 : Math.max(1, decimales(s))) : decimales(s);
  return html("li", {}, html("i", { "aria-hidden": "true" }, Math.abs(c.valor) < 0.5 * 10 ** -d ? "=" : c.valor > 0 ? "▲" : "▼"),
    html("div", {}, html("strong", {}, `${conSigno(c.valor, d)} ${breve ? c.unidad.replace(/ (porcentuales|básicos)$/, "") : c.unidad}`), breve ? "" : html("span", {}, ` frente a ${nombrePeriodo(c.periodo)}`)));
}

/** Aviso junto a la cifra cuando el cambio frente al mes anterior se presta a una mala lectura. */
const cautela = (s) => (s.origen === "inec" && s.tipo === "tasa" ? "Dato de una encuesta: un cambio entre dos periodos puede no ser significativo." : s.flujo && s.frecuencia === "M" && s.tipo !== "indice" ? "Sin ajuste estacional: es mejor comparar con el mismo mes del año anterior." : null);
/** Comparaciones de la cifra principal. Con cautela, la anual va primero y la del mes anterior pierde peso. */
export function cambios(s, comparaciones) {
  const aviso = cautela(s), orden = aviso && comparaciones.length > 1 ? [...comparaciones].sort((a, b) => b.anual - a.anual) : comparaciones;
  return html("ul", { clase: `cambios${aviso && orden.length > 1 ? " con-aviso" : ""}` }, ...orden.map((c) => lineaCambio(s, c)), aviso && orden.length > 1 ? html("li", { clase: "aviso-dato" }, aviso) : null);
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
  const act = series.map((s) => s.actualizado).sort().at(-1), atrasada = series.find((s) => s.atraso);
  return html("p", { clase: "pie" }, "Fuente: ", [...new Set(series.map((s) => s.fuente))].join("; "), ". Actualizado: ", fecha(act), ". ", atrasada ? avisoAtraso(atrasada) : "", ...notas(series).map((n) => html("span", { clase: "nota" }, n)));
}

const CADA = { D: "diario", S: "semanal", M: "mensual", B: "semestral", T: "trimestral", A: "anual" };
const hasta = (p) => (p.length === 7 && !p.includes("T") || p.length === 4 ? "hasta " : "hasta el ") + nombrePeriodo(p, true);
/** Subtítulo común de todo gráfico: "Dato mensual hasta octubre de 2026. En pantalla: nov 2021 a oct 2026." */
export function vigencia(series, visibles = []) {
  const fin = series.map((s) => [s, ultimo(s.datos ?? s.ultimos)?.periodo]).filter((x) => x[1]), nuevo = fin.map((x) => x[1]).sort((a, b) => fechaFin(b) - fechaFin(a))[0];
  if (!nuevo) return html("p", { clase: "vigencia" }, "Sin datos.");
  const otras = fin.filter((x) => x[1] !== nuevo), grupos = [...new Set(otras.map((x) => x[1]))].map((p) => `${otras.filter((x) => x[1] === p).map((x) => x[0].corto).slice(0, 3).join(", ")}: ${hasta(p)}`);
  return html("p", { clase: "vigencia" }, `Dato ${CADA[fin.find((x) => x[1] === nuevo)[0].frecuencia]} `, html("strong", {}, hasta(nuevo)), grupos.length ? ` (${grupos.join("; ")})` : "", ".", visibles.length ? ` En pantalla: ${visibles.map((p) => nombrePeriodo(p)).join(" a ")}.` : "");
}
/** Entrada de la clave cuando hay periodos sin dato. */
export const avisoVacios = (series, forma) => [
  ...(forma !== "barras" && series.some(conVacios) ? [html("li", { clase: "suave" }, html("i", { clase: "puntos" }), "sin dato en la fuente")] : []),
  ...[...new Set(series.map(empalmeVisible).filter(Boolean).map((e) => e.desde.slice(0, 4)))].map((a) => html("li", { clase: "suave" }, html("i", { clase: "raya" }), `cambio de metodología en ${a}`))];
const muestra = (c, clase = "") => html("i", { style: `background:${c}`, clase });

/** Balanza de pagos: tabla de los trimestres elegidos, con la jerarquía del cuadro oficial. */
function cuadro(series, puntos, niveles) {
  const periodos = [...new Set(puntos.flat().map((d) => d[0]))].sort(), mapas = series.map((s) => new Map(s.datos));
  const nodo = html("div", { clase: "tabla libre", tabindex: 0 }, html("table", { clase: "cuadro" }, html("thead", {}, html("tr", {}, html("th", { scope: "col" }, "Cuenta"), ...periodos.map((p) => html("th", { scope: "col", clase: "num" }, nombrePeriodo(p))))),
    html("tbody", {}, ...series.map((s, i) => html("tr", { clase: `nivel-${niveles?.[i] ?? 0}` }, html("th", { scope: "row" }, html("a", { href: fichaUrl(s.id) }, s.corto)), ...periodos.map((p) => html("td", { clase: "num" }, mapas[i].get(p) == null ? "" : numero(mapas[i].get(p), 0))))))));
  queueMicrotask(() => (nodo.scrollLeft = 1e6));
  return nodo;
}

/**
 * Panel de sector. Se dibuja al acercarse a la pantalla y siempre con la misma estructura:
 * título, unidad, vigencia, clave, gráfico, fuente y acciones. Devuelve { nodo, periodo(rango, T) }.
 */
/** Serie transformada para un gráfico de sector. Con `modo`, los puntos son la variación y `unidad` la describe. */
const variada = (s, modo) => ({ ...transformar(s, modo), unidadT: `% frente al mismo ${s.frecuencia === "M" ? "mes" : "periodo"} del año anterior` });

export function figura(panel, sector, catalogo) {
  const fichas = panel.series.map((id) => catalogo.find((s) => s.id === id)).filter(Boolean), ids = fichas.map((f) => f.id);
  const vacio = (x) => html("p", { clase: "vacio" }, x), titulo = html("h3", {}, ids.length === 1 ? html("a", { href: fichaUrl(ids[0]) }, panel.titulo) : panel.titulo);
  const partes = { unidad: html("p", { clase: "unidad" }, fichas.length ? `${inicial(panel.modo ? variada({ ...fichas[0], datos: [] }, panel.modo).unidadT : fichas[0].unidad)}.` : ""), vigencia: fichas.length ? vigencia(fichas) : html("p"), clave: html("ul", { clase: "leyenda" }), caja: html("div", { clase: "grafico" }, fichas.length ? "" : vacio("La fuente no entregó este dato todavía.")), pie: fichas.length ? pieFuente(fichas) : html("p"), final: html("div") };
  const cuerpo = html("figure", { clase: `panel${panel.forma === "tabla" || panel.forma === "comparacion" && ids.length > 12 ? " ancha" : ""}` }, titulo, ...Object.values(partes));
  if (!fichas.length) return { nodo: cuerpo, periodo() {} };

  const archivo = ancla(panel.titulo);
  cuerpo.id = archivo;
  if (panel.forma !== "tabla") partes.caja.style.minHeight = `${Math.max(innerWidth < 700 ? altura(300) : altura(600), panel.forma === "comparacion" ? (ids.length > 12 && innerWidth > 1000 ? ids.length / 2 : ids.length) * 24 : 0)}px`; // reserva el lugar: la página no salta al cargar
  const bajar = (f) => async (ev) => { const b = ev.currentTarget; b.disabled = true; try { const s = await Promise.all(ids.map(serie)); await descargar(f, s, archivo, panel.modo ? { transformadas: s.map((x) => variada(x, panel.modo)) } : {}); } finally { b.disabled = false; } };
  const lugarTabla = html("div"), boton = html("button", { type: "button", "aria-expanded": "false" }, "Ver tabla");
  let series = null, pedido = null, verTabla = () => null, pintarEn = () => { throw new Error("Sin datos para dibujar"); };
  const refrescar = () => lugarTabla.replaceChildren(...(boton.getAttribute("aria-expanded") === "true" ? [verTabla()].filter(Boolean) : []));
  boton.addEventListener("click", () => { const abrir = boton.getAttribute("aria-expanded") === "false"; boton.setAttribute("aria-expanded", String(abrir)); boton.textContent = abrir ? "Ocultar tabla" : "Ver tabla"; refrescar(); });
  partes.final.append(html("div", { clase: "acciones" }, panel.forma === "tabla" ? null : boton, panel.forma === "tabla" ? null : botonImagen(() => ({ titulo: panel.titulo, unidad: partes.unidad.textContent, vigencia: partes.vigencia.textContent, leyenda: partes.clave, pie: partes.pie, dibujar: pintarEn, archivo: `data-ecuador-${archivo}` })), html("button", { type: "button", onclick: bajar("csv") }, "CSV"), html("button", { type: "button", onclick: bajar("xlsx") }, "Excel con fórmulas"),
    panel.forma === "tabla" ? null : html("a", { href: `explorador.html?s=${ids.slice(0, 5).join(",")}${panel.modo ? `&modo=${panel.modo}` : ""}` }, "Abrir en el explorador"), botonEnlace(() => { const q = Object.fromEntries(new URLSearchParams(location.search)); delete q.id; return `${direccionPropia("sector", sector, q)}#${archivo}`; })), lugarTabla);

  const sinDatos = () => { const p = series.map((s) => s.datos.find((d) => d[1] !== null)[0]).sort((a, b) => fechaFin(a) - fechaFin(b))[0]; return vacio(`Sin datos en el periodo elegido. Esta información empieza en ${nombrePeriodo(p)}.`); };
  const cambiarVigencia = (v) => { const n = vigencia(series, v); partes.vigencia.replaceWith(n); partes.vigencia = n; };
  function dibujar() {
    if (!series || !pedido) return;
    const { rango, T } = pedido, tono = color(sector), colores = series.length > 1 ? PALETA : [tono];
    if (panel.forma === "comparacion") {
      const [fin, ini] = extremos(series, rango, T);
      if (!fin) { cambiarVigencia([]); partes.clave.replaceChildren(); partes.caja.replaceChildren(sinDatos()); return; }
      const mapas = series.map((s) => new Map(s.datos)), filas = series.map((s, i) => ({ nombre: s.corto, serie: s, valor: mapas[i].get(fin) ?? null, antes: ini ? mapas[i].get(ini) ?? null : null })).filter((f) => f.valor !== null).sort((a, b) => b.valor - a.valor);
      const ahora = nombrePeriodo(fin, true), entonces = ini && nombrePeriodo(ini, true);
      cambiarVigencia([]);
      partes.clave.replaceChildren(html("li", {}, muestra(tono, "barra"), `Barra: ${ahora}`), entonces ? html("li", {}, muestra("var(--tinta)", "marca"), `Marca: ${entonces}`) : "");
      (pintarEn = (caja) => comparacion(caja, filas, tono, { etiqueta: `${panel.titulo}, ${ahora}${entonces ? ` y ${entonces}` : ""}`, ahora: nombrePeriodo(fin), entonces: ini && nombrePeriodo(ini) }))(partes.caja);
      verTabla = () => html("div", { clase: "tabla" }, html("table", {}, html("thead", {}, html("tr", {}, html("th", { scope: "col" }, "Serie"), html("th", { scope: "col", clase: "num" }, nombrePeriodo(fin)), ini ? html("th", { scope: "col", clase: "num" }, nombrePeriodo(ini)) : null)),
        html("tbody", {}, ...filas.map((f) => html("tr", {}, html("th", { scope: "row" }, f.serie.nombre), html("td", { clase: "num" }, numero(f.valor, decimales(f.serie))), ini ? html("td", { clase: "num" }, f.antes === null ? "" : numero(f.antes, decimales(f.serie))) : null)))));
    } else {
      const puntos = series.map((s) => recortar(s, rango, { t: T })), fechas = puntos.flat().filter((d) => d[1] !== null).map((d) => d[0]).sort((a, b) => fechaFin(a) - fechaFin(b));
      cambiarVigencia(fechas.length ? [fechas[0], fechas.at(-1)] : []);
      if (!fechas.length) { partes.clave.replaceChildren(); partes.caja.replaceChildren(sinDatos()); }
      else if (panel.forma === "tabla") partes.caja.replaceChildren(cuadro(series, puntos, panel.niveles));
      else {
        partes.clave.replaceChildren(...series.map((s, i) => {
          const u = ultimo(puntos[i]);
          return html("li", {}, muestra(colores[i]), `${s.corto} `, html("strong", {}, u ? valorTexto(s, u.valor) : "sin dato"));
        }), ...avisoVacios(series.map((s, i) => ({ ...s, puntos: puntos[i] })), panel.forma));
        (pintarEn = (caja) => temporal(caja, series.map((s, i) => ({ ...s, puntos: puntos[i], color: colores[i] })), { forma: panel.forma, etiqueta: `${panel.titulo}. ${partes.unidad.textContent} ${partes.vigencia.textContent}`, alto: caja === partes.caja ? undefined : 400 }))(partes.caja);
      }
      verTabla = () => tabla(series, puntos);
    }
    refrescar();
  }
  const cargar = async () => {
    try {
      series = (await Promise.all(ids.map(serie))).map((s, i) => {
        const t = panel.modo && variada(s, panel.modo);
        return { ...s, ...(t && { ...t, datos: t.datosT, unidad: t.unidadT, tipo: "tasa" }), corto: panel.nombres?.[i] ?? s.corto };
      });
      dibujar();
    } catch (e) { console.error(e); partes.caja.replaceChildren(vacio("No se pudo cargar este gráfico.")); }
  };
  if (globalThis.IntersectionObserver) { const o = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { o.disconnect(); cargar(); } }, { rootMargin: "900px 0px" }); o.observe(cuerpo); } else cargar();
  return { nodo: cuerpo, periodo: (rango, T) => { pedido = { rango, T }; dibujar(); } };
}

export function fallo(donde, e) {
  console.error(e);
  donde.replaceChildren(html("p", { clase: "mensaje" }, "No se pudieron cargar los datos. Revise su conexión y vuelva a abrir la página."));
}

export const sinResultados = (texto) => { const tema = ausente(texto); return tema ? `El portal todavía no incluye datos de ${tema}.` : "Ninguna serie coincide. Pruebe con otra palabra."; };
export const avisoBusqueda = (corregido, etiqueta) => (corregido ? [html(etiqueta, { clase: "nada", role: "presentation" }, "Se muestran resultados de ", html("strong", {}, corregido), ".")] : []);
/** Buscador del encabezado: lleva a la ficha de cualquier serie. */
const entrada = $("#buscar"), sugerencias = $("#sugerencias");
let activa = -1;
async function sugerir() {
  const texto = entrada.value.trim(); activa = -1;
  if (!texto) return cerrar();
  const [{ series }, { sectores }] = await Promise.all([datos("catalogo.json"), datos("sectores.json")]);
  if (entrada.value.trim() !== texto) return;
  const { series: todas, corregido } = consultar(series, texto, Object.fromEntries(sectores.map((s) => [s.id, s.nombre]))), r = todas.slice(0, 8);
  sugerencias.replaceChildren(...avisoBusqueda(corregido, "li"), ...(r.length ? r.map((s, i) => {
    const u = ultimo(s.ultimos);
    return html("li", { role: "option", id: `op-${i}`, "aria-selected": "false" }, html("a", { href: fichaUrl(s.id), tabindex: -1, style: `--color:${color(s.sector)}` }, html("span", {}, s.nombre), html("small", {}, `${nombrePeriodo(u.periodo)}: ${valorTexto(s, u.valor)}`)));
  }) : [html("li", { clase: "nada" }, sinResultados(texto))]));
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
