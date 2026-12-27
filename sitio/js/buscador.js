// Búsqueda de series: entiende sinónimos, plurales y errores de escritura. Sin DOM, para poder probarla con Node.
export const limpio = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const VACIAS = new Set("a al de del el en la las lo los para por un una y".split(" "));
// Expresiones completas que en las fuentes tienen otro nombre.
const FRASES = [
  [/\b(sueldo|salario) (basico|minimo)( unificado)?\b|\bsbu\b/g, "salario basico"], [/\bper capita\b/g, "habitante"], [/\bembi\b/g, "riesgo pais"],
  [/\b(deficit|superavit) (fiscal|publico)\b/g, "resultado global"],
  [/\b(ied|inversion extranjera)\b/g, "inversion extranjera"], [/\b(ee\.? ?uu\.?|eeuu|usa)\b/g, "estados unidos"], [/\bcosto de (la )?vida\b/g, "inflacion"],
];
// Palabra que escribe la gente: otras formas en que la nombra la fuente.
const SINONIMOS = {
  auto: ["vehiculo"], carro: ["vehiculo"], coche: ["vehiculo"], moto: ["motocicleta"], gasolina: ["nafta"], extra: ["nafta"], sueldo: ["salario"], salario: ["sueldo"], dolar: ["tipo de cambio"],
  prestamo: ["credito"], mora: ["vencida"], morosidad: ["vencida"], moroso: ["vencida"], migrante: ["remesa"], migracion: ["remesa"], pib: ["producto interno bruto"],
  pobre: ["pobreza"], inequidad: ["desigualdad"], cba: ["canasta"], crecimiento: ["pib", "producto interno bruto"], economia: ["actividad economica", "pib"], trabajo: ["empleo"], paro: ["desempleo"], impuesto: ["recaudacion", "tributario"], ropa: ["vestir"], captacion: ["deposito", "ahorro"], comida: ["alimento"],
  luz: ["electricidad"], mineria: ["minero", "minas"], mina: ["minero", "minas"], flor: ["rosas"], dinero: ["liquidez", "oferta monetaria"], interes: ["tasa"], embi: ["riesgo pais"],
  camaronera: ["camaron"], bananera: ["banano"], petrolera: ["petroleo"], petroleo: ["petrolera", "crudo"], crudo: ["petroleo"], exportar: ["exportacion"], importar: ["importacion"], jubilacion: ["seguridad social"], iess: ["seguridad social"],
};
// Temas que se preguntan y que ninguna serie del portal cubre todavía.
const AUSENTES = [[/homicidio|delito|seguridad ciudadana/, "seguridad ciudadana"], [/matricula|escolar|educacion superior/, "educación"]];
export const ausente = (texto) => AUSENTES.find(([r]) => r.test(limpio(texto)))?.[1] ?? null;

/** Quita el plural: "camarones" busca "camaron", "bananos" busca "banano". */
const singular = (p) => (p.length > 5 && /[^aeiou]es$/.test(p) ? p.slice(0, -2) : p.length > 3 && /[aeiou]s$/.test(p) ? p.slice(0, -1) : p);

/** Letras de diferencia entre dos palabras, con el cambio de orden de dos letras vecinas como una sola. */
export function distancia(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] !== b[j - 1]));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}

const fichas = new WeakMap();
function preparar(series, nombres) {
  if (!fichas.has(series)) {
    const vocabulario = new Map();
    const lista = series.map((s) => {
      for (const p of `${s.nombre} ${nombres[s.sector] ?? ""}`.toLowerCase().match(/\p{L}{4,}/gu) ?? []) vocabulario.set(limpio(p), p);
      return { s, nombre: ` ${limpio(`${s.nombre} ${s.corto ?? ""}`).replace(/[^a-z0-9%]+/g, " ")}`, resto: limpio(`${nombres[s.sector] ?? ""} ${s.unidad} ${s.fuente}`) };
    });
    for (const k of Object.keys(SINONIMOS)) if (k.length > 3 && !vocabulario.has(k)) vocabulario.set(k, k);
    fichas.set(series, { lista, vocabulario });
  }
  return fichas.get(series);
}
const puntos = (f, t) => ((f.nombre.startsWith(` ${t}`) ? 4 : f.nombre.includes(` ${t}`) ? 3 : t.length > 4 && f.nombre.includes(t) ? 1 : 0) || ((t.length > 4 ? f.resto.includes(t) : ` ${f.resto}`.includes(` ${t}`)) ? 0.1 : 0)); // las palabras cortas solo al inicio: "iva" no es "privado"

/** Series que coinciden con todas las palabras, de la más a la menos pertinente. `corregido` trae el texto si se arregló la escritura. */
export function consultar(series, texto, nombres = {}) {
  const { lista, vocabulario } = preparar(series, nombres);
  let t = limpio(texto).replace(/[«»"',;:()]/g, " ");
  for (const [r, n] of FRASES) t = t.replace(r, n);
  const palabras = t.split(/\s+/).filter((p) => p && !VACIAS.has(p));
  if (!palabras.length) return { series: [], corregido: null };
  let corregida = false;
  const legibles = [], grupos = palabras.map((p) => {
    const formas = (x) => { const r = singular(x); return [r, ...(SINONIMOS[x] ?? SINONIMOS[r] ?? SINONIMOS[x.replace(/s$/, "")] ?? [])]; };
    let g = formas(p);
    if (p.length >= 5 && !lista.some((f) => g.some((x) => puntos(f, x) > 0))) {
      const tope = p.length >= 8 ? 2 : 1;
      const c = [...vocabulario.keys()].filter((v) => Math.abs(v.length - p.length) <= tope).map((v) => [distancia(p, v), v]).filter((x) => x[0] <= tope).sort((a, b) => a[0] - b[0])[0];
      if (c) { corregida = true; legibles.push(vocabulario.get(c[1])); return formas(c[1]); }
    }
    legibles.push(p);
    return g;
  });
  const peso = { D: 0.3, S: 0.1, M: 0.4, T: 0.2, A: 0 };
  const r = lista.map((f) => {
    // La palabra escrita vale más que su sinónimo; las series de la portada van antes en un empate.
    const n = grupos.map((g) => Math.max(...g.map((x, i) => puntos(f, x) * (i ? 0.9 : 1))));
    return n.every((x) => x > 0) ? [f.s, n.reduce((a, b) => a + b, 0) + [0, 1.3, 2.2][f.s.destacada ?? 0] + (peso[f.s.frecuencia] ?? 0) - f.nombre.length / 400] : null;
  }).filter(Boolean).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
  // "Crecimiento del crédito": la variación está en la ficha de cada serie, no en su nombre.
  const tema = palabras.filter((p) => !/^(crecimiento|variacion|evolucion)$/.test(p));
  if (!r.length && tema.length && tema.length < palabras.length) return consultar(series, tema.join(" "), nombres);
  return { series: r, corregido: corregida && r.length ? legibles.join(" ") : null };
}
