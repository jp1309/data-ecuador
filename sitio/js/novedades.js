// "Qué cambió": series con un periodo nuevo, agrupadas por el día en que el portal lo incorporó y por sector.
import { html } from "./grafico.js";
import { color, fichaUrl, valorTexto } from "./marco.js";
import { nombrePeriodo, ultimo } from "./series.js";

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const VISIBLES = 3;

/** [{ fecha, sector, series }], de lo más reciente a lo más antiguo. Las series principales van primero. */
export function agrupar(novedades, catalogo) {
  const grupos = new Map();
  for (const n of novedades) {
    const s = catalogo.find((x) => x.id === n.id);
    if (!s) continue;
    const k = `${n.fecha}|${s.sector}`;
    grupos.set(k, [...(grupos.get(k) ?? []), s]);
  }
  return [...grupos].map(([k, series]) => ({ fecha: k.slice(0, 10), sector: k.slice(11), series: series.sort((a, b) => (b.destacada ?? 0) - (a.destacada ?? 0) || catalogo.indexOf(a) - catalogo.indexOf(b)) }))
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.series.length - a.series.length);
}
function linea(s) {
  const u = ultimo(s.ultimos);
  return html("li", {}, html("a", { href: fichaUrl(s.id) }, s.nombre), html("span", { clase: "dato" }, html("strong", {}, valorTexto(s, u.valor)), html("small", {}, `${nombrePeriodo(u.periodo)}, ${s.unidad}`)));
}
export function pintarNovedades(donde, novedades, catalogo, sectores, tope = Infinity) {
  const grupos = agrupar(novedades, catalogo).slice(0, tope), dias = [...new Set(grupos.map((g) => g.fecha))];
  if (!grupos.length) { donde.replaceChildren(html("p", { clase: "vacio" }, "No hay periodos nuevos en los últimos 45 días.")); return; }
  donde.replaceChildren(...dias.map((d) => html("section", { clase: "dia" }, html("h3", {}, nombrePeriodo(d), html("span", {}, DIAS[new Date(`${d}T00:00:00Z`).getUTCDay()])), html("div", { clase: "bloques" },
    ...grupos.filter((g) => g.fecha === d).map((g) => {
      const resto = g.series.slice(VISIBLES);
      return html("div", { clase: "bloque", style: `--color:${color(g.sector)}` }, html("h4", {}, html("a", { href: `sector.html?id=${g.sector}` }, sectores.find((s) => s.id === g.sector)?.nombre), html("small", {}, `${g.series.length} ${g.series.length === 1 ? "serie" : "series"}`)),
        html("ul", {}, ...g.series.slice(0, VISIBLES).map(linea)), resto.length ? html("details", {}, html("summary", {}, `Ver ${resto.length} más`), html("ul", {}, ...resto.map(linea))) : null);
    })))));
}
