import { html, temporal } from "./grafico.js";
import { consultar } from "./buscador.js";
import { $, PALETA, ancla, avisoBusqueda, botonEnlace, botonImagen, color, conPrecios, datos, descargar, avisoVacios, fallo, inicial, NOTA_REAL, pieFuente, serie, sinResultados, tabla, valorTexto, vigencia } from "./marco.js";
import { FRECUENCIAS, admite, fechaFin, fechaInicio, nombrePeriodo, transformar, ultimo } from "./series.js";
import { control, eligeMes, limites, rangoAUrl, rangoDeUrl, recortar } from "./tiempo.js";

const MAXIMO = 5, MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const url = new URLSearchParams(location.search);
const estado = { ids: (url.get("s") ?? "crudo-oriente,crudo-wti").split(",").filter(Boolean).slice(0, MAXIMO), modo: url.get("modo") ?? "nivel", rango: rangoDeUrl(url, ["6M", "1A", "3A", "5A", "10A", "TODO"], "10A"), base: url.get("base") ?? "" };
let nombres = {}, mando, baseMes;
const colores = new Map(); // el color sigue a la serie: quitar una no repinta las demás
let catalogo = [], turno = 0;

function colorDe(id) {
  if (!colores.has(id)) colores.set(id, PALETA.find((c) => ![...colores.values()].includes(c)) ?? PALETA[0]);
  return colores.get(id);
}
function alternar(id) {
  if (estado.ids.includes(id)) { estado.ids = estado.ids.filter((x) => x !== id); colores.delete(id); }
  else if (estado.ids.length < MAXIMO) estado.ids.push(id);
  else return void ($("#aviso").textContent = `Puede comparar hasta ${MAXIMO} series. Quite una para agregar otra.`, $("#aviso").hidden = false);
  listar(); dibujar();
}
function listar() {
  const texto = $("#busca").value.trim(), sector = $("#sector").value, base = catalogo.filter((s) => !sector || s.sector === sector);
  const { series: r, corregido } = texto ? consultar(base, texto, nombres) : { series: base, corregido: null };
  $("#cuenta").textContent = `${r.length} ${r.length === 1 ? "serie" : "series"}`;
  $("#resultados").replaceChildren(...avisoBusqueda(corregido, "p"), ...(r.length ? r.map((s) => html("button", { type: "button", style: `--color:${color(s.sector)}`, "aria-pressed": String(estado.ids.includes(s.id)), onclick: () => alternar(s.id) },
    html("span", {}, s.nombre), html("small", {}, `${s.unidad}. Frecuencia ${FRECUENCIAS[s.frecuencia]}, hasta ${nombrePeriodo(ultimo(s.ultimos)?.periodo ?? s.desde)}`))) : [html("p", {}, sinResultados(texto), sector ? " También puede elegir todos los sectores." : "")]));
}

/** Meses, trimestres y años se alinean por la fecha: la base de cada serie es su periodo que contiene la fecha elegida. */
const periodoBase = (s, base) => {
  const t = fechaInicio(base);
  return s.datos.find(([p, v]) => v !== null && (p.length === 10 ? fechaInicio(p) >= t && fechaInicio(p) < t + 32 * 864e5 : fechaInicio(p) <= t && fechaFin(p) >= t))?.[0] ?? null;
};
async function dibujar() {
  const mio = ++turno, consulta = new URLSearchParams({ s: estado.ids.join(","), modo: estado.modo, ...rangoAUrl(estado.rango), ...(estado.modo === "base100" && estado.base ? { base: estado.base } : {}) });
  history.replaceState(null, "", `?${consulta.toString().replaceAll("%2C", ",")}`);
  const series = await conPrecios(await Promise.all(estado.ids.map(serie)));
  if (mio !== turno) return;
  $("#elegidas").replaceChildren(...series.map((s) => html("button", { type: "button", "aria-label": `Quitar ${s.nombre}`, onclick: () => alternar(s.id) }, html("i", { style: `background:${colorDe(s.id)}` }), s.nombre, html("b", { "aria-hidden": "true" }, "×"))));
  const frecuencias = new Set(series.map((s) => s.frecuencia)), unica = frecuencias.size === 1 ? FRECUENCIAS[[...frecuencias][0]] : null;
  document.querySelectorAll("#modo button").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.value === estado.modo));
    if (b.value === "var_previa") b.textContent = unica === "anual" ? "Variación del periodo" : unica ? `Variación ${unica}` : "Variación del periodo";
    b.disabled = b.value !== estado.modo && series.length > 0 && !series.some((s) => admite[b.value](s));
  });
  const avisos = [], lugar = $("#graficos");
  $("#campo-base").hidden = estado.modo !== "base100";
  document.querySelectorAll(".descargas button").forEach((b) => (b.disabled = !series.length));
  if (!series.length) { $("#aviso").hidden = true; lugar.replaceChildren(html("p", { clase: "vacio" }, "Elija al menos una serie de la lista.")); return; }

  const fin = Math.max(...series.map((s) => fechaFin(ultimo(s.datos).periodo))), corte = limites(estado.rango, fin)[0];
  mando.cubrir(Math.min(...series.map((s) => fechaInicio(s.datos.find((d) => d[1] !== null)[0]))), fin);
  if (estado.modo === "base100") {
    const aptas = series.filter((s) => admite.base100(s));
    const inicio = Math.max(Number.isFinite(corte) ? corte : 0, ...aptas.map((s) => fechaInicio(s.datos.find((d) => d[1] > 0)[0])));
    const valida = estado.base && aptas.every((s) => periodoBase(s, estado.base));
    if (!valida) estado.base = new Date(inicio + 32 * 864e5).toISOString().slice(0, 7);
    baseMes.limitar(Math.min(...aptas.map((s) => fechaInicio(s.datos.find((d) => d[1] > 0)[0]))), fin); baseMes.poner(fechaInicio(estado.base));
  }
  const bases = {}, listas = [];
  for (const s of series) {
    if (!admite[estado.modo](s)) {
      avisos.push(`${s.nombre}: ${{ base100: "no admite índice base 100 porque es una tasa o puede ser negativa", suma12: "no se suma en 12 meses porque no es un flujo mensual o trimestral", var_suma12: "no admite la variación de la suma de 12 meses porque no es un flujo positivo", real: "no tiene valores reales porque no es un monto mensual o trimestral en dólares corrientes de una fuente interna", var_real: "no tiene variación real porque no es un monto mensual o trimestral en dólares corrientes de una fuente interna" }[estado.modo]}.`);
      continue;
    }
    if (estado.modo === "base100") {
      bases[s.id] = periodoBase(s, estado.base);
      if (!bases[s.id]) { avisos.push(`${s.nombre}: sin dato en ${nombrePeriodo(estado.base, true)}.`); continue; }
    }
    listas.push(transformar(/real/.test(estado.modo) ? { ...s, nota: `${s.nota} ${NOTA_REAL}`.trim() } : s, estado.modo, bases[s.id]));
  }
  // Unidades distintas van en gráficos separados: nunca dos ejes verticales en uno.
  const grupos = new Map();
  for (const s of listas) {
    const clave = estado.modo === "base100" ? `índice, ${nombrePeriodo(estado.base, true)} = 100` : s.unidadT;
    grupos.set(clave, [...(grupos.get(clave) ?? []), s]);
  }
  if (grupos.size > 1) avisos.push("Las series tienen unidades distintas y se muestran en gráficos separados. Para verlas juntas, use una variación o el índice base 100.");
  $("#aviso").textContent = avisos.join(" "); $("#aviso").hidden = !avisos.length;
  lugar.replaceChildren(...[...grupos].map(([unidad, g]) => {
    const caja = html("div", { clase: "grafico" }), puntos = g.map((s) => recortar(s, estado.rango, { t: fin, datos: s.datosT })), conDato = puntos.flat().filter((d) => d[1] !== null).map((d) => d[0]).sort((a, b) => fechaFin(a) - fechaFin(b));
    const titulo = g.length === 1 ? g[0].nombre : g.map((s) => s.corto).join(", ");
    const nodo = html("figure", { clase: "panel" }, html("h2", {}, titulo), html("p", { clase: "unidad" }, `${inicial(unidad)}.`), vigencia(g, conDato.length ? [conDato[0], conDato.at(-1)] : []),
      html("ul", { clase: "leyenda" }, ...g.map((s, i) => { const u = ultimo(puntos[i]); return html("li", {}, html("i", { style: `background:${colorDe(s.id)}` }), `${s.corto} `, html("strong", {}, u ? valorTexto({ ...s, unidad: ["nivel", "real"].includes(s.modo) ? s.unidad : s.unidadT }, u.valor) : "sin dato")); }), ...avisoVacios(g.map((s, i) => ({ ...s, puntos: puntos[i] })))),
      caja, pieFuente(g), html("div", { clase: "acciones" }, botonImagen(() => ({ titulo, unidad: `${inicial(unidad)}.`, vigencia: nodo.querySelector(".vigencia").textContent, leyenda: nodo.querySelector(".leyenda"), pie: nodo.querySelector(".pie"), dibujar: (c) => pintarEn(c, 400), archivo: `data-ecuador-${ancla(titulo)}` })), botonEnlace(() => location.href)),
      html("details", { clase: "acciones" }, html("summary", {}, "Ver tabla"), tabla(g, puntos)));
    const pintarEn = (caja, alto) => temporal(caja, g.map((s, i) => ({ ...s, unidad: s.unidadT, puntos: puntos[i], color: colorDe(s.id) })), { alto: alto ?? (grupos.size > 1 ? 240 : Math.max(260, Math.min(430, innerWidth * 0.5))), etiqueta: `${titulo}. ${unidad}` });
    queueMicrotask(() => pintarEn(caja));
    return nodo;
  }));
  const nombre = `data-ecuador-${estado.ids[0]}${estado.ids.length > 1 ? "-y-otras" : ""}`;
  $("#csv").onclick = () => descargar("csv", series, nombre, { transformadas: listas });
  $("#xlsx").onclick = () => descargar("xlsx", series, nombre, { bases });
}

try {
  const [c, { sectores }] = await Promise.all([datos("catalogo.json"), datos("sectores.json")]);
  nombres = Object.fromEntries(sectores.map((s) => [s.id, s.nombre]));
  catalogo = c.series;
  estado.ids = estado.ids.filter((id) => catalogo.some((s) => s.id === id));
  if (!["nivel", "var_previa", "var_anual", "suma12", "var_suma12", "base100", "real", "var_real"].includes(estado.modo)) estado.modo = "nivel";
  if (!MES.test(estado.base)) estado.base = "";
  $("#sector").append(...sectores.map((s) => html("option", { value: s.id }, s.nombre)));
  $("#busca").addEventListener("input", listar); $("#sector").addEventListener("change", listar);
  document.querySelectorAll("#modo button").forEach((b) => b.addEventListener("click", () => { estado.modo = b.value; dibujar(); }));
  mando = control({ claves: ["6M", "1A", "3A", "5A", "10A", "TODO"], inicial: estado.rango, min: Date.UTC(2000, 0, 1), max: Date.now(), alCambiar: (r) => { estado.rango = r; dibujar(); } });
  $("#rango").replaceChildren(mando.nodo);
  baseMes = eligeMes("Mes base", () => { estado.base = baseMes.leer(); dibujar(); }); $("#campo-base").replaceChildren(baseMes.nodo);
  listar(); await dibujar();
} catch (e) { fallo($("#graficos"), e); }
