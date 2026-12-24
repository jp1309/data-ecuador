// Periodos, transformaciones y formato. Sin dependencias; se prueba con Node.

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MESES_LARGOS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const TRIMESTRES = ["primer", "segundo", "tercer", "cuarto"];
export const FRECUENCIAS = { A: "anual", T: "trimestral", M: "mensual", S: "semanal", D: "diaria" };
const PREVIO = { A: "año anterior", T: "trimestre anterior", M: "mes anterior", S: "semana anterior", D: "dato anterior" };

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
const PASOS_ANIO = { A: 1, T: 4, M: 12 };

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
/** Decimales suficientes para distinguir los valores de un eje o una serie. */
export function decimalesPara(maximo) {
  const a = Math.abs(maximo);
  return a >= 1000 ? 0 : a >= 100 ? 1 : a >= 1 ? 1 : 2;
}

// tipo: "nivel" (positivo), "indice", "saldo" (puede ser negativo), "tasa" (en porcentaje o puntos).
export const admite = {
  nivel: () => true,
  var_previa: () => true,
  var_anual: (s) => s.frecuencia in PASOS_ANIO,
  base100: (s) => s.tipo === "nivel" || s.tipo === "indice",
};
const relativa = (s) => s.tipo === "nivel" || s.tipo === "indice";

function previo(s, mapa, i, pasos) {
  const p = desplazar(s.datos[i][0], -pasos);
  if (p === null) return i > 0 ? s.datos[i - 1][1] : null;
  return mapa.get(p) ?? null;
}

/** Aplica una transformación. Si falta el dato de comparación, el resultado queda vacío: nunca se rellena. */
export function transformar(s, modo, base = null) {
  if (modo === "nivel") return { ...s, datosT: s.datos, unidadT: s.unidad };
  if (!admite[modo](s)) return null;
  const mapa = new Map(s.datos);
  if (modo === "base100") {
    const ref = base && mapa.get(base) != null ? base : null;
    if (!ref || !(mapa.get(ref) > 0)) return null;
    const b = mapa.get(ref);
    return { ...s, base: ref, datosT: s.datos.map(([p, v]) => [p, v === null ? null : (v / b) * 100]), unidadT: `índice, ${nombrePeriodo(ref)} = 100` };
  }
  const pasos = modo === "var_anual" ? PASOS_ANIO[s.frecuencia] : 1;
  const datosT = s.datos.map(([p, v], i) => {
    const a = previo(s, mapa, i, pasos);
    if (v === null || a === null) return [p, null];
    if (!relativa(s)) return [p, v - a];
    return [p, a > 0 ? (v / a - 1) * 100 : null];
  });
  const frente = modo === "var_anual" ? "mismo periodo del año anterior" : PREVIO[s.frecuencia];
  return { ...s, datosT, unidadT: `${relativa(s) ? "variación en %" : unidadDiferencia(s)} frente al ${frente}`.replace("al semana", "a la semana") };
}
export function unidadDiferencia(s) {
  if (s.tipo !== "tasa") return `diferencia en ${s.unidad}`;
  return /básicos/.test(s.unidad) ? "diferencia en puntos básicos" : "diferencia en puntos porcentuales";
}
export const etiquetaPrevio = (f) => PREVIO[f];

export function ultimo(datos) {
  for (let i = datos.length - 1; i >= 0; i--) if (datos[i][1] !== null) return { i, periodo: datos[i][0], valor: datos[i][1] };
  return null;
}
