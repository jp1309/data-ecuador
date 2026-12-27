// Ventana de tiempo: qué datos entran en el rango elegido. Sin DOM, para poder probarlo con Node.
import { cruza, desplazar, fechaFin, fechaInicio, ultimo } from "./series.js";

export const RANGOS = { "1M": ["1 mes", 1], "3M": ["3 meses", 3], "6M": ["6 meses", 6], EA: ["Este año", 0], "1A": ["1 año", 12], "2A": ["2 años", 24], "3A": ["3 años", 36], "5A": ["5 años", 60], "10A": ["10 años", 120], TODO: ["Todo", 0] };
const MINIMO = { A: 5, B: 4, T: 4, M: 3, S: 4, D: 5 }; // observaciones que se muestran aunque el rango sea más corto

const FECHA = /^\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/;
/** Lee el periodo de una dirección: ?r=5A, o ?desde=2020-01&hasta=2021-12. */
export function rangoDeUrl(q, claves, inicial) {
  const [desde, hasta] = ["desde", "hasta"].map((k) => (FECHA.test(q.get(k) ?? "") ? q.get(k) : ""));
  if (desde && hasta) return desde <= hasta ? { desde, hasta } : { desde: hasta, hasta: desde };
  return { clave: claves.includes(q.get("r")) ? q.get("r") : inicial };
}
/** Lo contrario: los parámetros que reproducen el periodo. */
export function rangoAUrl(rango) {
  const dia = (t) => new Date(t).toISOString().slice(0, 10);
  return rango.t0 !== undefined ? { desde: dia(rango.t0), hasta: dia(rango.t1) } : rango.clave ? { r: rango.clave } : Object.fromEntries(["desde", "hasta"].filter((k) => rango[k]).map((k) => [k, rango[k]]));
}

/** Límites [t0, t1] en milisegundos de un rango, contados hacia atrás desde t (el último dato). */
export function limites(rango, t) {
  if (rango.t0 !== undefined) return [rango.t0, rango.t1];
  if (!rango.clave) return [rango.desde ? fechaInicio(rango.desde) : -Infinity, rango.hasta ? fechaFin(rango.hasta) : Infinity];
  if (rango.clave === "TODO") return [-Infinity, Infinity];
  const d = new Date(t);
  if (rango.clave === "EA") return [Date.UTC(d.getUTCFullYear(), 0, 1), Infinity];
  // Fin de mes con fin de mes: 12 meses hasta el 30 de noviembre empiezan el 1 de diciembre.
  const finDeMes = new Date(t + 864e5).getUTCDate() === 1, m = d.getUTCMonth() - RANGOS[rango.clave][1];
  return [finDeMes ? Date.UTC(d.getUTCFullYear(), m + 1, 1) : Date.UTC(d.getUTCFullYear(), m, d.getUTCDate()) + 864e5, Infinity];
}
/** Datos dentro del rango. t: último dato de referencia (el de la serie si no se indica). */
export function recortar(s, rango, { t, datos = s.datos } = {}) {
  const u = ultimo(datos);
  if (!u) return [];
  const [t0, t1] = limites(rango, t ?? fechaFin(u.periodo));
  const dentro = datos.filter(([p]) => fechaFin(p) >= t0 && fechaInicio(p) <= t1);
  const n = MINIMO[s.frecuencia];
  return rango.clave && dentro.filter((d) => d[1] !== null).length < n ? datos.slice(Math.max(0, u.i - n + 1), u.i + 1) : dentro;
}

/** Los dos periodos que compara un gráfico de barras: el último de la ventana y el inicial. */
export function extremos(series, rango, T) {
  const [t0, t1] = limites(rango, T), cuenta = new Map();
  for (const s of series) for (const [p, v] of s.datos) if (v !== null && fechaInicio(p) <= t1) cuenta.set(p, (cuenta.get(p) ?? 0) + 1);
  const validos = [...cuenta].filter((x) => x[1] >= series.length / 2).map((x) => x[0]).sort((a, b) => fechaFin(a) - fechaFin(b)), fin = validos.at(-1);
  if (!fin) return [null, null];
  const meses = rango.clave && RANGOS[rango.clave][1], paso = meses && { M: meses, B: Math.max(6, meses), T: Math.max(1, meses / 3), A: Math.max(1, meses / 12) }[series[0].frecuencia];
  const comparable = (p) => !series.some((s) => cruza(s, p, fin)); // no se compara con otra metodología
  const mismo = paso ? desplazar(fin, -paso) : null; // 3 o 6 meses antes; en años, el mismo mes o trimestre, para no mezclar estacionalidad
  const inicial = mismo && validos.includes(mismo) && comparable(mismo) ? mismo : validos.find((p) => comparable(p) && fechaFin(p) >= (mismo ? fechaInicio(mismo) : t0));
  return [fin, inicial && inicial !== fin ? inicial : null];
}
