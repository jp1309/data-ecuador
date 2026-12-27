// El buscador se prueba con el catálogo real: las palabras son las que escribiría un lector.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ausente, consultar, distancia } from "../sitio/js/buscador.js";

const leer = (f) => JSON.parse(readFileSync(new URL(`../sitio/datos/${f}`, import.meta.url)));
const { series } = leer("catalogo.json"), nombres = Object.fromEntries(leer("sectores.json").sectores.map((s) => [s.id, s.nombre]));
const primera = (t) => consultar(series, t, nombres).series[0]?.id ?? null;

test("palabras comunes llevan a la serie esperada", () => {
  const casos = { desempleo: "desempleo-nacional", inflación: "inflacion-anual", camarones: "exp-camaron", bananos: "exp-banano", "sueldo básico": "salario-basico", "salario mínimo": "salario-basico", EMBI: "riesgo-pais-diario", "riesgo país": "riesgo-pais-diario",
    autos: "vehiculos", "crecimiento del crédito": "credito-privado", captaciones: "depositos-total", carros: "vehiculos", "pib per cápita": "pib-real-pc", IVA: "sri-iva", pib: "pib-interanual", crecimiento: "pib-interanual", deuda: "deuda-externa", "deuda externa": "deuda-externa", petróleo: "crudo-oriente", crédito: "credito-privado", morosidad: "cartera-vencida-pct", "canasta básica": "canasta-basica", pobreza: "pobreza-nacional", desigualdad: "gini-nacional", gini: "gini-nacional", remesa: "remesas", "tasa de interés": "tasa-activa", reservas: "reservas", "exportaciones a China": "exp-a-china", oro: "oro-diario" };
  const mal = Object.entries(casos).map(([t, id]) => [t, id, primera(t)]).filter(([, id, r]) => r !== id);
  assert.deepEqual(mal, []);
});
test("sinónimos y plurales siempre encuentran algo", () => {
  for (const t of ["gasolina", "dólar", "préstamos", "migrantes", "crecimiento", "deuda", "impuestos", "luz", "minería", "déficit fiscal", "inversión extranjera", "trabajo", "EE. UU.", "tasas", "intereses"]) assert.ok(primera(t), t);
});
test("un error de escritura se corrige y se avisa", () => {
  assert.equal(primera("desenpleo"), "desempleo-nacional");
  assert.equal(consultar(series, "inflasion", nombres).corregido, "inflación");
  assert.equal(consultar(series, "inflación", nombres).corregido, null);
  assert.equal(distancia("petrolio", "petroleo"), 1);
  assert.equal(distancia("credtio", "credito"), 1);
});
test("lo que no existe no se inventa", () => {
  assert.equal(primera("xyzxyz"), null);
  assert.equal(primera("homicidios"), null);
  assert.equal(ausente("homicidios"), "seguridad ciudadana");
  assert.deepEqual(consultar(series, "de la", nombres).series, []);
});
