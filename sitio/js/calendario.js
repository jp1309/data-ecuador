import { html } from "./grafico.js";
import { $, datos, fallo, fecha } from "./marco.js";
import { pintarNovedades } from "./novedades.js";
import { nombrePeriodo, ultimo } from "./series.js";

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Guayaquil" }).format(new Date());
try {
  const [{ eventos }, catalogo, { sectores }, { novedades }] = await Promise.all(["calendario.json", "catalogo.json", "sectores.json", "novedades.json"].map(datos));
  pintarNovedades($("#novedades"), novedades, catalogo.series, sectores);
  const nombres = Object.fromEntries(sectores.map((s) => [s.id, s.nombre])), atrasadas = catalogo.series.filter((s) => s.atraso);
  $("#atrasos-lista").replaceChildren(atrasadas.length ? html("div", { clase: "tabla libre" }, html("table", {},
    html("thead", {}, html("tr", {}, ...["Serie", "Sector", "Último dato", "Se esperaba", "Fecha prevista", "Criterio"].map((t) => html("th", { scope: "col" }, t)))),
    html("tbody", {}, ...atrasadas.map((s) => html("tr", {}, html("th", { scope: "row" }, html("a", { href: `explorador.html?s=${s.id}` }, s.nombre)), html("td", {}, nombres[s.sector]), html("td", {}, nombrePeriodo(ultimo(s.ultimos).periodo)),
      html("td", {}, nombrePeriodo(s.atraso.periodo)), html("td", {}, fecha(s.atraso.fecha)), html("td", {}, s.atraso.criterio === "calendario" ? "Calendario del BCE" : "Ritmo habitual")))))) : html("p", {}, "Todas las series están al día según el calendario oficial o su ritmo habitual de publicación."));
  $("#categoria").append(...[...new Set(eventos.map((e) => e.categoria).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es")).map((c) => html("option", {}, c)));
  const fin = eventos.at(-1).fecha;
  $("#cobertura").textContent = `El archivo oficial cubre hasta el ${nombrePeriodo(fin, true)}. ${fin.slice(0, 4) === hoy.slice(0, 4) ? `El BCE todavía no incluye en él las publicaciones de ${+hoy.slice(0, 4) + 1}.` : ""}`;
  let todo = false;
  const pintar = () => {
    const cat = $("#categoria").value, lista = eventos.filter((e) => (todo || e.fecha >= hoy) && (!cat || e.categoria === cat)), dias = Map.groupBy ? Map.groupBy(lista, (e) => e.fecha) : lista.reduce((m, e) => m.set(e.fecha, [...(m.get(e.fecha) ?? []), e]), new Map());
    document.querySelectorAll("#alcance button").forEach((b) => b.setAttribute("aria-pressed", String((b.value === "todo") === todo)));
    $("#agenda").replaceChildren(...(lista.length ? [...dias].map(([d, es]) => html("li", { clase: d === hoy ? "hoy" : null }, html("time", { datetime: d }, d === hoy ? "Hoy, " : "", nombrePeriodo(d), html("span", {}, DIAS[new Date(d + "T00:00:00Z").getUTCDay()])),
      html("ul", {}, ...es.map((e) => html("li", {}, e.enlace ? html("a", { href: e.enlace, rel: "noopener" }, e.nombre) : e.nombre, html("small", {}, [e.tipo, e.periodicidad && `Periodicidad ${e.periodicidad.toLowerCase()}`, e.referencia && `Referencia: ${e.referencia}`].filter(Boolean).join(". "))))))) : [html("li", {}, "No quedan publicaciones previstas con este filtro.")]));
  };
  $("#categoria").addEventListener("change", pintar);
  document.querySelectorAll("#alcance button").forEach((b) => b.addEventListener("click", () => { todo = b.value === "todo"; pintar(); }));
  pintar();
} catch (e) { fallo($("#agenda"), e); }
