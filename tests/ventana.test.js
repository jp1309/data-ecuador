// El filtro de tiempo debe filtrar de verdad. Números ficticios.
import assert from "node:assert/strict";
import test from "node:test";
import { desplazar, fechaFin } from "../sitio/js/series.js";
import { extremos, limites, recortar } from "../sitio/js/ventana.js";

const mensual = (desde, n) => ({ frecuencia: "M", datos: Array.from({ length: n }, (_, i) => [desplazar(desde, i), i]) });
const T = fechaFin("2026-10"), ver = (s, r, t = T) => { const d = recortar(s, r, { t }); return [d[0][0], d.at(-1)[0], d.length]; };

test("los botones muestran exactamente los últimos meses", () => {
  const s = mensual("2010-01", 202); // hasta octubre de 2026
  assert.deepEqual(ver(s, { clave: "3M" }), ["2026-08", "2026-10", 3]);
  assert.deepEqual(ver(s, { clave: "6M" }), ["2026-05", "2026-10", 6]);
  assert.deepEqual(ver(s, { clave: "1A" }), ["2025-11", "2026-10", 12]);
  assert.deepEqual(ver(s, { clave: "5A" }), ["2021-11", "2026-10", 60]);
  assert.deepEqual(ver(s, { clave: "TODO" }), ["2010-01", "2026-10", 202]);
});
test("todas las series usan la misma ventana, aunque una termine antes", () => {
  assert.deepEqual(ver(mensual("2010-01", 201), { clave: "1A" }), ["2025-11", "2026-09", 11]);
});
test("las fechas elegidas a mano incluyen los dos extremos", () => {
  assert.deepEqual(ver(mensual("2010-01", 202), { desde: "2020-03", hasta: "2021-02" }), ["2020-03", "2021-02", 12]);
  assert.deepEqual(recortar(mensual("2010-01", 202), { desde: "1990-01", hasta: "1991-01" }, { t: T }), []);
});
test("un dato anual conserva un mínimo de cinco años con los botones, no con fechas a mano", () => {
  const s = { frecuencia: "A", datos: Array.from({ length: 20 }, (_, i) => [String(2006 + i), i]) };
  assert.deepEqual(ver(s, { clave: "1A" }), ["2021", "2025", 5]);
  assert.deepEqual(ver(s, { desde: "2023-01", hasta: "2024-12" }), ["2023", "2024", 2]);
});
test("un rango que termina a fin de mes no arrastra un mes de más", () => {
  assert.equal(new Date(limites({ clave: "1A" }, fechaFin("2026-02"))[0]).toISOString().slice(0, 10), "2025-03-01");
  assert.equal(new Date(limites({ clave: "1A" }, fechaFin("2024-02"))[0]).toISOString().slice(0, 10), "2023-03-01");
});
test("las barras comparan el último periodo con el mismo mes de años antes", () => {
  const s = [mensual("2010-01", 202), mensual("2010-01", 202)];
  assert.deepEqual(extremos(s, { clave: "3M" }, T), ["2026-10", "2026-07"]);
  assert.deepEqual(extremos(s, { clave: "6M" }, fechaFin("2026-12")), ["2026-10", "2026-04"]); // aunque la página tenga datos más recientes
  assert.deepEqual(extremos(s, { clave: "1A" }, T), ["2026-10", "2025-10"]);
  const anual = [{ frecuencia: "A", datos: [["2023", 1], ["2024", 2], ["2025", 3]] }], trim = [{ frecuencia: "T", datos: [["2026-T1", 1], ["2026-T2", 2]] }];
  assert.deepEqual(extremos(anual, { clave: "3M" }, T), ["2025", "2024"]);
  assert.deepEqual(extremos(trim, { clave: "3M" }, T), ["2026-T2", "2026-T1"]);
  assert.deepEqual(extremos(s, { clave: "5A" }, T), ["2026-10", "2021-10"]);
  assert.deepEqual(extremos(s, { clave: "TODO" }, T), ["2026-10", "2010-01"]);
  assert.deepEqual(extremos(s, { desde: "2019-06", hasta: "2022-04" }, T), ["2022-04", "2019-06"]);
  assert.deepEqual(extremos([mensual("2024-01", 34)], { clave: "10A" }, T), ["2026-10", "2024-01"]); // sin historia: el primero que existe
});
test("un periodo elegido por día incluye el mes y el trimestre que lo contienen", () => {
  assert.deepEqual(ver(mensual("2010-01", 202), { desde: "2020-03-15", hasta: "2021-02-10" }), ["2020-03", "2021-02", 12]);
  assert.deepEqual(ver({ frecuencia: "T", datos: [["2019-T4", 1], ["2020-T1", 2], ["2020-T2", 3], ["2020-T3", 4]] }, { desde: "2020-03-15", hasta: "2020-04-01" }), ["2020-T1", "2020-T2", 2]);
});
