import { html } from "./grafico.js";
import { $, color, datos, fallo, figura } from "./marco.js";
import { control } from "./tiempo.js";

const FRANJA = { actividad: "#174f86", precios: "#97380c", empleo: "#045c4b", externo: "#4730a8", petroleo: "#6d4900", fiscal: "#862852", dinero: "#0b5a18", riesgo: "#932024" };
try {
  const { sectores } = await datos("sectores.json");
  const actual = sectores.find((s) => s.id === new URLSearchParams(location.search).get("id")) ?? sectores[0];
  document.title = `${actual.nombre} | Data Ecuador`;
  document.body.style.setProperty("--color", color(actual.id));
  document.body.style.setProperty("--color-franja", FRANJA[actual.id]);
  $("h1").textContent = actual.nombre; $("#descripcion").textContent = actual.descripcion;
  $("#pestanas").replaceChildren(...sectores.map((s) => html("li", {}, html("a", { href: `sector.html?id=${s.id}`, "aria-current": s.id === actual.id ? "page" : null }, s.nombre))));
  const pestana = $("#pestanas [aria-current]"); pestana.closest("ul").scrollLeft = pestana.offsetLeft - 60;
  if (actual.id === "petroleo") $("#nota").replaceChildren(html("p", { clase: "mensaje" }, "Este portal todavía no incluye series de electricidad. Los datos de la Corporación Eléctrica del Ecuador (CELEC) están en ", html("a", { href: "https://jp1309.github.io/celec" }, "el tablero de CELEC"), "."));
  const figuras = await Promise.all(actual.paneles.map((p) => figura(p, actual.id).catch((e) => { console.error(e); return { nodo: html("figure", { clase: "panel" }, html("h3", {}, p.titulo), html("p", { clase: "vacio" }, "No se pudo cargar este gráfico.")), periodo() {} }; })));
  $("#paneles").replaceChildren(...figuras.flatMap((f, i) => (actual.paneles[i].seccion ? [html("h2", { clase: "corte", id: `s${i}` }, actual.paneles[i].seccion), f.nodo] : [f.nodo])));
  const secciones = actual.paneles.map((p, i) => [p.seccion, i]).filter((x) => x[0]);
  if (secciones.length > 1) $("#indice").replaceChildren(...secciones.map(([n, i]) => html("a", { href: `#s${i}` }, n)));
  const elegir = (rango) => figuras.forEach((f) => f.periodo(rango));
  $("#rango").replaceChildren(control({ claves: ["1A", "3A", "5A", "10A", "TODO"], inicial: "5A", alCambiar: elegir }).nodo);
  elegir({ clave: "5A" });
} catch (e) { fallo($("#paneles"), e); }
