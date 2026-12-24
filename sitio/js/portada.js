import { html, temporal } from "./grafico.js";
import { $, avisoAtraso, color, datos, fallo, fecha, inicial } from "./marco.js";
import { conSigno, decimales, nombrePeriodo, numero, resumen, ultimo } from "./series.js";

const corta = (u) => (u.startsWith("%") ? "%" : "");
function indicador({ titulo, serie: s, apoyo }) {
  if (!s) return html("article", { clase: "indicador" }, html("h2", {}, titulo), html("p", { clase: "vacio" }, "La fuente no entregó este dato todavía."));
  const r = resumen(s), d = decimales(s), caja = html("div", { clase: "grafico" }), u = apoyo?.serie && ultimo(apoyo.serie.datos);
  const nodo = html("article", { clase: "indicador", style: `--color:${color(s.sector)}` },
    html("div", {},
      html("h2", {}, html("a", { href: `sector.html?id=${s.sector}` }, titulo)),
      html("p", { clase: "unidad" }, inicial(s.unidad)),
      html("p", { clase: "cifra" }, numero(r.valor, d), corta(s.unidad) ? html("small", {}, " %") : ""),
      html("ul", { clase: "cambios" }, ...r.comparaciones.map((c) => html("li", {},
        html("i", { "aria-hidden": "true" }, Math.abs(c.valor) < 0.05 ? "=" : c.valor > 0 ? "▲" : "▼"),
        html("div", {}, html("strong", {}, `${conSigno(c.valor, 1)} ${c.unidad}`), html("span", {}, ` frente a ${nombrePeriodo(c.periodo)}`))))),
      u ? html("p", { clase: "apoyo" }, `${apoyo.titulo}, ${nombrePeriodo(u.periodo)}: `, html("strong", {}, numero(u.valor, decimales(apoyo.serie)) + (corta(apoyo.serie.unidad) ? " %" : ""))) : ""),
    caja,
    html("p", { clase: "pie" }, html("strong", {}, inicial(nombrePeriodo(r.periodo, true))), `. Fuente: ${s.fuente}. Actualizado: ${fecha(s.actualizado)}. `, avisoAtraso(s)));
  queueMicrotask(() => temporal(caja, [{ ...s, puntos: s.datos, color: color(s.sector) }], { mini: true, alto: 136, forma: s.tipo === "saldo" || s.id === "pib-trimestral" ? "barras" : "linea", etiqueta: `${s.nombre}, ${s.unidad}. Use las flechas para recorrer los datos.` }));
  return nodo;
}

try {
  const [portada, sectores, estado, catalogo] = await Promise.all(["portada.json", "sectores.json", "estado.json", "catalogo.json"].map(datos));
  $("#indicadores").replaceChildren(...portada.indicadores.map(indicador));
  $("#sectores").replaceChildren(...sectores.sectores.map((s) => html("li", {}, html("a", { href: `sector.html?id=${s.id}`, style: `--color:${color(s.id)}` }, html("strong", {}, s.nombre), html("span", {}, s.descripcion)))));
  const atrasadas = catalogo.series.filter((s) => s.atraso).length, mal = estado.fuentes.filter((f) => f.estado !== "ok");
  $("#pulso").replaceChildren(html("span", {}, "Última consulta: ", html("strong", {}, fecha(estado.generado))),
    html("span", {}, html("strong", {}, String(catalogo.series.length)), " series publicadas"),
    html("span", {}, html("a", { href: "calendario.html#atrasos" }, atrasadas ? `${atrasadas} con dato atrasado` : "Ninguna con dato atrasado")),
    ...(mal.length ? [html("span", {}, html("a", { href: "metodologia.html#estado" }, `${mal.length} fuente${mal.length > 1 ? "s" : ""} con problemas en la última consulta`))] : []));
} catch (e) { fallo($("#indicadores"), e); }
