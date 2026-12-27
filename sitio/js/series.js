// Periodos, transformaciones y formato. Sin dependencias; se prueba con Node.

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MESES_LARGOS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const TRIMESTRES = ["primer", "segundo", "tercer", "cuarto"];
export const FRECUENCIAS = { A: "anual", T: "trimestral", B: "semestral", M: "mensual", S: "semanal", D: "diaria" };
const PREVIO = { A: "año anterior", T: "trimestre anterior", B: "semestre anterior", M: "mes anterior", S: "semana anterior", D: "dato anterior" };

const DIA = 864e5;
export function fechaInicio(p) {
  if (p.length === 4) return Date.UTC(+p, 0, 1);
  if (p.includes("T")) return Date.UTC(+p.slice(0, 4), +p.at(-1) * 3 - 3, 1);
  if (p.length === 7) return Date.UTC(+p.slice(0, 4), +p.slice(5) - 1, 1);
  return Date.parse(p + "T00:00:00Z");
}
export function fechaFin(p) {
  if (p.length === 4) return Date.UTC(+p, 11, 31);
  if (p.includes("T")) return Date.UTC(+p.slice(0, 4), +p.at(-1) * 3, 0);
  if (p.length === 7) return Date.UTC(+p.slice(0, 4), +p.slice(5), 0);
  return Date.parse(p + "T00:00:00Z");
}
/** Posición en el eje: el centro del periodo, para que un mes y su trimestre queden alineados. */
export const posicion = (p) => (p.length === 10 ? fechaInicio(p) : (fechaInicio(p) + fechaFin(p)) / 2);

export function desplazar(p, pasos) {
  if (p.length === 4) return String(+p + pasos);
  if (p.includes("T")) {
    const n = +p.slice(0, 4) * 4 + +p.at(-1) - 1 + pasos;
    return `${Math.floor(n / 4)}-T${(n % 4) + 1}`;
  }
  if (p.length === 7) {
    const n = +p.slice(0, 4) * 12 + +p.slice(5) - 1 + pasos;
    return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
  }
  return null; // en datos diarios y semanales se usa la observación previa disponible
}
const PASOS_ANIO = { A: 1, T: 4, M: 12, B: 12 }; // un dato semestral lleva el mes de la medición: 2026-06 o 2026-12
/** Una serie con cambio de metodología trae `empalme.desde`: los datos de un lado no se comparan con los del otro. */
export const cruza = (s, a, b) => !!s.empalme && (a < s.empalme.desde) !== (b < s.empalme.desde);

export function nombrePeriodo(p, largo = false) {
  if (p.length === 4) return p;
  if (p.includes("T")) return largo ? `${TRIMESTRES[+p.at(-1) - 1]} trimestre de ${p.slice(0, 4)}` : `T${p.at(-1)} ${p.slice(0, 4)}`;
  const m = +p.slice(5, 7) - 1;
  if (p.length === 7) return largo ? `${MESES_LARGOS[m]} de ${p.slice(0, 4)}` : `${MESES[m]} ${p.slice(0, 4)}`;
  const d = +p.slice(8);
  return largo ? `${d} de ${MESES_LARGOS[m]} de ${p.slice(0, 4)}` : `${d} ${MESES[m]} ${p.slice(0, 4)}`;
}

const formatos = {};
export function numero(v, decimales = 1) {
  if (v === null || v === undefined || Number.isNaN(v)) return "s. d.";
  const f = (formatos[decimales] ??= new Intl.NumberFormat("es-EC", {
    minimumFractionDigits: decimales, maximumFractionDigits: decimales, useGrouping: "always",
  }));
  // Se fija la convención del portal (1.234,5) aunque el navegador traiga otra para es-EC.
  const partes = f.formatToParts(Math.abs(v)).map((x) => (x.type === "group" ? "." : x.type === "decimal" ? "," : x.value)).join("");
  return (v < 0 && /[1-9]/.test(partes) ? "−" : "") + partes;
}
export const conSigno = (v, d = 1) => {
  const t = numero(v, d);
  return v > 0 && /[1-9]/.test(t) ? "+" + t : t;
};
/** Decimales que se muestran. Las descargas llevan siempre el valor completo. */
export const decimales = (s) => (s.modo && !["nivel", "suma12", "real"].includes(s.modo) ? 1 : s.dec ?? 1);

// tipo: "nivel" (positivo), "indice", "saldo" (puede ser negativo), "tasa" (en porcentaje o puntos).
// flujo: se puede sumar en 12 meses (exportaciones, ventas); un saldo a una fecha (reservas, crédito) no.
export const admite = {
  nivel: () => true,
  // Un acumulado desde enero vuelve a empezar cada año: solo se compara con el mismo mes del año anterior.
  var_previa: (s) => !/acumulado desde enero/.test(s.unidad),
  var_anual: () => true,
  suma12: (s) => !!s.flujo && s.tipo !== "indice",
  var_suma12: (s) => !!s.flujo && s.tipo !== "saldo",
  // Valores reales: montos en dólares corrientes, con el índice de precios (`ipc`) que adjunta marco.js a las series que lo admiten.
  real: (s) => !!s.ipc,
  var_real: (s) => !!s.ipc && s.tipo === "nivel",
  base100: (s) => admite.var_previa(s) && s.tipo === "nivel" || s.tipo === "indice",
};
const relativa = (s) => s.tipo === "nivel" || s.tipo === "indice";

/** Posición del dato con que se compara el dato i, o -1. `indice` es Map(periodo → posición). */
export function anterior(s, indice, i, anual) {
  const p = s.datos[i][0], q = desplazar(p, -(anual ? PASOS_ANIO[s.frecuencia] : s.frecuencia === "B" ? 6 : 1));
  if (q !== null) return cruza(s, p, q) ? -1 : indice.get(q) ?? -1;
  // Antes de los reportes semanales solo hay cierres de mes: no son "la semana anterior".
  if (!anual) return i > 0 && s.frecuencia === "S" && fechaInicio(p) - fechaInicio(s.datos[i - 1][0]) > 16 * DIA ? -1 : i - 1;
  // Diaria y semanal: última observación hasta la misma fecha del año anterior, con tolerancia de 7 o 10 días.
  const t = Date.UTC(+p.slice(0, 4) - 1, +p.slice(5, 7) - 1, +p.slice(8)), margen = (s.frecuencia === "D" ? 7 : 10) * DIA;
  let a = 0, b = i - 1, r = -1;
  while (a <= b) { const m = (a + b) >> 1; if (fechaInicio(s.datos[m][0]) <= t) { r = m; a = m + 1; } else b = m - 1; }
  while (r >= 0 && s.datos[r][1] === null) r--;
  return r >= 0 && t - fechaInicio(s.datos[r][0]) <= margen ? r : -1;
}
export const posiciones = (s) => new Map(s.datos.map(([p], i) => [p, i]));
/** Suma de los últimos 12 meses (o 4 trimestres). Vacía si falta alguno: nunca se completa. */
export function sumaMovil(s) {
  const n = PASOS_ANIO[s.frecuencia];
  return s.datos.map(([p], i) => {
    const t = s.datos.slice(Math.max(0, i - n + 1), i + 1);
    return [p, t.length === n && t[0][0] === desplazar(p, 1 - n) && !cruza(s, t[0][0], p) && t.every((d) => d[1] !== null) ? t.reduce((a, d) => a + d[1], 0) : null];
  });
}

/** Meses de precios que cubre un periodo: uno, tres o doce. */
export function mesesDe(p) {
  const n = p.length === 4 ? 12 : p.includes("T") ? 3 : 1;
  const primero = n === 12 ? `${p}-01` : n === 3 ? `${p.slice(0, 4)}-${String(+p.at(-1) * 3 - 2).padStart(2, "0")}` : p;
  return Array.from({ length: n }, (_, i) => desplazar(primero, i));
}
/** Descuenta la inflación: valor por el índice del último mes, dividido para el promedio del índice en el periodo. */
export function deflactar(s) {
  const ipc = new Map(s.ipc), base = ultimo(s.ipc);
  return { base: base.periodo, datos: s.datos.map(([p, v]) => {
    const m = mesesDe(p).map((x) => ipc.get(x));
    return [p, v === null || m.some((x) => !(x > 0)) ? null : (v * base.valor * m.length) / m.reduce((a, b) => a + b, 0)];
  }) };
}

/** Aplica una transformación. Si falta el dato de comparación, el resultado queda vacío: nunca se rellena. */
export function transformar(s, modo, base = null) {
  if (modo === "nivel") return { ...s, modo, datosT: s.datos, unidadT: s.unidad };
  if (!admite[modo](s)) return null;
  const mapa = new Map(s.datos), indice = posiciones(s);
  if (modo === "real") { const r = deflactar(s); return { ...s, modo, datosT: r.datos, unidadT: s.unidad.replace("USD", `USD de ${nombrePeriodo(r.base, true)}`) }; }
  if (modo === "var_real") return { ...s, modo, datosT: transformar({ ...s, ipc: null, datos: deflactar(s).datos }, "var_anual").datosT, unidadT: "variación en % frente al mismo periodo del año anterior, descontada la inflación" };
  if (modo === "suma12") return { ...s, modo, datosT: sumaMovil(s), unidadT: `${s.unidad}, suma de 12 meses` };
  if (modo === "var_suma12") {
    const suma = sumaMovil(s), n = PASOS_ANIO[s.frecuencia];
    const datosT = suma.map(([p, v], i) => { const q = desplazar(p, -n), a = cruza(s, p, q) ? null : suma[indice.get(q) ?? -1]?.[1] ?? null; return [p, v !== null && a > 0 ? (v / a - 1) * 100 : null]; });
    return { ...s, modo, datosT, unidadT: "variación en % de la suma de 12 meses frente a los 12 meses previos" };
  }
  if (modo === "base100") {
    const ref = base && mapa.get(base) != null ? base : null;
    if (!ref || !(mapa.get(ref) > 0)) return null;
    const b = mapa.get(ref);
    return { ...s, modo, base: ref, datosT: s.datos.map(([p, v]) => [p, v === null || cruza(s, p, ref) ? null : (v / b) * 100]), unidadT: `índice, ${nombrePeriodo(ref)} = 100` };
  }
  const datosT = s.datos.map(([p, v], i) => {
    const a = s.datos[anterior(s, indice, i, modo === "var_anual")]?.[1] ?? null;
    if (v === null || a === null) return [p, null];
    if (!relativa(s)) return [p, v - a];
    return [p, a > 0 ? (v / a - 1) * 100 : null];
  });
  const frente = modo === "var_anual" ? s.frecuencia in PASOS_ANIO ? "mismo periodo del año anterior" : "dato de un año antes" : PREVIO[s.frecuencia];
  return { ...s, modo, datosT, unidadT: `${relativa(s) ? "variación en %" : unidadDiferencia(s)} frente al ${frente}`.replace("al semana", "a la semana") };
}
export const unidadDiferencia = (s) => `diferencia en ${s.dif || s.unidad}`;
/** Cambio entre dos observaciones: en % para niveles e índices, en unidades para tasas y saldos. */
export function cambio(s, actual, anterior) {
  if (actual === null || anterior === null || anterior === undefined) return null;
  if (!relativa(s)) return { valor: actual - anterior, unidad: s.dif };
  return anterior > 0 ? { valor: (actual / anterior - 1) * 100, unidad: "%" } : null;
}
/** Último dato con sus dos comparaciones: periodo anterior y mismo periodo del año anterior. */
export function resumen(s) {
  const u = ultimo(s.datos);
  if (!u) return null;
  const indice = posiciones(s), comparaciones = [];
  for (const anual of s.frecuencia === "A" ? [false] : admite.var_previa(s) ? [false, true] : [true]) {
    const a = s.datos[anterior(s, indice, u.i, anual)];
    if (a && a[1] !== null) comparaciones.push({ periodo: a[0], anual, ...cambio(s, u.valor, a[1]) });
  }
  return { ...u, comparaciones: comparaciones.filter((c) => c.valor !== undefined) };
}
export const etiquetaPrevio = (f) => PREVIO[f];

export function ultimo(datos) {
  for (let i = datos.length - 1; i >= 0; i--) if (datos[i][1] !== null) return { i, periodo: datos[i][0], valor: datos[i][1] };
  return null;
}
