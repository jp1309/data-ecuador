// Escribe un libro de prueba con números ficticios; lo revisa tests/test_excel.py.
import { writeFileSync } from "node:fs";
import { excel } from "../sitio/js/exportar.js";
const comun = { fuente: "Prueba", fuente_url: "https://example.org", actualizado: "2026-12-01" };
const nivel = Array.from({ length: 15 }, (_, i) => [`${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`, i === 5 ? null : 100 + i * 3]);
writeFileSync(process.argv[2], excel([
  { ...comun, id: "a", nombre: "Serie de nivel", unidad: "millones", tipo: "nivel", frecuencia: "M", datos: nivel },
  { ...comun, id: "b", nombre: "Saldo: prueba / signo", unidad: "millones", tipo: "saldo", frecuencia: "T", datos: [["2025-T1", -5], ["2025-T2", 4], ["2026-T1", -7]] },
], { bases: { a: "2025-02" }, hoy: "2026-12-24" }));
