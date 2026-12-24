import { html } from "./grafico.js";
import { $, color, datos, fallo, figura } from "./marco.js";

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
  $("#paneles").replaceChildren(...figuras.map((f) => f.nodo));
  const botones = [...document.querySelectorAll("#rango button")];
  const elegir = (anios) => { botones.forEach((b) => b.setAttribute("aria-pressed", String(+b.value === anios))); figuras.forEach((f) => f.periodo(anios)); };
  botones.forEach((b) => b.addEventListener("click", () => elegir(+b.value)));
  elegir(10);
} catch (e) { fallo($("#paneles"), e); }
