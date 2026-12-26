import { html } from "./grafico.js";
import { $, color, datos, fallo, figura } from "./marco.js";
import { fechaFin, fechaInicio, ultimo } from "./series.js";
import { control, rangoAUrl, rangoDeUrl } from "./tiempo.js";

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
  const { series: catalogo } = await datos("catalogo.json"), usadas = catalogo.filter((s) => actual.paneles.some((p) => p.series.includes(s.id)));
  const figuras = actual.paneles.map((p) => figura(p, actual.id, catalogo)), grupos = [];
  actual.paneles.forEach((p, i) => { if (p.seccion || !grupos.length) grupos.push([p.seccion, []]); grupos.at(-1)[1].push(figuras[i].nodo); });
  // Un gráfico a todo el ancho no debe dejar un hueco a su izquierda: si cae a media fila, sube antes el siguiente angosto.
  for (const g of grupos) {
    const cola = [...g[1]], orden = []; let media = false;
    while (cola.length) {
      const ancha = (n) => n.classList.contains("ancha"), j = media && ancha(cola[0]) ? cola.findIndex((n) => !ancha(n)) : 0, [n] = cola.splice(Math.max(0, j), 1);
      orden.push(n); media = ancha(n) ? false : !media;
    }
    if (media) orden.at(-1).classList.add("ancha"); // el último, sin vecino, ocupa toda la fila
    g[1] = orden;
  }
  $("#paneles").replaceChildren(...grupos.flatMap(([n, nodos], i) => [n ? html("h2", { clase: "corte", id: `s${i}` }, n) : null, html("div", { clase: "paneles" }, ...nodos)].filter(Boolean)));
  if (grupos.length > 1) $("#indice").replaceChildren(...grupos.map(([n], i) => html("a", { href: `#s${i}` }, n)));
  // Una sola ventana para toda la página: termina en el dato más reciente del sector.
  const T = Math.max(...usadas.map((s) => fechaFin(ultimo(s.ultimos).periodo))), T0 = Math.min(...usadas.map((s) => fechaInicio(s.desde)));
  const CLAVES = ["3M", "6M", "1A", "3A", "5A", "10A", "TODO"], inicial = rangoDeUrl(new URLSearchParams(location.search), CLAVES, "5A");
  const elegir = (rango) => {
    history.replaceState(null, "", `?${new URLSearchParams({ id: actual.id, ...(rango.clave === "5A" ? {} : rangoAUrl(rango)) })}${location.hash}`); // el enlace guarda el periodo
    figuras.forEach((f) => f.periodo(rango, T));
  };
  $("#rango").replaceChildren(control({ claves: CLAVES, inicial, min: T0, max: T, alCambiar: elegir }).nodo);
  elegir(inicial);
  // Un enlace a un gráfico: el navegador no lo encontró al abrir porque todavía no existía.
  const destino = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (destino) {
    const ir = () => destino.scrollIntoView({ block: "start", behavior: "instant" }), o = new ResizeObserver(ir), fin = () => o.disconnect();
    ir(); o.observe($("#paneles")); setTimeout(fin, 4000); ["wheel", "touchstart", "keydown", "pointerdown"].forEach((e) => addEventListener(e, fin, { once: true, passive: true }));
  }
} catch (e) { fallo($("#paneles"), e); }
