// Números ficticios: solo prueban el cálculo.
import assert from "node:assert/strict";
import test from "node:test";
import { conSigno, desplazar, nombrePeriodo, numero, transformar } from "../sitio/js/series.js";

const s = (tipo, datos, frecuencia = "M") => ({ tipo, frecuencia, unidad: "u", datos });

test("formato en español", () => {
  assert.equal(numero(10565.87, 2), "10.565,87");
  assert.equal(numero(1234, 0), "1.234");
  assert.equal(numero(-0.04, 1), "0,0");
  assert.equal(conSigno(-1.3), "−1,3");
  assert.equal(conSigno(0.6), "+0,6");
  assert.equal(numero(null), "s. d.");
  assert.equal(nombrePeriodo("2026-T2", true), "segundo trimestre de 2026");
});
test("desplazar", () => {
  assert.equal(desplazar("2026-01", -1), "2025-12");
  assert.equal(desplazar("2026-T1", -4), "2025-T1");
});
test("un nivel varía en porcentaje y conserva el signo", () => {
  const r = transformar(s("nivel", [["2026-01", 100], ["2026-02", 90]]), "var_previa");
  assert.ok(Math.abs(r.datosT[1][1] + 10) < 1e-9);
});
test("una tasa y un saldo varían en diferencia, no en porcentaje", () => {
  assert.equal(transformar(s("tasa", [["2026-01", 2], ["2026-02", 3]]), "var_previa").datosT[1][1], 1);
  assert.equal(transformar(s("saldo", [["2026-01", -50], ["2026-02", 25]]), "var_previa").datosT[1][1], 75);
  assert.equal(transformar(s("saldo", [["2026-01", -50]]), "base100", "2026-01"), null);
});
test("un hueco no se rellena ni se salta", () => {
  const r = transformar(s("nivel", [["2026-01", 100], ["2026-03", 120], ["2026-04", null]]), "var_previa");
  assert.deepEqual(r.datosT.map((d) => d[1]), [null, null, null]);
});
test("base 100", () => {
  const r = transformar(s("nivel", [["2026-01", 50], ["2026-02", 75]]), "base100", "2026-01");
  assert.deepEqual(r.datosT.map((d) => d[1]), [100, 150]);
  assert.equal(transformar(s("nivel", [["2026-02", 75]]), "base100", "2026-01"), null);
});

test("el resumen compara con periodos explícitos y conserva el signo", async () => {
  const { resumen } = await import("../sitio/js/series.js");
  const meses = Array.from({ length: 13 }, (_, i) => [i < 1 ? "2025-10" : i < 3 ? `2025-${10 + i}` : `2026-${String(i - 2).padStart(2, "0")}`, 100]);
  meses[12][1] = 90; meses[0][1] = 120;
  const nivel = resumen({ frecuencia: "M", tipo: "nivel", datos: meses });
  assert.equal(nivel.periodo, "2026-10");
  assert.deepEqual(nivel.comparaciones.map((c) => [c.periodo, Math.round(c.valor), c.unidad]), [["2026-09", -10, "%"], ["2025-10", -25, "%"]]);
  const saldo = resumen({ frecuencia: "M", tipo: "saldo", dif: "millones de USD", datos: [["2026-09", 254], ["2026-10", -26]] });
  assert.deepEqual(saldo.comparaciones, [{ periodo: "2026-09", anual: false, valor: -280, unidad: "millones de USD" }]);
  // Si falta el mes anterior no se compara con otro.
  assert.deepEqual(resumen({ frecuencia: "M", tipo: "nivel", datos: [["2026-08", 1], ["2026-10", 2]] }).comparaciones, []);
});

const flujo = (n, f = (i) => 100) => ({ tipo: "nivel", frecuencia: "M", unidad: "u", flujo: true, datos: Array.from({ length: n }, (_, i) => [desplazar("2024-01", i), f(i)]) });
test("suma móvil de 12 meses y su variación", async () => {
  const { admite, sumaMovil } = await import("../sitio/js/series.js");
  const x = flujo(24, (i) => (i < 12 ? 100 : 110));
  assert.equal(sumaMovil(x)[10][1], null);
  assert.equal(sumaMovil(x)[11][1], 1200);
  assert.ok(Math.abs(transformar(x, "var_suma12").datosT[23][1] - 10) < 1e-9);
  x.datos[5][1] = null; // con un mes faltante no hay suma
  assert.equal(sumaMovil(x)[11][1], null);
  assert.equal(transformar(x, "var_suma12").datosT[23][1], null);
  assert.equal(admite.suma12({ tipo: "nivel", flujo: false }), false);
});
test("un dato diario se compara con la misma fecha del año anterior o la última previa", async () => {
  const { resumen } = await import("../sitio/js/series.js");
  const d = { tipo: "tasa", dif: "puntos básicos", frecuencia: "D", datos: [["2025-12-19", 500], ["2025-12-24", 510], ["2026-12-22", 541], ["2026-12-23", 546]] };
  assert.deepEqual(resumen(d).comparaciones, [{ periodo: "2026-12-22", anual: false, valor: 5, unidad: "puntos básicos" }, { periodo: "2025-12-19", anual: true, valor: 46, unidad: "puntos básicos" }]);
  d.datos[0][0] = "2025-12-01"; // demasiado lejos: no se compara
  assert.equal(resumen(d).comparaciones.length, 1);
});
test("un acumulado desde enero no se compara con el mes anterior ni admite base 100", async () => {
  const { admite, resumen } = await import("../sitio/js/series.js");
  const s = { tipo: "nivel", frecuencia: "M", unidad: "millones de USD, acumulado desde enero", datos: Array.from({ length: 13 }, (_, i) => [desplazar("2025-10", i), 10 * (i + 1)]) };
  assert.equal(admite.var_previa(s), false); assert.equal(admite.base100(s), false);
  assert.deepEqual(resumen(s).comparaciones.map((c) => [c.periodo, c.anual]), [["2025-10", true]]);
});

test("un cambio de metodología no se compara ni se suma con el tramo anterior", () => {
  const s = { id: "x", tipo: "nivel", flujo: true, frecuencia: "M", unidad: "millones", empalme: { desde: "2012-01", texto: "prueba" }, datos: Array.from({ length: 48 }, (_, i) => [desplazar("2010-01", i), 100 + i]) };
  const en = (modo, p, base) => transformar(s, modo, base).datosT.find((d) => d[0] === p)[1];
  assert.equal(en("var_previa", "2012-01"), null);
  assert.notEqual(en("var_previa", "2012-02"), null);
  assert.equal(en("var_anual", "2012-12"), null);
  assert.notEqual(en("var_anual", "2013-01"), null);
  assert.equal(en("suma12", "2012-11"), null);
  assert.equal(en("suma12", "2012-12"), s.datos.slice(24, 36).reduce((a, d) => a + d[1], 0));
  assert.equal(en("var_suma12", "2012-12"), null);
  assert.equal(en("var_suma12", "2013-11"), null);
  assert.notEqual(en("var_suma12", "2013-12"), null);
  assert.equal(en("base100", "2011-12", "2012-01"), null);
});

test("los valores reales descuentan la inflación con el índice del periodo", () => {
  const ipc = [["2024-01", 100], ["2024-02", 100], ["2024-03", 100], ["2025-01", 110], ["2025-02", 110], ["2025-03", 110]], red = (v) => (v === null ? null : Math.round(v * 1e6) / 1e6);
  const m = { tipo: "nivel", frecuencia: "M", unidad: "millones de USD", ipc, datos: [["2023-12", 5], ["2024-01", 100], ["2025-01", 121], ["2025-03", 50]] };
  assert.deepEqual(transformar(m, "real").datosT.map((d) => red(d[1])), [null, 110, 121, 50]);
  assert.equal(transformar(m, "real").unidadT, "millones de USD de marzo de 2025");
  assert.equal(red(transformar(m, "var_real").datosT[2][1]), 10); // 21 % nominal con 10 % de inflación
  assert.equal(red(transformar({ ...m, frecuencia: "T", datos: [["2024-T1", 100]] }, "real").datosT[0][1]), 110);
  assert.equal(transformar({ ...m, ipc: undefined }, "real"), null);
});

test("un dato semestral se compara con seis meses antes y con un año antes", () => {
  const s = { tipo: "tasa", frecuencia: "B", unidad: "%", dif: "puntos porcentuales", datos: [["2019-12", 25], ["2020-12", 33], ["2021-06", 32], ["2021-12", 28]] };
  assert.deepEqual(transformar(s, "var_previa").datosT.map((d) => d[1]), [null, null, -1, -4]); // junio de 2020 no existe
  assert.deepEqual(transformar(s, "var_anual").datosT.map((d) => d[1]), [null, 8, null, -5]);
});
