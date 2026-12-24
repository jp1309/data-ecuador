// Gráficos SVG: líneas, barras con signo y comparación horizontal. Se redibujan al cambiar de ancho.
import { decimales, fechaFin, fechaInicio, nombrePeriodo, numero, posicion, ultimo } from "./series.js";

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
  e.append(...hijos.filter((h) => h !== null && h !== undefined && h !== false));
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

const SALTO = { S: 16 * 864e5, M: 45 * 864e5, T: 135 * 864e5, A: 550 * 864e5 };
/** Parte la serie donde falta un dato: la línea nunca une periodos separados por un vacío. */
function tramos(s) {
  const r = []; let t = [], previa = null;
  for (const [p, v] of s.puntos) {
    const x = posicion(p);
    if (v === null || (previa !== null && x - previa > SALTO[s.frecuencia])) { if (t.length) r.push(t); t = []; }
    if (v !== null) { t.push([x, v, p]); previa = x; }
  }
  if (t.length) r.push(t);
  return r;
}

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
    const H = op.alto ?? Math.max(210, Math.min(320, Math.round(W * 0.56)));
    const con = series.filter((s) => ultimo(s.puntos));
    if (!con.length) { caja.replaceChildren(html("p", { clase: "vacio" }, "Sin datos en el periodo elegido.")); return; }
    const barras = op.forma === "barras", varias = con.length > 1, etiquetar = varias && con.length <= 5 && W >= 460 && !op.mini;
    const valores = con.flatMap((s) => s.puntos.map((d) => d[1]).filter((v) => v !== null));
    const [y0, y1] = dominio(valores, barras);
    const ejeY = marcas(y0, y1, op.mini ? 2 : H < 240 ? 4 : 5);
    const anchoY = op.mini ? 0 : Math.max(...ejeY.lista.map((v) => numero(v, ejeY.decimales).length)) * 6.9 + 10;
    const derecha = op.mini ? 6 : etiquetar ? Math.min(150, Math.max(...con.map((s) => s.corto.length)) * 6.8 + 14) : 12;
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
      const a = new Date(t0).getUTCFullYear(), b = new Date(t1).getUTCFullYear();
      svg.append(nodo("text", { x: M.l, y: H - 2, class: "eje" }, a), nodo("text", { x: W - M.r, y: H - 2, class: "eje", "text-anchor": "end" }, b === a ? "" : b));
    } else for (const [t, texto] of marcasTiempo(t0, t1, W - M.l - M.r, series.every((s) => s.frecuencia === "A"))) {
      const x = X(t), ancla = x < M.l + 14 ? "start" : x > W - M.r - 14 ? "end" : "middle";
      svg.append(nodo("text", { x, y: H - 6, class: "eje", "text-anchor": ancla }, texto));
    }
    if (y0 < 0 && y1 > 0 || barras) svg.append(nodo("line", { x1: M.l, x2: W - M.r, y1: Y(0), y2: Y(0), class: "cero" }));

    if (barras) {
      const s = con[0], n = Math.max(1, Math.round((t1 - t0) / { M: 2.6298e9, T: 7.889e9, A: 3.1557e10, S: 6.048e8 }[s.frecuencia]));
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
      svg.append(nodo("path", { d: partes.map((t) => "M" + t.map(([x, v]) => `${X(x).toFixed(1)},${Y(v).toFixed(1)}`).join("L")).join(""), fill: "none", stroke: s.color, class: op.mini ? "linea mini" : "linea" }));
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
        svg.append(nodo("text", { x: W - M.r + 11, y: y + 4, class: "directa" }, x.s.corto));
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

/** Barras horizontales: último valor de cada serie en un mismo periodo. filas: [{ nombre, valor, serie }] */
export function comparacion(caja, filas, color, op = {}) {
  const dibujar = () => {
    const W = Math.floor(caja.clientWidth);
    if (!W) return;
    const alto = 26, H = filas.length * alto + 6, nombreA = Math.min(W * 0.42, Math.max(...filas.map((f) => f.nombre.length)) * 7 + 8);
    const dec = Math.max(...filas.map((f) => decimales(f.serie))), textos = filas.map((f) => numero(f.valor, dec)), vA = Math.max(...textos.map((t) => t.length)) * 7.4 + 10;
    const min = Math.min(0, ...filas.map((f) => f.valor)), max = Math.max(0, ...filas.map((f) => f.valor));
    const izq = nombreA + (min < 0 ? vA : 4), der = max > 0 ? vA : 4, X = (v) => izq + ((v - min) / (max - min || 1)) * (W - izq - der);
    const svg = nodo("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img", "aria-label": op.etiqueta });
    filas.forEach((f, i) => {
      const y = i * alto + 5, a = X(Math.min(0, f.valor)), b = X(Math.max(0, f.valor)), g = nodo("g", { class: "fila" });
      const corto = f.nombre.length * 7 > nombreA ? f.nombre.slice(0, Math.floor(nombreA / 7) - 1).trimEnd() + "…" : f.nombre;
      g.append(nodo("title", {}, `${f.serie.nombre}: ${textos[i]} ${f.serie.unidad}`), nodo("rect", { x: 0, y: y - 4, width: W, height: alto, class: "zona" }),
        nodo("text", { x: 0, y: y + 13, class: "nombre" }, corto), nodo("rect", { x: a, y, width: Math.max(1, b - a), height: 17, rx: 2, fill: color, class: f.valor < 0 ? "negativa" : undefined }),
        nodo("text", { x: f.valor < 0 ? a - 6 : b + 6, y: y + 13, class: "valor", "text-anchor": f.valor < 0 ? "end" : "start" }, textos[i]));
      svg.append(g);
    });
    svg.append(nodo("line", { x1: X(0), x2: X(0), y1: 0, y2: H, class: "cero" }));
    caja.replaceChildren(svg);
  };
  observar(caja, dibujar);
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
export const redibujar = () => pendientes.forEach((o, c) => c.isConnected && o.dibujar());
