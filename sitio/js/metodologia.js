import { html } from "./grafico.js";
import { $, datos, fallo, fecha } from "./marco.js";
import { FRECUENCIAS, nombrePeriodo, ultimo } from "./series.js";

try {
  const [estado, catalogo, { sectores }] = await Promise.all(["estado.json", "catalogo.json", "sectores.json"].map(datos));
  const texto = { ok: "Sin problemas", parcial: "Parcial: se conservan datos anteriores en lo que falló", fallo: "Falló: se conservan los últimos datos válidos" };
  $("#fuentes").replaceChildren(...estado.fuentes.map((f) => html("tr", {}, html("th", { scope: "row" }, html("a", { href: f.url }, f.nombre)), html("td", {}, html("span", { clase: f.estado === "ok" ? "estado-ok" : "estado-mal" }, texto[f.estado] ?? "Sin consultar"), ...(f.detalle ?? []).map((d) => html("div", {}, d))), html("td", {}, f.ultima_valida ? fecha(f.ultima_valida) : "Nunca"))));
  $("#series").replaceChildren(...sectores.map((s) => html("details", {}, html("summary", {}, `${s.nombre} (${catalogo.series.filter((x) => x.sector === s.id).length})`), html("div", { clase: "tabla libre" }, html("table", {},
    html("thead", {}, html("tr", {}, ...["Serie", "Unidad", "Frecuencia", "Cobertura", "Fuente y cuadro"].map((t) => html("th", { scope: "col" }, t)))),
    html("tbody", {}, ...catalogo.series.filter((x) => x.sector === s.id).map((x) => html("tr", {}, html("th", { scope: "row" }, html("a", { href: `explorador.html?s=${x.id}` }, x.nombre)), html("td", {}, x.unidad), html("td", {}, FRECUENCIAS[x.frecuencia]), html("td", {}, `${nombrePeriodo(x.desde)} a ${nombrePeriodo(ultimo(x.ultimos)?.periodo ?? x.desde)}`), html("td", {}, `${x.fuente}. ${x.cuadro}`)))))))));
} catch (e) { fallo($("#series"), e); }
