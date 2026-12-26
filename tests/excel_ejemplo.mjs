// Escribe un libro de prueba con números ficticios; lo revisa tests/test_excel.py.
import { writeFileSync } from "node:fs";
import { excel } from "../sitio/js/exportar.js";
const comun = { fuente: "Prueba", fuente_url: "https://example.org", actualizado: "2026-12-01" };
const nivel = Array.from({ length: 15 }, (_, i) => [`${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`, i === 5 ? null : 100 + i * 3]);
writeFileSync(process.argv[2], excel([
  { ...comun, id: "a", nombre: "Serie de nivel", unidad: "millones", tipo: "nivel", frecuencia: "M", datos: nivel },
  { ...comun, id: "b", nombre: "Saldo: prueba / signo", unidad: "millones", tipo: "saldo", frecuencia: "T", datos: [["2025-T1", -5], ["2025-T2", 4], ["2026-T1", -7]] },
  { ...comun, id: "c", nombre: "Serie con cambio de metodología", unidad: "millones", tipo: "nivel", flujo: true, frecuencia: "T", empalme: { desde: "2024-T1", texto: "prueba" },
    datos: Array.from({ length: 20 }, (_, i) => [`${2021 + Math.floor(i / 4)}-T${(i % 4) + 1}`, 50 + i * 2]) },
  { ...comun, id: "d", nombre: "Monto mensual con precios", unidad: "millones de USD", tipo: "nivel", flujo: true, frecuencia: "M", datos: nivel.map(([p], i) => [p, 200 + i * 5]), ipc: nivel.slice(1).map(([p], i) => [p, 100 + i]) },
  { ...comun, id: "e", nombre: "Monto trimestral con precios", unidad: "millones de USD", tipo: "nivel", flujo: true, frecuencia: "T", datos: [["2025-T1", 50], ["2025-T2", 60], ["2025-T3", 70], ["2025-T4", 80], ["2026-T1", 90]], ipc: nivel.slice(1).map(([p], i) => [p, 100 + i]) },
], { bases: { a: "2025-02" }, hoy: "2026-12-24" }));
