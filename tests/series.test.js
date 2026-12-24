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
