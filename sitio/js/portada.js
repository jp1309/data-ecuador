import { conVacios, empalmeVisible, html, temporal } from "./grafico.js";
import { $, avisoAtraso, cambios, color, datos, fallo, fecha, fichaUrl, inicial, lineaCambio, lista, serie, valorTexto, vigencia } from "./marco.js";
import { decimales, fechaFin, fechaInicio, nombrePeriodo, numero, resumen, transformar, ultimo } from "./series.js";
import { pintarNovedades } from "./novedades.js";
import { control, rangoAUrl, rangoDeUrl, recortar } from "./tiempo.js";

const graficos = [];
function indicador({ titulo, serie: s, apoyo }) {
  if (!s) return html("article", { clase: "indicador" }, html("h3", {}, titulo), html("p", { clase: "vacio" }, "La fuente no entregó este dato todavía."));
  const r = resumen(s), caja = html("div", { clase: "grafico" });
  const otra = apoyo?.modo === "suma12" ? { ...transformar({ ...s, flujo: true }, "suma12"), id: s.id } : apoyo?.serie, u = otra && ultimo(otra.datosT ?? otra.datos);
  const nota = html("span"), validos = [s.desde, r.periodo];
  // La portada trae los años recientes; la historia completa se pide solo si el periodo elegido la necesita.
  graficos.push({ id: s.id, alcanza: (rango) => rango.clave !== "TODO" && (rango.clave || rango.desde >= s.datos[0][0].slice(0, 10) || s.datos[0][0] === s.desde), dibujar: (rango, completa) => {
    const puntos = recortar(completa ?? s, rango);
    nota.textContent = (conVacios({ ...s, puntos }) ? "Línea de puntos: sin dato en la fuente. " : "") + (empalmeVisible({ ...s, puntos }) ? `Línea vertical: cambio de metodología en ${s.empalme.desde.slice(0, 4)}. ` : "");
    temporal(caja, [{ ...s, puntos, color: color(s.sector) }], { vacio: `Sin datos en el periodo elegido. Esta serie va de ${validos.map((p) => nombrePeriodo(p)).join(" a ")}.`, mini: true, alto: 104, forma: s.tipo === "saldo" || /^pib-|resultado/.test(s.id) ? "barras" : "linea", etiqueta: `${s.nombre}, ${s.unidad}. Use las flechas para recorrer los datos.` });
  } });
  return html("article", { clase: "indicador", style: `--color:${color(s.sector)}` },
    html("h3", {}, html("a", { href: fichaUrl(s.id) }, titulo)), html("p", { clase: "unidad" }, `${inicial(s.unidad)}.`), vigencia([s]),
    html("p", { clase: "cifra" }, numero(r.valor, decimales(s)), s.unidad.startsWith("%") ? html("small", {}, " %") : ""),
    cambios(s, r.comparaciones),
    html("p", { clase: "apoyo" }, u ? [html("a", { href: fichaUrl(otra.id) + (apoyo.modo ? `&modo=${apoyo.modo}` : "") }, apoyo.titulo), `, ${nombrePeriodo(u.periodo)}: `, html("strong", {}, numero(u.valor, Math.abs(u.valor) >= 1000 ? 0 : decimales(otra)) + (otra.unidad.startsWith("%") ? " %" : ""))] : ""),
    caja, html("p", { clase: "pie" }, `Fuente: ${s.fuente}. Actualizado: ${fecha(s.actualizado)}. `, nota, avisoAtraso(s)));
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
  const [portada, sectores, estado, catalogo, { novedades }] = await Promise.all(["portada.json", "sectores.json", "estado.json", "catalogo.json", "novedades.json"].map(datos));
  $("#cinta").replaceChildren(...portada.cinta.map(enCinta));
  $("#indicadores").replaceChildren(...portada.grupos.map((g) => html("section", { clase: "grupo" }, html("h2", {}, g.nombre), html("div", { clase: "indicadores" }, ...g.indicadores.map(indicador)))));
  const todas = portada.grupos.flatMap((g) => g.indicadores.map((i) => i.serie)).filter(Boolean), aviso = html("p", { clase: "unidad aviso-periodo", role: "status" });
  const CLAVES = ["3M", "6M", "1A", "3A", "5A", "TODO"], deEnlace = rangoDeUrl(new URLSearchParams(location.search), CLAVES, "3A");
  let turno = 0;
  const elegir = async (rango) => {
    const mio = ++turno, q = new URLSearchParams(rango.clave === "3A" ? {} : rangoAUrl(rango)).toString();
    history.replaceState(null, "", q ? `?${q}` : location.pathname);
    try {
      const completas = await Promise.all(graficos.map((g) => (g.alcanza(rango) ? null : serie(g.id))));
      if (mio !== turno) return; // ya se eligió otro periodo
      graficos.forEach((g, i) => g.dibujar(rango, completas[i]));
      aviso.textContent = ["3M", "6M", "1A", "3A"].includes(rango.clave) ? "Los indicadores trimestrales muestran al menos cuatro trimestres y los anuales, cinco años." : "";
    } catch (e) { console.error(e); if (mio === turno) aviso.textContent = "No se pudo cargar la historia completa. Intente de nuevo."; }
  };
  $("#rango").replaceChildren(html("span", { clase: "rotulo" }, "Periodo de los gráficos"), control({ claves: CLAVES, inicial: deEnlace, fechas: "emergente", alCambiar: elegir,
    min: Math.min(...todas.map((s) => fechaInicio(s.desde))), max: Math.max(...todas.map((s) => fechaFin(ultimo(s.datos).periodo))) }).nodo, aviso);
  await elegir(deEnlace);
  $("#sectores").replaceChildren(...sectores.sectores.map((s) => html("li", {}, html("a", { href: `sector.html?id=${s.id}`, style: `--color:${color(s.id)}` }, html("strong", {}, s.nombre), html("span", {}, s.descripcion)))));
  const atrasadas = catalogo.series.filter((s) => s.atraso).length, mal = estado.fuentes.filter((f) => f.estado !== "ok");
  $("#pulso").replaceChildren(html("span", {}, "Última consulta: ", html("strong", {}, fecha(estado.generado))),
    html("span", {}, html("strong", {}, String(catalogo.series.length)), " series publicadas"),
    html("span", {}, html("a", { href: "calendario.html#atrasos" }, atrasadas ? `${atrasadas} con dato atrasado` : "Ninguna con dato atrasado")),
    ...(mal.length ? [html("span", {}, html("a", { href: "metodologia.html#estado" }, `${mal.length} fuente${mal.length > 1 ? "s" : ""} con problemas en la última consulta`))] : []));
  pintarNovedades($("#novedades"), novedades, catalogo.series, sectores.sectores, 6);
  await miLista();
} catch (e) { fallo($("#indicadores"), e); }
