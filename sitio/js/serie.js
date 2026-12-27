// Ficha de una serie: valor, gráfico con filtro de tiempo, estadísticas, datos recientes y series cercanas.
import { empalmeVisible, html, navegador, temporal } from "./grafico.js";
import { $, avisoAtraso, botonEnlace, botonImagen, cambios, canonica, color, conPrecios, consultaDe, datos, descargar, direccionPropia, fallo, fecha, fichaUrl, idDePagina, inicial, lista, NOTA_REAL, pieFuente, serie, valorTexto } from "./marco.js";
import { FRECUENCIAS, admite, cambio, conSigno, cruza, decimales, fechaFin, fechaInicio, nombrePeriodo, numero, resumen, transformar, ultimo } from "./series.js";
import { control, limites, rangoAUrl, rangoDeUrl, recortar } from "./tiempo.js";

const MODOS = { nivel: "Nivel", var_previa: { D: "Variación diaria", S: "Variación semanal", M: "Variación mensual", B: "Variación semestral", T: "Variación trimestral", A: "Variación anual" }, var_anual: "Variación anual", suma12: "Suma de 12 meses", var_suma12: "Variación de la suma de 12 meses", real: "Valores reales", var_real: "Variación anual real" };
const CLAVES = { D: ["1M", "3M", "6M", "EA", "1A", "5A", "TODO"], S: ["3M", "6M", "EA", "1A", "3A", "TODO"], M: ["1A", "3A", "5A", "10A", "TODO"], T: ["1A", "3A", "5A", "10A", "TODO"], B: ["3A", "5A", "10A", "TODO"], A: ["10A", "TODO"] };
const url = new URLSearchParams(location.search), ultimoPrimero = (s) => s.datos.find((d) => d[1] !== null)[0];

try {
  const [{ series: catalogo }, { sectores }] = await Promise.all([datos("catalogo.json"), datos("sectores.json")]);
  const ficha = catalogo.find((s) => s.id === idDePagina());
  if (!ficha) { $("#contenido").replaceChildren(html("p", { clase: "ancho mensaje" }, "Esa serie no existe en el portal. Use el buscador para encontrar otra.")); throw null; }
  const [s] = await conPrecios([await serie(ficha.id)]), r = resumen(s), sector = sectores.find((x) => x.id === s.sector), tono = color(s.sector);
  canonica("serie", s.id); document.title = `${s.nombre} | Data Ecuador`; document.body.style.setProperty("--color", tono);
  $("#migas").replaceChildren(html("a", { href: `sector.html?id=${sector.id}` }, sector.nombre));
  $("h1").textContent = s.nombre;
  const seguir = html("button", { type: "button", clase: "boton claro", onclick: () => pintarSeguir(lista.alternar(s.id)) });
  const pintarSeguir = (si) => { seguir.textContent = si ? "Siguiendo" : "Seguir"; seguir.setAttribute("aria-pressed", String(si)); };
  pintarSeguir(lista.leer().includes(s.id));
  $("#acciones").replaceChildren(seguir, html("a", { clase: "boton claro", href: `explorador.html?s=${s.id}` }, "Comparar"));
  $("#cifra").replaceChildren(html("p", { clase: "cifra" }, numero(r.valor, decimales(s)), s.unidad.startsWith("%") ? html("small", {}, " %") : ""),
    html("div", {}, html("p", { clase: "unidad" }, `${inicial(s.unidad)}. ${inicial(nombrePeriodo(r.periodo, true))} `, avisoAtraso(s)), cambios(s, r.comparaciones)));

  const estado = { modo: admite[url.get("modo")]?.(s) ? url.get("modo") : "nivel", rango: rangoDeUrl(url, CLAVES[s.frecuencia], { D: "1A", S: "1A", M: "5A", T: "5A", B: "TODO", A: "TODO" }[s.frecuencia]) };
  let t = transformar(s, estado.modo);
  const fin = () => fechaFin(ultimo(t.datosT).periodo);
  let pintarEn, compartir;
  function dibujar() {
    const puntos = recortar(t, estado.rango, { datos: t.datosT }), con = puntos.filter((d) => d[1] !== null);
    pintarEn = (caja, alto) => temporal(caja, [{ ...t, unidad: t.unidadT, puntos, color: tono }], { alto: alto ?? Math.max(270, Math.min(430, innerWidth * 0.42)), area: s.tipo !== "saldo" && estado.modo === "nivel", forma: s.tipo === "saldo" && s.frecuencia !== "D" && estado.modo === "nivel" && con.length < 130 ? "barras" : "linea", etiqueta: `${s.nombre}. ${t.unidadT}` });
    pintarEn($("#grafico"));
    const [a, b] = [con[0], con.at(-1)], c = a && b && con.length > 1 && estado.modo === "nivel" && admite.var_previa(s) && !cruza(s, a[0], b[0]) ? cambio(s, b[1], a[1]) : null;
    $("#ventana").replaceChildren(`${inicial(t.unidadT)}. `, a ? `${inicial(nombrePeriodo(a[0]))} a ${nombrePeriodo(b[0])}. ` : "", c ? html("strong", {}, `Cambio en el periodo mostrado: ${conSigno(c.valor, c.unidad === "%" ? 1 : decimales(s))} ${c.unidad}`) : "", empalmeVisible({ ...s, puntos: con }) ? ` Línea vertical: ${s.empalme.texto}.` : "", /real/.test(estado.modo) ? ` ${NOTA_REAL}` : "");
    if (estado.rango.clave) { const [x0, x1] = limites(estado.rango, fin()); ventana(x0, x1); }
    const q = { ...(estado.modo !== "nivel" ? { modo: estado.modo } : {}), ...rangoAUrl(estado.rango) };
    compartir = direccionPropia("serie", s.id, q);
    history.replaceState(null, "", consultaDe(s.id, q));
  }
  const mando = control({ claves: CLAVES[s.frecuencia], inicial: estado.rango, tipo: "SD".includes(s.frecuencia) ? "dia" : "mes", min: fechaInicio(ultimoPrimero(s)), max: fechaFin(r.periodo), alCambiar: (rango) => {
    estado.rango = rango;
    if (!rango.clave) { const [x0, x1] = limites(rango); ventana(x0, x1); }
    dibujar();
  } });
  let ventana = () => {};
  const navegar = () => {
    ventana = navegador($("#navegador"), { ...t, puntos: t.datosT, color: tono }, ([t0, t1]) => { estado.rango = { t0, t1 }; mando.ventana(t0, t1); dibujar(); });
    if (!estado.rango.clave) ventana(...limites(estado.rango));
  };
  $("#rango").replaceChildren(mando.nodo);
  const modos = Object.keys(MODOS).filter((m) => admite[m](s) && !(m === "var_anual" && s.frecuencia === "A"));
  $("#modo").replaceChildren(...modos.map((m) => html("button", { type: "button", value: m, "aria-pressed": String(m === estado.modo), onclick: (ev) => {
    estado.modo = m; t = transformar(s, m); document.querySelectorAll("#modo button").forEach((b) => b.setAttribute("aria-pressed", String(b === ev.currentTarget))); navegar(); dibujar();
  } }, typeof MODOS[m] === "string" ? MODOS[m] : MODOS[m][s.frecuencia])));
  navegar(); dibujar();

  // Estadísticas: siempre sobre el nivel publicado, con la fecha de cada extremo.
  const con = s.datos.filter((d) => d[1] !== null), propios = con.filter((d) => !s.empalme || d[0] >= s.empalme.desde), extremo = (d, f) => d.reduce((a, b) => (f(b[1], a[1]) ? b : a)), corte = limites({ clave: "1A" }, fechaFin(r.periodo))[0];
  const anio = propios.filter((d) => fechaFin(d[0]) >= corte), fila = (n, d) => [n, `${valorTexto(s, d[1])}`, nombrePeriodo(d[0])], max = (a, b) => a > b, min = (a, b) => a < b;
  const filas = [["Último dato", valorTexto(s, r.valor), nombrePeriodo(r.periodo)], ...r.comparaciones.map((c) => { const v = s.datos.find((d) => d[0] === c.periodo); return fila(c.anual ? "Un año antes" : "Dato anterior", v); }),
    ...(anio.length > 3 ? [fila("Máximo en 12 meses", extremo(anio, max)), fila("Mínimo en 12 meses", extremo(anio, min))] : []), fila(s.empalme ? `Máximo desde ${s.empalme.desde.slice(0, 4)}` : "Máximo de la serie", extremo(propios, max)), fila(s.empalme ? `Mínimo desde ${s.empalme.desde.slice(0, 4)}` : "Mínimo de la serie", extremo(propios, min))];
  $("#cifras").replaceChildren(...filas.map(([n, v, p]) => html("div", {}, html("dt", {}, n), html("dd", {}, html("strong", {}, v), html("span", {}, p)))));
  const dato = (n, ...v) => html("div", {}, html("dt", {}, n), html("dd", {}, ...v));
  $("#origen").replaceChildren(dato("Fuente", html("a", { href: s.fuente_url }, s.fuente)), dato("Cuadro", s.cuadro), dato("Frecuencia", inicial(FRECUENCIAS[s.frecuencia])), dato("Cobertura", `${nombrePeriodo(con[0][0])} a ${nombrePeriodo(r.periodo)}, ${numero(con.length, 0)} datos`),
    dato("Actualizado", fecha(s.actualizado)), dato("Última consulta", fecha(s.consultado)), ...(s.proximo ? [dato("Próximo dato previsto", `${fecha(s.proximo.fecha)}, con ${nombrePeriodo(s.proximo.periodo, true)}`)] : []), ...(s.nota ? [dato("Nota", s.nota)] : []));

  // Últimos datos con sus variaciones.
  const [vp, va] = ["var_previa", "var_anual"].map((m) => transformar(s, m)?.datosT ?? s.datos.map(([p]) => [p, null])), cuantos = 12, idx = s.datos.map((_, i) => i).filter((i) => s.datos[i][1] !== null).slice(-cuantos).reverse(), signo = (v) => (v === null ? "" : conSigno(v, s.tipo === "nivel" || s.tipo === "indice" ? 1 : decimales(s))), u = s.tipo === "nivel" || s.tipo === "indice" ? "%" : s.dif;
  $("#recientes").replaceChildren(html("div", { clase: "tabla libre" }, html("table", {}, html("thead", {}, html("tr", {}, html("th", { scope: "col" }, "Periodo"), html("th", { scope: "col", clase: "num" }, "Valor"), admite.var_previa(s) ? html("th", { scope: "col", clase: "num" }, `Variación (${u})`) : null, s.frecuencia === "A" ? null : html("th", { scope: "col", clase: "num" }, `Un año (${u})`))),
    html("tbody", {}, ...idx.map((i) => html("tr", {}, html("th", { scope: "row" }, nombrePeriodo(s.datos[i][0])), html("td", { clase: "num" }, numero(s.datos[i][1], decimales(s))), admite.var_previa(s) ? html("td", { clase: "num" }, signo(vp[i][1])) : null, s.frecuencia === "A" ? null : html("td", { clase: "num" }, signo(va[i][1])))))))) ;
  $("#csv").onclick = () => descargar("csv", [s], `data-ecuador-${s.id}`);
  $(".descargas").append(botonImagen(() => {
    const puntos = recortar(t, estado.rango, { datos: t.datosT }).filter((d) => d[1] !== null), e = empalmeVisible({ ...s, puntos });
    return { titulo: s.nombre, unidad: `${inicial(t.unidadT)}.`, vigencia: puntos.length ? `${inicial(nombrePeriodo(puntos[0][0]))} a ${nombrePeriodo(puntos.at(-1)[0])}.${e ? ` Línea vertical: ${e.texto}.` : ""}` : "", pie: pieFuente([/real/.test(estado.modo) ? { ...s, nota: `${s.nota} ${NOTA_REAL}`.trim() } : s]), dibujar: (caja) => pintarEn(caja, 400), archivo: `data-ecuador-${s.id}` };
  }, "boton claro"), botonEnlace(() => compartir, "boton claro"));
  $("#xlsx").onclick = () => descargar("xlsx", [s], `data-ecuador-${s.id}`);

  // Series del mismo cuadro o panel, primero las que comparten gráfico.
  const vecinas = [...new Set([...sector.paneles.filter((p) => p.series.includes(s.id)).flatMap((p) => p.series), ...catalogo.filter((x) => x.sector === s.sector && x.cuadro === s.cuadro).map((x) => x.id), ...sector.paneles.flatMap((p) => p.series)])].filter((i) => i !== s.id).slice(0, 8);
  $("#cercanas").replaceChildren(...vecinas.map((i) => catalogo.find((x) => x.id === i)).filter(Boolean).map((x) => { const v = ultimo(x.ultimos); return html("li", {}, html("a", { href: fichaUrl(x.id) }, x.nombre), html("span", {}, html("strong", {}, valorTexto(x, v.valor)), ` ${nombrePeriodo(v.periodo)}`)); }));
} catch (e) { if (e) fallo($("#grafico"), e); }
