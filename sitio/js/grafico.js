// Gráficos SVG: líneas, barras con signo y comparación horizontal. Se redibujan al cambiar de ancho.
import { cruza, decimales, fechaFin, fechaInicio, nombrePeriodo, numero, posicion, ultimo } from "./series.js";

const NS = "http://www.w3.org/2000/svg";
const nodo = (n, a = {}, t) => {
  const e = document.createElementNS(NS, n);
  for (const k in a) if (a[k] !== undefined) e.setAttribute(k, a[k]);
  if (t !== undefined) e.textContent = t;
  return e;
};
export const html = (n, a = {}, ...hijos) => {
  const e = document.createElement(n);
  for (const k in a) {
    if (a[k] === undefined || a[k] === null || a[k] === false) continue;
    if (k === "clase") e.className = a[k];
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), a[k]);
    else e.setAttribute(k, a[k] === true ? "" : a[k]);
  }
  e.append(...hijos.flat().filter((h) => h !== null && h !== undefined && h !== false));
  return e;
};

export function marcas(min, max, cuantas) {
  const bruto = (max - min) / cuantas, base = 10 ** Math.floor(Math.log10(bruto));
  const paso = [1, 2, 2.5, 5, 10].map((m) => m * base).find((p) => p >= bruto * 0.999);
  const lista = [];
  for (let v = Math.ceil(min / paso - 1e-9) * paso; v <= max + paso * 1e-9; v += paso) lista.push(Math.abs(v) < paso * 1e-9 ? 0 : v);
  const d = Math.max(0, -Math.floor(Math.log10(paso) + 1e-9)) + (String(paso / base).includes(".") && paso < 10 ? 1 : 0);
  return { lista, paso, decimales: Math.min(d, 3) };
}
function dominio(valores, conCero) {
  let a = Math.min(...valores), b = Math.max(...valores);
  if (conCero) { a = Math.min(a, 0); b = Math.max(b, 0); }
  if (a === b) { a -= Math.abs(a) * 0.05 || 1; b += Math.abs(b) * 0.05 || 1; }
  const m = (b - a) * 0.06;
  return [conCero && a === 0 ? 0 : a - m, conCero && b === 0 ? 0 : b + m];
}
/** Años que caben en el eje sin encimarse. */
function marcasTiempo(t0, t1, ancho, anual) {
  const a0 = new Date(t0).getUTCFullYear(), a1 = new Date(t1).getUTCFullYear();
  const caben = Math.max(2, Math.floor(ancho / 52)), anios = a1 - a0 + 1;
  if ((t1 - t0) / 864e5 < 75) {
    const dias = (t1 - t0) / 864e5, paso = Math.max(1, Math.ceil(dias / Math.max(2, Math.floor(ancho / 62)))), r = [];
    for (let d = Math.ceil(t0 / 864e5); d * 864e5 <= t1; d += paso) r.push([d * 864e5, nombrePeriodo(new Date(d * 864e5).toISOString().slice(0, 10)).slice(0, -5)]);
    return r;
  }
  if ((t1 - t0) / 864e5 < 800) {
    const meses = Math.ceil((t1 - t0) / 2.63e9), paso = [1, 2, 3, 4, 6, 12].find((p) => meses / p <= Math.max(2, Math.floor(ancho / 66))) ?? 12, r = [];
    for (let m = 0; m <= meses + 1; m++) {
      const d = Date.UTC(a0, new Date(t0).getUTCMonth() + m, 1), f = new Date(d);
      if (f.getUTCMonth() % paso === 0 && d >= t0 - 864e5 && d <= t1) r.push([d, nombrePeriodo(f.toISOString().slice(0, 7))]);
    }
    return r;
  }
  const paso = [1, 2, 5, 10, 20].find((p) => anios / p <= caben) ?? 20, r = [];
  for (let a = Math.ceil(a0 / paso) * paso; a <= a1; a += paso) { const d = Date.UTC(a, anual ? 6 : 0, 1); if (d >= t0 - 864e5 * 40 && d <= t1) r.push([Math.max(d, t0), String(a)]); }
  return r;
}

const SALTO = { B: 200 * 864e5, D: 12 * 864e5, S: 16 * 864e5, M: 45 * 864e5, T: 135 * 864e5, A: 550 * 864e5 };
/** Parte la serie donde falta un dato: la línea nunca une periodos separados por un vacío. */
const finDeMes = (x) => new Date(x + 864e5).getUTCDate() === 1;
function tramos(s) {
  const r = []; let t = [], previa = null;
  for (const [p, v] of s.puntos) {
    const x = posicion(p);
    const ant = (t.length ? t : r.at(-1))?.at(-1)[2], cambia = v !== null && ant !== undefined && cruza(s, p, ant);
    const cierres = s.frecuencia === "S" && previa !== null && x - previa <= 31 * 864e5 && finDeMes(x) && finDeMes(previa); // historia con cierres de mes
    if (v === null || cambia || previa !== null && x - previa > SALTO[s.frecuencia] && !cierres) { if (t.length) r.push(t); t = []; }
    if (v !== null) { t.cambia ||= cambia; t.push([x, v, p]); previa = x; }
  }
  if (t.length) r.push(t);
  return r;
}

/** ¿Hay periodos sin dato dentro de lo que se ve? */
export const conVacios = (s) => tramos(s).slice(1).some((t) => !t.cambia);
/** Cambio de metodología dentro de lo que se ve: { desde, texto } o null. */
export const empalmeVisible = (s) => { const con = s.puntos.filter((d) => d[1] !== null); return con.length && cruza(s, con[0][0], con.at(-1)[0]) ? s.empalme : null; };

let globo;
function mostrarGlobo(filas, titulo, cx, cy) {
  globo ??= document.body.appendChild(html("div", { clase: "globo", role: "status" }));
  globo.replaceChildren(html("p", { clase: "globo-titulo" }, titulo), ...filas.map(([color, nombre, valor]) =>
    html("p", {}, html("i", { style: `background:${color}` }), html("strong", {}, valor), html("span", {}, nombre))));
  globo.hidden = false;
  const r = globo.getBoundingClientRect();
  const izquierda = cx + 14 + r.width > innerWidth - 8 ? cx - r.width - 14 : cx + 14;
  globo.style.transform = `translate(${Math.max(8, Math.min(izquierda, innerWidth - r.width - 8))}px,${Math.max(8, Math.min(cy - r.height / 2, innerHeight - r.height - 8))}px)`;
}
const ocultarGlobo = () => { if (globo) globo.hidden = true; };
addEventListener("scroll", ocultarGlobo, { passive: true });

/**
 * series: [{ nombre, corto, frecuencia, unidad, puntos: [[periodo, valor]], color }]
 * op: { forma: "linea" | "barras", mini, alto, etiqueta }
 */
export function temporal(caja, series, op = {}) {
  const dibujar = () => {
    const W = Math.floor(caja.clientWidth);
    if (!W) return;
    const H = op.alto ?? altura(W);
    const con = series.filter((s) => ultimo(s.puntos));
    if (!con.length) { caja.replaceChildren(html("p", { clase: "vacio" }, op.vacio ?? "Sin datos en el periodo elegido.")); return; }
    const barras = op.forma === "barras", varias = con.length > 1, etiquetar = varias && con.length <= 5 && W >= 460 && !op.mini;
    const valores = con.flatMap((s) => s.puntos.map((d) => d[1]).filter((v) => v !== null));
    const [y0, y1] = dominio(valores, barras);
    const ejeY = marcas(y0, y1, op.mini ? 2 : H < 240 ? 4 : 5);
    const anchoY = op.mini ? 0 : Math.max(...ejeY.lista.map((v) => numero(v, ejeY.decimales).length)) * 6.9 + 10;
    const derecha = op.mini ? 6 : etiquetar ? Math.min(W * 0.34, 185, Math.max(...con.map((s) => s.corto.length)) * 7 + 14) : 12;
    const M = { t: op.mini ? 8 : 12, r: derecha, b: op.mini ? 16 : 24, l: op.mini ? 2 : anchoY };
    const extremos = con.flatMap((s) => { const v = s.puntos.filter((d) => d[1] !== null); return [v[0][0], v.at(-1)[0]]; });
    let t0 = Math.min(...extremos.map(barras ? fechaInicio : posicion)), t1 = Math.max(...extremos.map(barras ? fechaFin : posicion));
    if (t0 === t1) { t0 -= 864e5 * 30; t1 += 864e5 * 30; }
    const X = (t) => M.l + ((t - t0) / (t1 - t0)) * (W - M.l - M.r), Y = (v) => H - M.b - ((v - y0) / (y1 - y0)) * (H - M.t - M.b);
    const svg = nodo("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img", tabindex: 0, "aria-label": op.etiqueta ?? con.map((s) => s.nombre).join(", ") });

    if (!op.mini) for (const v of ejeY.lista) {
      svg.append(nodo("line", { x1: M.l, x2: W - M.r, y1: Y(v), y2: Y(v), class: "rejilla" }),
        nodo("text", { x: M.l - 8, y: Y(v) + 4, class: "eje", "text-anchor": "end" }, numero(v, ejeY.decimales)));
    }
    if (op.mini) {
      const orden = [...extremos].sort((x, y) => fechaFin(x) - fechaFin(y)), a = nombrePeriodo(orden[0]), b = nombrePeriodo(orden.at(-1)); // primer y último dato a la vista
      svg.append(nodo("text", { x: M.l, y: H - 2, class: "eje" }, a), nodo("text", { x: W - M.r, y: H - 2, class: "eje", "text-anchor": "end" }, b === a ? "" : b));
    }
    let previa = null;
    // Pocos meses, trimestres o años: una marca por periodo, bajo su dato. Con fechas intermedias parecerían datos diarios.
    const propios = [...new Set(con.flatMap((s) => s.puntos.filter((d) => d[1] !== null).map((d) => d[0])))].sort((a, b) => posicion(a) - posicion(b));
    const porPeriodo = propios.length <= 8 && propios.every((p) => p.length === propios[0].length && p.length < 10), paso = Math.max(1, Math.ceil(propios.length * 66 / (W - M.l - M.r)));
    const marcasX = op.mini ? [] : porPeriodo ? propios.filter((_, i) => (propios.length - 1 - i) % paso === 0).map((p) => [posicion(p), nombrePeriodo(p)]) : marcasTiempo(t0, t1, W - M.l - M.r, series.every((s) => s.frecuencia === "A"));
    for (const [t, texto] of marcasX) {
      const x = X(t);
      const ancla = x < M.l + 14 ? "start" : x > W - M.r - 14 ? "end" : "middle", largo = texto.length * 6.4, inicio = ancla === "start" ? x : ancla === "end" ? x - largo : x - largo / 2;
      if (previa !== null && inicio < previa + 6) continue;
      previa = inicio + largo;
      svg.append(nodo("text", { x, y: H - 6, class: "eje", "text-anchor": ancla }, texto));
    }
    if (y0 < 0 && y1 > 0 || barras) svg.append(nodo("line", { x1: M.l, x2: W - M.r, y1: Y(0), y2: Y(0), class: "cero" }));

    for (const t of new Set(con.map(empalmeVisible).filter(Boolean).map((e) => fechaInicio(e.desde)))) svg.append(nodo("line", { x1: X(t), x2: X(t), y1: M.t, y2: H - M.b, class: "empalme" }));

    if (barras) {
      const s = con[0], n = Math.max(1, Math.round((t1 - t0) / { M: 2.6298e9, T: 7.889e9, A: 3.1557e10, B: 1.5779e10, S: 6.048e8 }[s.frecuencia]));
      const hueco = (W - M.l - M.r) / n, ancho = Math.max(1, Math.min(24, hueco - (hueco > 4 ? 2 : hueco > 2 ? 0.75 : 0)));
      for (const [p, v] of s.puntos) {
        if (v === null) continue;
        const x = X(posicion(p)) - ancho / 2, h = Math.abs(Y(v) - Y(0)), r = Math.min(3, ancho / 3, h);
        const y = v >= 0 ? Y(v) : Y(0);
        const d = v >= 0 ? `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + ancho - r}Q${x + ancho},${y} ${x + ancho},${y + r}V${y + h}Z`
          : `M${x},${y}V${y + h - r}Q${x},${y + h} ${x + r},${y + h}H${x + ancho - r}Q${x + ancho},${y + h} ${x + ancho},${y + h - r}V${y}Z`;
        svg.append(nodo("path", { d, fill: s.color, class: v < 0 ? "barra negativa" : "barra", "data-p": p }));
      }
    } else for (const s of con) {
      const partes = tramos(s);
      const piso = y0 < 0 && y1 > 0 ? Y(0) : H - M.b;
      if (op.area) for (const t of partes) if (t.length > 1) svg.append(nodo("path", { d: `M${X(t[0][0]).toFixed(1)},${piso}L${t.map(([x, v]) => `${X(x).toFixed(1)},${Y(v).toFixed(1)}`).join("L")}L${X(t.at(-1)[0]).toFixed(1)},${piso}Z`, fill: s.color, class: "area" }));
      svg.append(nodo("path", { d: partes.map((t) => "M" + t.map(([x, v]) => `${X(x).toFixed(1)},${Y(v).toFixed(1)}`).join("L")).join(""), fill: "none", stroke: s.color, class: op.mini ? "linea mini" : "linea" }));
      // Un vacío no se rellena: se une con puntos para seguir la serie, y la clave aclara que ahí no hay dato.
      if (partes.length > 1) svg.append(nodo("path", { d: partes.slice(1).map((t, i) => { if (t.cambia) return ""; const [a, b] = [partes[i].at(-1), t[0]]; return `M${X(a[0]).toFixed(1)},${Y(a[1]).toFixed(1)}L${X(b[0]).toFixed(1)},${Y(b[1]).toFixed(1)}`; }).join(""), fill: "none", stroke: s.color, class: "puente" }));
      for (const t of partes) if (t.length === 1) svg.append(nodo("circle", { cx: X(t[0][0]), cy: Y(t[0][1]), r: 1.8, fill: s.color }));
      const [x, v] = partes.at(-1).at(-1);
      svg.append(nodo("circle", { cx: X(x), cy: Y(v), r: op.mini ? 3.5 : 4, fill: s.color, class: "punto" }));
    }
    if (etiquetar) {
      const e = con.map((s) => { const u = ultimo(s.puntos); return { s, x: X(posicion(u.periodo)), y: Y(u.valor) }; }).sort((a, b) => a.y - b.y);
      for (let i = 1; i < e.length; i++) e[i].ty = Math.max(e[i].y, (e[i - 1].ty ?? e[i - 1].y) + 16);
      const sobra = Math.max(0, (e.at(-1).ty ?? e.at(-1).y) - (H - M.b));
      for (const x of e) {
        const y = (x.ty ?? x.y) - sobra;
        if (Math.abs(y - x.y) > 5) svg.append(nodo("path", { d: `M${x.x + 6},${x.y}L${W - M.r + 8},${y}`, stroke: x.s.color, class: "guia" }));
        svg.append(nodo("text", { x: W - M.r + 11, y: y + 4, class: "directa" }, x.s.corto.length * 7 + 14 > M.r + 7 ? x.s.corto.slice(0, Math.floor((M.r - 14) / 7) - 1).trimEnd() + "…" : x.s.corto));
      }
    }
    const cruz = nodo("line", { y1: M.t, y2: H - M.b, class: "cruz", visibility: "hidden" }), aros = con.map((s) => nodo("circle", { r: 4.5, fill: s.color, class: "punto", visibility: "hidden" }));
    svg.append(cruz, ...(barras ? [] : aros));

    const fechas = [...new Map(con.flatMap((s) => s.puntos.filter((d) => d[1] !== null).map((d) => [posicion(d[0]), d[0]])))].sort((a, b) => a[0] - b[0]);
    let activo = fechas.length - 1;
    const marcar = (i, cx, cy) => {
      activo = Math.max(0, Math.min(fechas.length - 1, i));
      const [t, p] = fechas[activo], filas = [];
      cruz.setAttribute("x1", X(t)); cruz.setAttribute("x2", X(t)); cruz.setAttribute("visibility", barras ? "hidden" : "visible");
      svg.querySelectorAll(".barra").forEach((b) => b.classList.toggle("tenue", b.dataset.p !== p));
      con.forEach((s, k) => {
        const d = s.puntos.find((x) => x[1] !== null && (x[0] === p || (x[0].length !== p.length && fechaInicio(x[0]) <= t && fechaFin(x[0]) >= t)));
        aros[k].setAttribute("visibility", d ? "visible" : "hidden");
        if (!d) return;
        aros[k].setAttribute("cx", X(posicion(d[0]))); aros[k].setAttribute("cy", Y(d[1]));
        filas.push([s.color, varias ? s.corto + (d[0] !== p ? ` (${nombrePeriodo(d[0])})` : "") : s.unidad, numero(d[1], decimales(s))]);
      });
      const r = svg.getBoundingClientRect();
      mostrarGlobo(filas, nombrePeriodo(p, true), cx ?? r.left + X(t), cy ?? r.top + r.height / 2);
    };
    const quitar = () => { ocultarGlobo(); cruz.setAttribute("visibility", "hidden"); aros.forEach((a) => a.setAttribute("visibility", "hidden")); svg.querySelectorAll(".tenue").forEach((b) => b.classList.remove("tenue")); };
    const mover = (ev) => {
      const x = ((ev.clientX - svg.getBoundingClientRect().left) / svg.getBoundingClientRect().width) * W;
      const t = t0 + ((x - M.l) / (W - M.l - M.r)) * (t1 - t0);
      let a = 0, b = fechas.length - 1;
      while (b - a > 1) { const m = (a + b) >> 1; fechas[m][0] < t ? (a = m) : (b = m); }
      marcar(Math.abs(fechas[a][0] - t) <= Math.abs(fechas[b][0] - t) ? a : b, ev.clientX, ev.clientY);
    };
    svg.addEventListener("pointermove", mover); svg.addEventListener("pointerdown", mover);
    svg.addEventListener("pointerleave", quitar); svg.addEventListener("blur", quitar);
    svg.addEventListener("keydown", (ev) => {
      const paso = { ArrowLeft: -1, ArrowRight: 1, Home: -1e9, End: 1e9 }[ev.key];
      if (paso) { ev.preventDefault(); marcar(activo + paso); } else if (ev.key === "Escape") quitar();
    });
    caja.replaceChildren(svg);
  };
  observar(caja, dibujar);
}

/** Alto común de los gráficos de panel, para que todos se vean iguales. */
export const altura = (W) => (W < 460 ? 230 : 280);

/**
 * Barras horizontales: valor de cada serie en un periodo, con una marca en el valor del periodo inicial.
 * filas: [{ nombre, valor, antes, serie }]. op: { etiqueta, ahora, entonces } con los nombres de los dos periodos.
 */
export function comparacion(caja, filas, color, op = {}) {
  const dibujar = () => {
    const W = Math.floor(caja.clientWidth);
    if (!W) return;
    const cols = W >= 900 && filas.length > 12 ? 2 : 1, porCol = Math.ceil(filas.length / cols), hueco = 56, ancho = (W - hueco * (cols - 1)) / cols;
    const paso = Math.max(24, Math.min(58, altura(W) / porCol)), grosor = Math.min(20, paso * 0.6), H = Math.max(altura(W), Math.ceil(porCol * paso) + 4), y0 = (H - porCol * paso) / 2;
    const nombreA = Math.min(ancho * 0.42, Math.max(...filas.map((f) => f.nombre.length)) * 7 + 10);
    const dec = Math.max(...filas.map((f) => Math.abs(f.valor))) >= 1000 ? 0 : Math.max(1, ...filas.map((f) => decimales(f.serie))), textos = filas.map((f) => numero(f.valor, dec)), vA = Math.max(...textos.map((t) => t.length)) * 7.4 + 12;
    const todos = filas.flatMap((f) => [f.valor, f.antes ?? 0]), min = Math.min(0, ...todos), max = Math.max(0, ...todos);
    const izq = nombreA + 4, der = vA + 4; // los valores van en una columna a la derecha: nunca chocan con barras ni marcas
    const svg = nodo("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "group", "aria-label": op.etiqueta }); // grupo de enlaces, no imagen: cada fila se puede leer
    filas.forEach((f, i) => {
      const x0 = Math.floor(i / porCol) * (ancho + hueco), X = (v) => x0 + izq + ((v - min) / (max - min || 1)) * (ancho - izq - der);
      const cy = y0 + (i % porCol + 0.5) * paso, a = X(Math.min(0, f.valor)), b = X(Math.max(0, f.valor)), m = f.antes == null ? null : X(f.antes);
      const corto = f.nombre.length * 7 > nombreA ? f.nombre.slice(0, Math.floor(nombreA / 7) - 1).trimEnd() + "…" : f.nombre, g = nodo("a", { class: "fila", href: `serie.html?id=${f.serie.id}`, "aria-label": `${f.serie.nombre}, ${op.ahora}: ${textos[i]}${f.antes == null ? "" : `; ${op.entonces}: ${numero(f.antes, dec)}`}` });
      g.append(nodo("rect", { x: x0, y: cy - paso / 2, width: ancho, height: paso, class: "zona" }), nodo("text", { x: x0, y: cy + 4.5, class: "nombre" }, corto),
        nodo("rect", { x: a, y: cy - grosor / 2, width: Math.max(1, b - a), height: grosor, rx: 2, fill: color, class: f.valor < 0 ? "negativa" : undefined }));
      if (m !== null) g.append(nodo("line", { x1: m, x2: m, y1: cy - grosor / 2 - 3, y2: cy + grosor / 2 + 3, class: "antes" }));
      g.append(nodo("text", { x: x0 + ancho, y: cy + 4.5, class: "valor", "text-anchor": "end" }, textos[i]));
      g.addEventListener("pointermove", (ev) => mostrarGlobo([[color, op.ahora, textos[i]], ...(f.antes == null ? [] : [["var(--tinta)", op.entonces, numero(f.antes, dec)]])], f.serie.nombre, ev.clientX, ev.clientY));
      g.addEventListener("pointerleave", ocultarGlobo);
      svg.append(g);
    });
    for (let c = 0; c < cols; c++) { const x = c * (ancho + hueco) + izq + ((0 - min) / (max - min || 1)) * (ancho - izq - der); svg.append(nodo("line", { x1: x, x2: x, y1: y0, y2: H - y0, class: "cero" })); }
    caja.replaceChildren(svg);
  };
  observar(caja, dibujar);
}

/**
 * Navegador de fechas: la serie completa en pequeño con una ventana que se arrastra o se ajusta por los bordes.
 * alMover([t0, t1]) recibe milisegundos. Devuelve ventana(t0, t1) para moverla desde los botones.
 */
export function navegador(caja, s, alMover) {
  let sel = null, W = 0, a0 = 0, a1 = 1;
  const H = 46, datos = s.puntos.filter((d) => d[1] !== null);
  const X = (t) => ((t - a0) / (a1 - a0)) * W, T = (x) => a0 + (Math.max(0, Math.min(W, x)) / W) * (a1 - a0);
  const minimo = () => Math.min((a1 - a0) / 2, { D: 12, S: 40, M: 150, B: 700, T: 400, A: 1500 }[s.frecuencia] * 864e5);
  let partes;
  const pintar = () => {
    if (!partes || !sel) return;
    const [x0, x1] = sel.map(X);
    partes.izq.setAttribute("width", Math.max(0, x0)); partes.der.setAttribute("x", x1); partes.der.setAttribute("width", Math.max(0, W - x1));
    partes.centro.setAttribute("x", x0); partes.centro.setAttribute("width", Math.max(0, x1 - x0));
    partes.asas.forEach((g, i) => {
      g.setAttribute("transform", `translate(${Math.max(5, Math.min(W - 5, [x0, x1][i]))},0)`);
      g.setAttribute("aria-valuenow", Math.round(sel[i] / 864e5)); g.setAttribute("aria-valuetext", new Date(sel[i]).toISOString().slice(0, 10));
    });
  };
  const fijar = (n0, n1, quien) => {
    const m = minimo();
    if (quien === "izq") n0 = Math.min(n0, n1 - m); else if (quien === "der") n1 = Math.max(n1, n0 + m);
    sel = [Math.max(a0, n0), Math.min(a1, n1)]; pintar();
  };
  const dibujar = () => {
    W = Math.floor(caja.clientWidth);
    if (!W || datos.length < 2) return;
    a0 = posicion(datos[0][0]); a1 = posicion(datos.at(-1)[0]);
    sel ??= [a0, a1];
    const v = datos.map((d) => d[1]), y0 = Math.min(...v), y1 = Math.max(...v), Y = (x) => H - 4 - ((x - y0) / (y1 - y0 || 1)) * (H - 10);
    const svg = nodo("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: "navegador", "aria-label": "Ventana de fechas" });
    partes = { izq: nodo("rect", { x: 0, y: 0, height: H, class: "velo" }), der: nodo("rect", { y: 0, height: H, class: "velo" }), centro: nodo("rect", { y: 0.5, height: H - 1, class: "ventana" }),
      asas: ["Inicio", "Fin"].map((n) => {
        const g = nodo("g", { class: "asa", tabindex: 0, role: "slider", "aria-label": n, "aria-valuemin": Math.round(a0 / 864e5), "aria-valuemax": Math.round(a1 / 864e5) });
        g.append(nodo("rect", { x: -14, y: 0, width: 28, height: H, fill: "transparent" }), nodo("rect", { x: -4, y: H / 2 - 12, width: 8, height: 24, rx: 3, class: "tirador" }));
        return g;
      }) };
    svg.append(...tramos({ ...s, puntos: datos }).map((t) => nodo("path", { d: "M" + t.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join("L"), fill: "none", stroke: s.color, "stroke-width": 1.3 })), partes.izq, partes.der, partes.centro, ...partes.asas);
    const arrastrar = (el, quien) => el.addEventListener("pointerdown", (ev) => {
      ev.preventDefault(); el.setPointerCapture(ev.pointerId);
      const x0 = ev.clientX, [s0, s1] = sel, escala = (a1 - a0) / svg.getBoundingClientRect().width;
      const mover = (e) => {
        let d = (e.clientX - x0) * escala;
        if (quien === "centro") { d = Math.max(a0 - s0, Math.min(a1 - s1, d)); fijar(s0 + d, s1 + d); } else fijar(quien === "izq" ? s0 + d : s0, quien === "der" ? s1 + d : s1, quien);
        alMover([...sel]);
      };
      const soltar = () => { el.removeEventListener("pointermove", mover); el.removeEventListener("pointerup", soltar); el.removeEventListener("pointercancel", soltar); };
      el.addEventListener("pointermove", mover); el.addEventListener("pointerup", soltar); el.addEventListener("pointercancel", soltar);
    });
    arrastrar(partes.centro, "centro"); arrastrar(partes.asas[0], "izq"); arrastrar(partes.asas[1], "der");
    partes.asas.forEach((g, i) => g.addEventListener("keydown", (ev) => {
      const d = { ArrowLeft: -1, ArrowRight: 1 }[ev.key];
      if (!d) return;
      ev.preventDefault(); const p = (a1 - a0) / 60 * d;
      i ? fijar(sel[0], sel[1] + p, "der") : fijar(sel[0] + p, sel[1], "izq"); alMover([...sel]);
    }));
    caja.replaceChildren(svg); pintar();
  };
  observar(caja, dibujar);
  return (t0, t1) => { sel = [Math.max(a0, t0), Math.min(a1, t1)]; pintar(); };
}

const pendientes = new Map();
const observador = globalThis.ResizeObserver && new ResizeObserver((es) => es.forEach((e) => {
  const o = pendientes.get(e.target), w = Math.floor(e.contentRect.width);
  if (o && w && w !== o.w) { o.w = w; o.dibujar(); }
}));
function observar(caja, dibujar) {
  pendientes.set(caja, { dibujar, w: Math.floor(caja.clientWidth) });
  dibujar();
  observador?.observe(caja);
}
export const olvidar = (caja) => { pendientes.delete(caja); observador?.unobserve(caja); };
export const redibujar = () => pendientes.forEach((o, c) => c.isConnected && o.dibujar());
