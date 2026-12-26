// Descarga un gráfico como imagen PNG lista para citar: título, unidad, fechas, clave, gráfico y fuente.
// Se vuelve a dibujar con un ancho fijo y colores claros, para que salga igual desde un celular o en modo oscuro.
import { olvidar } from "./grafico.js";
import { guardar } from "./marco.js";

const W = 860, MARGEN = 32, ESCALA = 2, ANCHO = W - 2 * MARGEN, SITIO = "jp1309.github.io/data-ecuador";
const PROPIAS = ["fill", "stroke", "stroke-width", "stroke-dasharray", "stroke-linecap", "stroke-linejoin", "opacity", "font-size", "font-weight", "font-variant-numeric", "visibility"];
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const lienzo = document.createElement("canvas").getContext("2d");
const medir = (t, px, peso = 400) => { lienzo.font = `${peso} ${px}px Archivo, sans-serif`; return lienzo.measureText(t).width; };
function lineas(texto, px, peso, max = ANCHO) {
  const r = [""];
  for (const p of texto.trim().split(/\s+/)) { const n = r.at(-1) ? `${r.at(-1)} ${p}` : p; if (medir(n, px, peso) > max && r.at(-1)) r.push(p); else r[r.length - 1] = n; }
  return r;
}
let fuente;
const letra = () => (fuente ??= fetch("fuentes/archivo.woff2").then((r) => r.blob()).then((b) => new Promise((ok, mal) => { const l = new FileReader(); l.onload = () => ok(l.result); l.onerror = mal; l.readAsDataURL(b); })));

/** Copia el SVG con los estilos ya resueltos: fuera de la página no hay hoja de estilos. */
function fijar(svg) {
  const copia = svg.cloneNode(true), a = [svg, ...svg.querySelectorAll("*")], b = [copia, ...copia.querySelectorAll("*")];
  a.forEach((e, i) => { const c = getComputedStyle(e); for (const p of PROPIAS) b[i].style.setProperty(p, c.getPropertyValue(p)); b[i].removeAttribute("class"); b[i].removeAttribute("tabindex"); });
  copia.querySelectorAll("a").forEach((x) => { const g = document.createElementNS("http://www.w3.org/2000/svg", "g"); g.append(...x.childNodes); x.replaceWith(g); });
  return copia;
}
/** Entradas de la clave, leídas de la página: símbolo, texto y valor. */
function clave(ul) {
  return [...ul.querySelectorAll("li")].map((li) => { const i = li.querySelector("i"), v = li.querySelector("strong")?.textContent ?? ""; return { forma: i?.className ?? "", color: i ? getComputedStyle(i).backgroundColor : "", texto: li.textContent.slice(0, li.textContent.length - v.length).trim(), valor: v }; });
}
function simbolo({ forma, color }, x, y) {
  if (forma === "barra") return `<rect x="${x}" y="${y - 10}" width="16" height="11" rx="2" fill="${color}"/>`;
  if (forma === "marca") return `<rect x="${x + 6}" y="${y - 12}" width="3" height="15" fill="${color}"/>`;
  if (forma === "raya") return `<line x1="${x + 8}" x2="${x + 8}" y1="${y - 12}" y2="${y + 3}" stroke="#51636f" stroke-width="1.5" stroke-dasharray="4 3"/>`;
  if (forma === "puntos") return `<line x1="${x}" x2="${x + 16}" y1="${y - 4}" y2="${y - 4}" stroke="#51636f" stroke-width="2" stroke-dasharray="1.5 4" stroke-linecap="round"/>`;
  return `<rect x="${x}" y="${y - 6}" width="16" height="3.5" rx="1.75" fill="${color}"/>`;
}

/**
 * op: { titulo, unidad, vigencia, leyenda (ul), pie (elemento), dibujar(caja), archivo, enlace }
 * `dibujar` usa la misma función que la página, sobre una caja del ancho de la imagen.
 */
export async function descargarImagen({ titulo, unidad, vigencia, leyenda, pie, dibujar, archivo }) {
  const datosLetra = await letra(), raiz = document.documentElement, tema = raiz.dataset.tema;
  await document.fonts?.ready;
  const caja = document.createElement("div");
  caja.className = "grafico"; caja.style.cssText = `position:absolute;left:-10000px;top:0;width:${ANCHO}px`;
  document.body.append(caja);
  let svg, entradas;
  try { raiz.dataset.tema = "claro"; dibujar(caja); svg = fijar(caja.querySelector("svg")); entradas = leyenda ? clave(leyenda) : []; } // todo ocurre antes de volver a pintar: no parpadea
  finally { raiz.dataset.tema = tema; olvidar(caja); caja.remove(); }

  const partes = [], texto = (t, x, y, px, peso, color, extra = "") => partes.push(`<text x="${x}" y="${y}" font-size="${px}" font-weight="${peso}" fill="${color}"${extra}>${esc(t)}</text>`);
  let y = MARGEN - 4;
  for (const l of lineas(titulo, 23, 750)) { y += 27; texto(l, MARGEN, y, 23, 750, "#10212c"); }
  for (const l of lineas(`${unidad} ${vigencia.replace("En pantalla:", "Se muestra:")}`, 14, 400)) { y += 21; texto(l, MARGEN, y, 14, 400, "#51636f"); }
  if (entradas.length) {
    let x = MARGEN; y += 28;
    for (const e of entradas) {
      const a = medir(e.texto, 14), v = e.valor ? medir(e.valor, 14, 650) + 6 : 0, largo = 23 + a + v + 22;
      if (x + largo - 22 > W - MARGEN && x > MARGEN) { x = MARGEN; y += 22; }
      partes.push(simbolo(e, x, y)); texto(e.texto, x + 23, y, 14, 400, "#10212c");
      if (e.valor) texto(e.valor, x + 23 + a + 6, y, 14, 650, "#10212c");
      x += largo;
    }
  }
  y += 16;
  const alto = +svg.getAttribute("height"); svg.setAttribute("x", MARGEN); svg.setAttribute("y", y); svg.setAttribute("overflow", "visible");
  partes.push(new XMLSerializer().serializeToString(svg)); y += alto + 12;
  partes.push(`<line x1="${MARGEN}" x2="${W - MARGEN}" y1="${y}" y2="${y}" stroke="#d3dde2"/>`); y += 4;
  const notas = [...(pie?.querySelectorAll(".nota") ?? [])].map((n) => n.textContent), cita = [...(pie?.childNodes ?? [])].filter((n) => !n.classList?.contains("nota")).map((n) => n.textContent).join("").trim();
  for (const p of [cita, ...notas]) for (const l of lineas(p, 12, 400)) { y += 17; texto(l, MARGEN, y, 12, 400, "#51636f"); }
  y += 21; texto(`Data Ecuador, ${SITIO}`, MARGEN, y, 12, 650, "#0b3a4d");
  const H = Math.ceil(y + MARGEN - 8);
  const doc = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * ESCALA}" height="${H * ESCALA}" viewBox="0 0 ${W} ${H}" font-family="Archivo, sans-serif"><style>@font-face{font-family:Archivo;src:url(${datosLetra}) format("woff2");font-weight:100 900;font-stretch:62% 125%}</style><rect width="${W}" height="${H}" fill="#fff"/>${partes.join("")}</svg>`;
  const img = new Image(); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(doc)}`; await img.decode();
  const c = document.createElement("canvas"); c.width = W * ESCALA; c.height = H * ESCALA;
  const pinta = () => c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  pinta(); await new Promise((r) => setTimeout(r, 120)); pinta(); // Safari carga la letra después del primer dibujo
  guardar(`${archivo}.png`, await new Promise((ok) => c.toBlob(ok, "image/png")), "image/png");
}
