import { html, temporal } from "./grafico.js";
import { $, avisoAtraso, color, datos, fallo, fecha, fichaUrl, inicial, lineaCambio, lista, valorTexto, vigencia } from "./marco.js";
import { decimales, nombrePeriodo, numero, resumen, transformar, ultimo } from "./series.js";
import { control, recortar } from "./tiempo.js";

const graficos = [];
function indicador({ titulo, serie: s, apoyo }) {
  if (!s) return html("article", { clase: "indicador" }, html("h3", {}, titulo), html("p", { clase: "vacio" }, "La fuente no entregó este dato todavía."));
  const r = resumen(s), caja = html("div", { clase: "grafico" });
  const otra = apoyo?.modo === "suma12" ? { ...transformar({ ...s, flujo: true }, "suma12"), id: s.id } : apoyo?.serie, u = otra && ultimo(otra.datosT ?? otra.datos);
  graficos.push((rango) => temporal(caja, [{ ...s, puntos: recortar(s, rango), color: color(s.sector) }], { mini: true, alto: 104, forma: s.tipo === "saldo" || /^pib-|resultado/.test(s.id) ? "barras" : "linea", etiqueta: `${s.nombre}, ${s.unidad}. Use las flechas para recorrer los datos.` }));
  return html("article", { clase: "indicador", style: `--color:${color(s.sector)}` },
    html("h3", {}, html("a", { href: fichaUrl(s.id) }, titulo)), html("p", { clase: "unidad" }, `${inicial(s.unidad)}.`), vigencia([s]),
    html("p", { clase: "cifra" }, numero(r.valor, decimales(s)), s.unidad.startsWith("%") ? html("small", {}, " %") : ""),
    html("ul", { clase: "cambios" }, ...r.comparaciones.map((c) => lineaCambio(s, c))),
    html("p", { clase: "apoyo" }, u ? [html("a", { href: fichaUrl(otra.id) + (apoyo.modo ? `&modo=${apoyo.modo}` : "") }, apoyo.titulo), `, ${nombrePeriodo(u.periodo)}: `, html("strong", {}, numero(u.valor, Math.abs(u.valor) >= 1000 ? 0 : decimales(otra)) + (otra.unidad.startsWith("%") ? " %" : ""))] : ""),
    caja, html("p", { clase: "pie" }, `Fuente: ${s.fuente}. Actualizado: ${fecha(s.actualizado)}. `, avisoAtraso(s)));
}
function enCinta(s) {
  const r = resumen(s), c = r.comparaciones[0], caja = html("div", { clase: "chispa" });
  queueMicrotask(() => {
    const p = s.datos.filter((d) => d[1] !== null).slice(-30).map((d) => d[1]), a = Math.min(...p), b = Math.max(...p);
    caja.innerHTML = `<svg viewBox="0 0 64 26" width="64" height="26" aria-hidden="true"><polyline fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" points="${p.map((v, i) => `${(i / (p.length - 1) * 62 + 1).toFixed(1)},${(24 - (v - a) / (b - a || 1) * 22).toFixed(1)}`).join(" ")}"/></svg>`;
  });
  return html("li", {}, html("a", { href: fichaUrl(s.id), title: `${s.nombre}. ${s.unidad}. ${nombrePeriodo(r.periodo, true)}` }, html("div", {}, html("span", {}, s.rotulo), html("strong", {}, valorTexto(s, r.valor)), html("ul", { clase: "cambios" }, c ? lineaCambio(s, c, true) : "")), caja));
}
async function miLista() {
  const { series } = await datos("catalogo.json"), ids = lista.leer(), mias = ids.map((id) => series.find((s) => s.id === id)).filter(Boolean);
  $("#mi-lista").replaceChildren(mias.length ? html("div", { clase: "tabla libre" }, html("table", {},
    html("thead", {}, html("tr", {}, ...["Serie", "Último dato", "Valor", ""].map((t, i) => html("th", { scope: "col", clase: i === 2 ? "num" : null }, t)))),
    html("tbody", {}, ...mias.map((s) => { const u = ultimo(s.ultimos); return html("tr", {}, html("th", { scope: "row" }, html("a", { href: fichaUrl(s.id) }, s.nombre), html("div", { clase: "unidad" }, inicial(s.unidad))), html("td", {}, nombrePeriodo(u.periodo)), html("td", { clase: "num" }, html("strong", {}, valorTexto(s, u.valor))),
      html("td", {}, html("button", { type: "button", clase: "enlace", "aria-label": `Quitar ${s.nombre} de mi lista`, onclick: () => { lista.alternar(s.id); miLista(); } }, "Quitar"))); }))))
    : html("p", {}, "Abra cualquier serie y pulse «Seguir» para tenerla aquí. La lista se guarda solo en este navegador."));
}

try {
  const [portada, sectores, estado, catalogo] = await Promise.all(["portada.json", "sectores.json", "estado.json", "catalogo.json"].map(datos));
  $("#cinta").replaceChildren(...portada.cinta.map(enCinta));
  $("#indicadores").replaceChildren(...portada.grupos.map((g) => html("section", { clase: "grupo" }, html("h2", {}, g.nombre), html("div", { clase: "indicadores" }, ...g.indicadores.map(indicador)))));
  const elegir = (rango) => graficos.forEach((g) => g(rango));
  $("#rango").replaceChildren(html("span", { clase: "rotulo" }, "Periodo de los gráficos"), control({ claves: ["1A", "3A", "5A"], inicial: "3A", fechas: false, alCambiar: elegir }).nodo);
  elegir({ clave: "3A" });
  $("#sectores").replaceChildren(...sectores.sectores.map((s) => html("li", {}, html("a", { href: `sector.html?id=${s.id}`, style: `--color:${color(s.id)}` }, html("strong", {}, s.nombre), html("span", {}, s.descripcion)))));
  const atrasadas = catalogo.series.filter((s) => s.atraso).length, mal = estado.fuentes.filter((f) => f.estado !== "ok");
  $("#pulso").replaceChildren(html("span", {}, "Última consulta: ", html("strong", {}, fecha(estado.generado))),
    html("span", {}, html("strong", {}, String(catalogo.series.length)), " series publicadas"),
    html("span", {}, html("a", { href: "calendario.html#atrasos" }, atrasadas ? `${atrasadas} con dato atrasado` : "Ninguna con dato atrasado")),
    ...(mal.length ? [html("span", {}, html("a", { href: "metodologia.html#estado" }, `${mal.length} fuente${mal.length > 1 ? "s" : ""} con problemas en la última consulta`))] : []));
  await miLista();
} catch (e) { fallo($("#indicadores"), e); }
