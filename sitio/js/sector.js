import { html } from "./grafico.js";
import { $, canonica, color, consultaDe, datos, fallo, fichaUrl, figura, idDePagina, valorTexto } from "./marco.js";
import { fechaFin, fechaInicio, nombrePeriodo, ultimo } from "./series.js";
import { control, rangoAUrl, rangoDeUrl } from "./tiempo.js";

const FRANJA = { actividad: "#174f86", precios: "#97380c", empleo: "#045c4b", externo: "#4730a8", petroleo: "#6d4900", fiscal: "#862852", dinero: "#0b5a18", riesgo: "#932024" };
try {
  const { sectores } = await datos("sectores.json");
  const actual = sectores.find((s) => s.id === idDePagina()) ?? sectores[0];
  document.title = `${actual.nombre} | Data Ecuador`;
  document.body.style.setProperty("--color", color(actual.id));
  document.body.style.setProperty("--color-franja", FRANJA[actual.id]);
  canonica("sector", actual.id);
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
  // Las secciones se pliegan. En celular solo abre la primera, o la que contiene el gráfico del enlace.
  const pedido = location.hash ? decodeURIComponent(location.hash.slice(1)) : "", angosto = matchMedia("(max-width: 700px)").matches;
  const abre = (i, nodos) => !angosto || (pedido && (pedido === `s${i}` || grupos.some((g) => g[1].some((x) => x.id === pedido))) ? pedido === `s${i}` || nodos.some((x) => x.id === pedido) : i === 0);
  $("#paneles").replaceChildren(...grupos.map(([n, nodos], i) => (n ? html("details", { clase: "tramo", id: `s${i}`, open: abre(i, nodos) }, html("summary", {}, html("h2", { clase: "corte" }, n), html("span", {}, `${nodos.length} ${nodos.length === 1 ? "gráfico" : "gráficos"}`)), html("div", { clase: "paneles" }, ...nodos)) : html("div", { clase: "paneles" }, ...nodos))));
  addEventListener("beforeprint", () => document.querySelectorAll(".tramo").forEach((d) => (d.open = true)));
  const otras = catalogo.filter((s) => s.sector === actual.id && !usadas.includes(s));
  if (grupos.length > 1) $("#indice").replaceChildren(...grupos.map(([n], i) => html("a", { href: `#s${i}`, onclick: () => (document.getElementById(`s${i}`).open = true) }, n)), ...(otras.length ? [html("a", { href: "#mas" }, "Más series")] : []));
  if (otras.length) {
    const fila = (s) => { const u = ultimo(s.ultimos); return html("li", {}, html("a", { href: fichaUrl(s.id) }, s.nombre), html("span", {}, html("strong", {}, valorTexto(s, u.valor)), html("small", {}, `${nombrePeriodo(u.periodo)}, ${s.unidad}`))); };
    const visibles = otras.length <= 10 ? otras.length : 8, resto = otras.slice(visibles);
    $("#mas").replaceChildren(html("h2", { clase: "corte" }, "Más series"), html("p", { clase: "unidad" }, `${otras.length} series de este sector que no tienen gráfico en esta página. Cada una abre su ficha, con gráfico, historia y descargas.`),
      html("ul", { clase: "mas" }, ...otras.slice(0, visibles).map(fila)), ...(resto.length ? [html("details", {}, html("summary", {}, `Ver las ${resto.length} restantes`), html("ul", { clase: "mas" }, ...resto.map(fila)))] : []));
  }
  // Una sola ventana para toda la página: termina en el dato más reciente del sector.
  const T = Math.max(...usadas.map((s) => fechaFin(ultimo(s.ultimos).periodo))), T0 = Math.min(...usadas.map((s) => fechaInicio(s.desde)));
  const CLAVES = ["3M", "6M", "1A", "3A", "5A", "10A", "TODO"], inicial = rangoDeUrl(new URLSearchParams(location.search), CLAVES, "5A");
  const elegir = (rango) => {
    history.replaceState(null, "", `${consultaDe(actual.id, rango.clave === "5A" ? {} : rangoAUrl(rango))}${location.hash}`); // el enlace guarda el periodo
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
