// Página de error: lista los sectores y, si la dirección se parece a la de una serie, la sugiere.
import { consultar } from "./buscador.js";
import { html } from "./grafico.js";
import { $, color, datos, fichaUrl } from "./marco.js";

try {
  const [{ sectores }, { series }] = await Promise.all([datos("sectores.json"), datos("catalogo.json")]);
  $("#sectores").replaceChildren(...sectores.map((s) => html("li", {}, html("a", { href: `sector.html?id=${s.id}`, style: `--color:${color(s.id)}` }, html("strong", {}, s.nombre), html("span", {}, s.descripcion)))));
  const pedida = decodeURIComponent(location.pathname.split("/").at(-1)).replace(/\.html?$/, "").replace(/^(serie|sector)-/, "").replace(/[-_]+/g, " ").trim();
  const s = series.find((x) => x.id === pedida.replaceAll(" ", "-")) ?? (pedida ? consultar(series, pedida, Object.fromEntries(sectores.map((x) => [x.id, x.nombre]))).series[0] : null);
  if (s) $("#parecida").replaceChildren("Quizá buscaba: ", html("a", { href: fichaUrl(s.id) }, s.nombre), ".");
} catch (e) { console.error(e); }
