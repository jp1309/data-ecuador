// Mapa de calor: variación de la suma móvil de 12 meses por serie y mes.
import { html, temporal } from "./grafico.js";
import { $, datos, fallo, fecha, fichaUrl, guardar, inicial } from "./marco.js";
import { conSigno, desplazar, fechaFin, fechaInicio, nombrePeriodo, numero, sumaMovil, transformar, ultimo } from "./series.js";
import { control, limites } from "./tiempo.js";

const MES = ["E", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"], CORTES = [1, 5, 10, 20];
export const tramo = (v) => (v === null || v === undefined ? null : Math.sign(v) * CORTES.filter((c) => Math.abs(v) >= c).length);
const esIndice = (s) => s.tipo === "indice";

try {
  const [{ grupos }, estado] = await Promise.all([datos("mapa.json"), datos("estado.json")]);
  const filas = grupos.flatMap((g) => g.series.map((s) => {
    const suma = new Map(sumaMovil(s)), v12 = new Map(transformar({ ...s, flujo: true }, "var_suma12").datosT), v1 = new Map(transformar(s, "var_anual").datosT);
    return { s, grupo: g.nombre, suma, medidas: { var_suma12: v12, var_anual: v1 } };
  }));
  const ultimoMes = filas.map((f) => ultimo(f.s.datos).periodo).sort().at(-1);
  // El mapa termina en el último mes con al menos la mitad de las series, para no abrir con columnas casi vacías.
  const cierre = () => { let p = ultimoMes; while (filas.filter((f) => f.medidas.var_suma12.get(p) != null).length < filas.length / 2) p = desplazar(p, -1); return p; };
  let medida = "var_suma12", grupo = "", rango = { clave: "2A" };
  $("#grupo").append(...grupos.map((g) => html("option", { value: g.nombre }, g.nombre)));

  const globo = $("#detalle");
  function meses(todas = false) {
    const [t0, t1] = todas ? [-Infinity, Infinity] : limites(rango, fechaFin(cierre())), r = [];
    let primero = filas.flatMap((f) => [...f.medidas[medida]].filter((d) => d[1] !== null).map((d) => d[0])).sort()[0];
    for (let p = primero; p <= ultimoMes; p = desplazar(p, 1)) if (fechaFin(p) >= t0 && fechaFin(p) <= t1) r.push(p);
    return r;
  }
  function pintar() {
    const m = meses(), visibles = filas.filter((f) => !grupo || f.grupo === grupo), anios = [...new Set(m.map((p) => p.slice(0, 4)))];
    if (!m.length) { $("#mapa").replaceChildren(html("p", { clase: "vacio" }, "No hay datos en el periodo elegido.")); return; }
    const cuerpo = [], celdas = (f) => m.map((p) => {
      const v = f.medidas[medida].get(p) ?? null;
      return html("td", { clase: v === null ? "sin" : `c${tramo(v)}`, "data-p": p }, v === null ? html("span", { clase: "oculto" }, "sin dato") : numero(v, Math.abs(v) >= 100 ? 0 : 1));
    });
    for (const g of grupos.filter((x) => !grupo || x.nombre === grupo)) cuerpo.push(html("tbody", {}, html("tr", { clase: "rubro" }, html("th", { colspan: m.length + 1, scope: "colgroup" }, html("span", {}, g.nombre))),
      ...visibles.filter((f) => f.grupo === g.nombre).map((f) => { const tr = html("tr", {}, html("th", { scope: "row" }, html("a", { href: `${fichaUrl(f.s.id)}&modo=${medida}` }, nombreCorto(f.s))), ...celdas(f)); tr.fila = f; return tr; })));
    const positivas = m.map((p) => { const v = visibles.map((f) => f.medidas[medida].get(p)).filter((x) => x != null); return v.length ? [v.filter((x) => x > 0).length, v.length] : null; });
    $("#mapa").replaceChildren(html("table", { clase: "calor" }, html("thead", {},
      html("tr", {}, html("th", { rowspan: 2, scope: "col" }, "Serie"), ...anios.map((a) => html("th", { colspan: m.filter((p) => p.startsWith(a)).length, scope: "colgroup", clase: "anio" }, m.filter((p) => p.startsWith(a)).length > 1 ? a : `’${a.slice(2)}`))),
      html("tr", {}, ...m.map((p) => html("th", { scope: "col", "aria-label": nombrePeriodo(p, true) }, MES[+p.slice(5) - 1])))), ...cuerpo,
      html("tfoot", {}, html("tr", {}, html("th", { scope: "row" }, "Series con variación positiva"), ...positivas.map((x) => html("td", {}, x ? `${x[0]}/${x[1]}` : ""))))));
    $("#mapa").scrollLeft = 1e6;
    $("#resumen").textContent = `${medida === "var_suma12" ? "Variación en % de la suma de 12 meses frente a los 12 meses previos" : "Variación en % frente al mismo mes del año anterior"}. ${inicial(nombrePeriodo(m[0], true))} a ${nombrePeriodo(m.at(-1), true)}. ${visibles.length} series.`;
    const todos = meses(true).map((p) => { const v = visibles.map((f) => f.medidas[medida].get(p)).filter((x) => x != null); return [p, v.length >= visibles.length / 2 ? (v.filter((x) => x > 0).length / v.length) * 100 : null]; });
    const [t0, t1] = limites(rango, fechaFin(cierre())), puntos = todos.filter(([p]) => fechaFin(p) >= t0 && fechaFin(p) <= t1);
    temporal($("#difusion"), [{ nombre: "Series con variación positiva", corto: "Positivas", unidad: "% de las series", frecuencia: "M", dec: 0, puntos, color: "var(--acento)" }], { alto: 210, etiqueta: "Porcentaje de series con variación positiva" });
  }
  const nombreCorto = (s) => s.nombre.replace(/^IMAEc, (?=total|no petrolero)/, "IMAEc ").replace(/^IMAEc, |^Operaciones de crédito, |^Recaudación del (?=impuesto)/, "").replace(/, serie original$|, monto del mes$|, total del mes$/, "").replace(/^Recaudación del SRI, total del archivo$/, "Recaudación total del SRI").replace(/^Exportaciones de |^Importaciones de |^Derivados importados, |^Volumen de (?=exp|imp)/, "").replace(/, volumen importado$/, " importado").replace(/^./, (x) => x.toUpperCase());

  $("#mapa").addEventListener("pointerover", (ev) => {
    const td = ev.target.closest("td[data-p]"), f = td?.parentElement.fila;
    if (!f) { globo.hidden = true; return; }
    const p = td.dataset.p, v = f.medidas[medida].get(p) ?? null, u = esIndice(f.s) ? "promedio del índice" : f.s.unidad, n = esIndice(f.s) ? 12 : 1;
    const a = medida === "var_suma12" ? f.suma.get(p) : new Map(f.s.datos).get(p), b = medida === "var_suma12" ? f.suma.get(desplazar(p, -12)) : new Map(f.s.datos).get(desplazar(p, -12)), d = medida === "var_suma12" ? n : 1;
    const dec = a != null && Math.abs(a / d) >= 1000 ? 0 : 1, linea = (t, x) => html("p", {}, html("strong", {}, x == null ? "sin dato" : numero(x / d, dec)), html("span", {}, t));
    globo.replaceChildren(html("p", { clase: "globo-titulo" }, `${nombreCorto(f.s)}, ${nombrePeriodo(p, true)}`), html("p", {}, html("strong", {}, v === null ? "Sin dato" : `${conSigno(v, 1)} %`)),
      linea(medida === "var_suma12" ? `12 meses hasta ${nombrePeriodo(p)}, ${u}` : `${nombrePeriodo(p)}, ${f.s.unidad}`, a), linea(medida === "var_suma12" ? `12 meses hasta ${nombrePeriodo(desplazar(p, -12))}` : nombrePeriodo(desplazar(p, -12)), b));
    globo.hidden = false;
    const c = td.getBoundingClientRect(), g = globo.getBoundingClientRect();
    globo.style.transform = `translate(${Math.max(8, Math.min(c.left + c.width / 2 - g.width / 2, innerWidth - g.width - 8))}px,${c.top - g.height - 8 > 0 ? c.top - g.height - 8 : c.bottom + 8}px)`;
  });
  $("#mapa").addEventListener("pointerleave", () => (globo.hidden = true));
  addEventListener("scroll", () => (globo.hidden = true), { passive: true });

  $("#rango").replaceChildren(control({ claves: ["1A", "2A", "3A", "5A", "TODO"], inicial: "2A", min: fechaInicio(filas.flatMap((f) => [...f.medidas.var_anual].filter((d) => d[1] !== null).map((d) => d[0])).sort()[0]), max: fechaFin(cierre()), alCambiar: (r) => { rango = r; pintar(); } }).nodo);
  $("#grupo").addEventListener("change", (ev) => { grupo = ev.target.value; pintar(); });
  document.querySelectorAll("#medida button").forEach((b) => b.addEventListener("click", () => { medida = b.value; document.querySelectorAll("#medida button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); pintar(); }));
  $("#leyenda").replaceChildren(...[-4, -3, -2, -1, 0, 1, 2, 3, 4].map((i) => html("li", {}, html("i", { clase: `c${i}` }), { "-4": "−20 o menos", "-3": "−20 a −10", "-2": "−10 a −5", "-1": "−5 a −1", 0: "−1 a 1", 1: "1 a 5", 2: "5 a 10", 3: "10 a 20", 4: "20 o más" }[i])));
  $("#xlsx").onclick = async () => {
    const { mapaExcel } = await import("./exportar.js");
    guardar("data-ecuador-mapa-de-calor.xlsx", mapaExcel(filas.filter((f) => !grupo || f.grupo === grupo).map((f) => f.s), new Date().toISOString().slice(0, 10)), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  };
  $("#actualizado").textContent = `Última consulta de las fuentes: ${fecha(estado.generado)}.`;
  pintar();
} catch (e) { fallo($("#mapa"), e); }
