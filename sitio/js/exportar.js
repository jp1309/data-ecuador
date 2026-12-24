// Arma el CSV y el libro de Excel a partir de las series elegidas en el explorador.
import { ESTILO as E, columna, libro } from "./excel.js";
import { FRECUENCIAS, admite, desplazar, transformar } from "./series.js";

const MODOS = { nivel: "Nivel", var_previa: "Variación frente al periodo anterior", var_anual: "Variación anual", base100: "Índice base 100" };

export function csv(transformadas) {
  const q = (t) => (/[",\n]/.test(t) ? `"${String(t).replaceAll('"', '""')}"` : t);
  const filas = [["periodo", "serie", "unidad", "valor", "valor_original", "unidad_original", "fuente", "actualizado"]];
  for (const s of transformadas) s.datosT.forEach(([p, v], i) => {
    if (v !== null || s.datos[i][1] !== null) filas.push([p, s.nombre, s.unidadT, v ?? "", s.datos[i][1] ?? "", s.unidad, s.fuente, s.actualizado]);
  });
  return "\ufeff" + filas.map((f) => f.map(q).join(",")).join("\r\n") + "\r\n";
}

/** Una hoja de datos por serie, con cada transformación escrita como fórmula sobre los datos de la fuente. */
export function excel(series, { bases = {}, hoy }) {
  const usadas = new Set();
  const hojas = series.map((s, k) => {
    let nombre = `${k + 1} ${(s.corto || s.nombre).replace(/[\\/?*:[\]']/g, " ")}`.slice(0, 31).trim();
    while (usadas.has(nombre)) nombre = nombre.slice(0, 28) + ` ${k}`;
    usadas.add(nombre);
    const relativa = s.tipo === "nivel" || s.tipo === "indice";
    const modos = ["var_previa", "var_anual", "base100"].filter((m) => admite[m](s));
    const base = bases[s.id] ?? s.datos.find(([, v]) => v > 0)?.[0];
    const calculadas = Object.fromEntries(modos.map((m) => [m, transformar(s, m, base)]));
    const F0 = 8, fila = new Map(s.datos.map(([p], i) => [p, F0 + i])), fin = F0 + s.datos.length - 1;
    const filas = [
      [{ v: s.nombre, e: E.titulo }],
      ["Unidad", s.unidad], ["Fuente", `${s.fuente}. ${s.fuente_url}`], ["Actualizado", s.actualizado],
      ["Periodo base del índice", base && modos.includes("base100") ? { v: base, e: E.porcentaje } : "No aplica a esta serie"],
      [],
      ["Periodo", `Valor (${s.unidad})`, ...modos.map((m) => calculadas[m]?.unidadT && m !== "base100" ? calculadas[m].unidadT : MODOS[m])].map((v) => ({ v, e: E.encabezado })),
    ];
    s.datos.forEach(([p, v], i) => {
      const r = F0 + i;
      filas.push([{ v: p }, { v, e: E.entrada }, ...modos.map((m) => {
        const res = calculadas[m]?.datosT[i][1] ?? null;
        if (m === "base100") return { f: `IF(ISNUMBER(B${r}),B${r}/INDEX($B$${F0}:$B$${fin},MATCH($B$5,$A$${F0}:$A$${fin},0))*100,"")`, v: res ?? "", e: E.numero };
        const pasos = m === "var_anual" ? { A: 1, T: 4, M: 12 }[s.frecuencia] : 1;
        const q = desplazar(p, -pasos), a = q === null ? (i ? r - 1 : null) : fila.get(q);
        if (!a) return null; // sin periodo de comparación en la fuente
        const calc = relativa ? `(B${r}/B${a}-1)*100` : `B${r}-B${a}`;
        const cond = relativa ? `AND(ISNUMBER(B${r}),ISNUMBER(B${a}),N(B${a})>0)` : `AND(ISNUMBER(B${r}),ISNUMBER(B${a}))`;
        return { f: `IF(${cond},${calc},"")`, v: res ?? "", e: E.numero };
      })]);
    });
    return { nombre, filas, anchos: [24, 24, ...modos.map(() => 26)], fijar: F0 - 1, s, fin, F0 };
  });

  const ref = (h, c) => `'${h.nombre}'!${c}`;
  const resumen = {
    nombre: "Resumen", anchos: [52, 30, 14, 18, 18, 16, 60],
    filas: [
      [{ v: "Data Ecuador: series seleccionadas", e: E.titulo }],
      [{ v: `Archivo generado el ${hoy}. Azul: dato de la fuente. Negro: fórmula. Verde: referencia a otra hoja. Las celdas vacías son datos que la fuente no publica.`, e: E.nota }],
      [],
      ["Serie", "Unidad", "Frecuencia", "Último periodo", "Último valor", "Observaciones", "Fuente"].map((v) => ({ v, e: E.encabezado })),
      ...hojas.map((h) => {
        const A = `$A$${h.F0}:$A$${h.fin}`, B = `$B$${h.F0}:$B$${h.fin}`, con = h.s.datos.filter(([, v]) => v !== null), u = con.at(-1);
        return [{ f: ref(h, "A1"), v: h.s.nombre, e: E.enlace }, { f: ref(h, "B2"), v: h.s.unidad, e: E.enlace }, FRECUENCIAS[h.s.frecuencia],
          { f: `INDEX(${ref(h, A)},MATCH(9.99E+307,${ref(h, B)},1))`, v: u[0], e: E.enlace },
          { f: `INDEX(${ref(h, B)},MATCH(9.99E+307,${ref(h, B)},1))`, v: u[1], e: E.enlace },
          { f: `COUNT(${ref(h, B)})`, v: con.length, e: E.enlace }, h.s.fuente];
      }),
    ],
  };
  return libro([resumen, ...hojas]);
}
