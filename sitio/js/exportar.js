// Arma el CSV y el libro de Excel a partir de las series elegidas en el explorador.
import { ESTILO as E, columna, libro } from "./excel.js";
import { FRECUENCIAS, admite, anterior, cruza, mesesDe, posiciones, transformar } from "./series.js";

const MODOS = { nivel: "Nivel", var_previa: "Variación frente al periodo anterior", var_anual: "Variación anual", suma12: "Suma de 12 meses", var_suma12: "Variación de la suma de 12 meses", base100: "Índice base 100", real: "Valor real", var_real: "Variación anual real" };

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
  const usadas = new Set(["IPC"]), ipc = series.find((s) => s.ipc)?.ipc.filter((d) => d[1] !== null), F1 = 4, filaIpc = new Map(ipc?.map(([p], i) => [p, F1 + i]));
  const hojas = series.map((s, k) => {
    let nombre = `${k + 1} ${(s.corto || s.nombre).replace(/[\\/?*:[\]']/g, " ")}`.slice(0, 31).trim();
    while (usadas.has(nombre)) nombre = nombre.slice(0, 28) + ` ${k}`;
    usadas.add(nombre);
    const relativa = s.tipo === "nivel" || s.tipo === "indice";
    const modos = ["var_previa", "var_anual", "suma12", "var_suma12", "base100", "real", "var_real"].filter((m) => admite[m](s));
    const base = bases[s.id] ?? s.datos.find(([p, v]) => v > 0 && !(s.empalme && p < s.empalme.desde))?.[0];
    const calculadas = Object.fromEntries(modos.map((m) => [m, transformar(s, m, base)]));
    const F0 = 8, indice = posiciones(s), n = s.frecuencia === "T" ? 4 : 12, fin = F0 + s.datos.length - 1;
    const filas = [
      [{ v: s.nombre, e: E.titulo }],
      ["Unidad", s.unidad], ["Fuente", `${s.fuente}. ${s.fuente_url}`], ["Actualizado", s.actualizado],
      ["Periodo base del índice", base && modos.includes("base100") ? { v: base, e: E.porcentaje } : "No aplica a esta serie"],
      s.empalme ? [{ v: `Cambio de metodología: ${s.empalme.texto}. Las fórmulas no comparan un tramo con el otro.`, e: E.nota }] : [],
      ["Periodo", `Valor (${s.unidad})`, ...modos.map((m) => calculadas[m]?.unidadT && m !== "base100" ? calculadas[m].unidadT : MODOS[m])].map((v) => ({ v, e: E.encabezado })),
    ];
    s.datos.forEach(([p, v], i) => {
      const r = F0 + i;
      filas.push([{ v: p }, { v, e: E.entrada }, ...modos.map((m) => {
        const res = calculadas[m]?.datosT[i][1] ?? null;
        if (m === "base100") return base && cruza(s, p, base) ? null : { f: `IF(ISNUMBER(B${r}),B${r}/INDEX($B$${F0}:$B$${fin},MATCH($B$5,$A$${F0}:$A$${fin},0))*100,"")`, v: res ?? "", e: E.numero };
        if (m === "suma12") return i < n - 1 || res === null && s.datos.slice(i - n + 1, i + 1).every((d) => d[1] !== null) ? null
          : { f: `IF(COUNT(B${r - n + 1}:B${r})=${n},SUM(B${r - n + 1}:B${r}),"")`, v: res ?? "", e: E.numero };
        if (m === "var_suma12") return res === null ? null : { f: `(SUM(B${r - n + 1}:B${r})/SUM(B${r - 2 * n + 1}:B${r - n})-1)*100`, v: res, e: E.numero };
        if (m === "real") {
          const f = mesesDe(p).map((x) => filaIpc.get(x));
          if (f.some((x) => !x)) return null; // sin índice de precios para todo el periodo
          const media = f.length > 1 ? `AVERAGE(IPC!B${f[0]}:B${f.at(-1)})` : `IPC!B${f[0]}`;
          return { f: `IF(ISNUMBER(B${r}),B${r}*IPC!$B$${F1 + ipc.length - 1}/${media},"")`, v: res ?? "", e: E.numero };
        }
        if (m === "var_real") {
          const k = anterior(s, indice, i, true), c = columna(2 + modos.indexOf("real"));
          return k < 0 || res === null ? null : { f: `(${c}${r}/${c}${F0 + k}-1)*100`, v: res, e: E.numero };
        }
        const j = anterior(s, indice, i, m === "var_anual"), a = j < 0 ? null : F0 + j;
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
  const precios = ipc && { nombre: "IPC", anchos: [16, 24], fijar: F1 - 1, filas: [
    [{ v: "Índice de precios al consumidor (IPC), general", e: E.titulo }],
    [{ v: "Fuente: Instituto Nacional de Estadística y Censos (INEC), publicado por el Banco Central del Ecuador (BCE). La última fila es la base de los valores reales.", e: E.nota }],
    ["Periodo", "IPC"].map((v) => ({ v, e: E.encabezado })), ...ipc.map(([p, v]) => [p, { v, e: E.entrada }])] };
  return libro([resumen, ...hojas, ...(precios ? [precios] : [])]);
}

/** Libro del mapa de calor: datos de la fuente, suma de 12 meses y variación, estas dos con fórmulas. */
export function mapaExcel(series, hoy) {
  const periodos = [...new Set(series.flatMap((s) => s.datos.map((d) => d[0])))].sort(), F0 = 5;
  const mapas = series.map((s) => new Map(s.datos)), valor = (k, i) => (i < 0 ? null : mapas[k].get(periodos[i]) ?? null);
  const suma = (k, i) => { if (i < 11) return null; let a = 0; for (let j = i - 11; j <= i; j++) { const v = valor(k, j); if (v === null) return null; a += v; } return a; };
  const cabeza = (titulo, nota) => [[{ v: titulo, e: E.titulo }], [{ v: nota, e: E.nota }], ["Unidad", ...series.map((s) => s.unidad)], ["Periodo", ...series.map((s) => s.nombre)].map((v) => ({ v, e: E.encabezado }))];
  const hoja = (nombre, titulo, nota, celda) => ({ nombre, anchos: [14, ...series.map(() => 20)], fijar: F0 - 1, filas: [...cabeza(titulo, nota), ...periodos.map((p, i) => [p, ...series.map((_, k) => celda(k, i, columna(k + 1), F0 + i))])] });
  return libro([
    hoja("Datos", "Datos mensuales de la fuente", `Archivo generado el ${hoy}. Azul: dato de la fuente. Las celdas vacías son meses sin dato.`, (k, i) => ({ v: valor(k, i), e: E.entrada })),
    hoja("Suma 12 meses", "Suma móvil de 12 meses", "Suma de los 12 meses que terminan en cada periodo. Vacía si falta algún mes.", (k, i, c, r) => (i < 11 ? null : { f: `IF(COUNT(Datos!${c}${r - 11}:${c}${r})=12,SUM(Datos!${c}${r - 11}:${c}${r}),"")`, v: suma(k, i) ?? "", e: E.numero })),
    hoja("Variación", "Variación de la suma móvil de 12 meses (%)", "Suma de 12 meses frente a la suma de los 12 meses previos.", (k, i, c, r) => {
      if (i < 23) return null;
      const a = suma(k, i), b = suma(k, i - 12);
      return { f: `IF(AND(ISNUMBER('Suma 12 meses'!${c}${r}),ISNUMBER('Suma 12 meses'!${c}${r - 12})),('Suma 12 meses'!${c}${r}/'Suma 12 meses'!${c}${r - 12}-1)*100,"")`, v: a !== null && b > 0 ? (a / b - 1) * 100 : "", e: E.numero };
    }),
  ]);
}
