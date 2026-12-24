// Generador mínimo de archivos .xlsx con fórmulas. Sin dependencias.
// Una celda puede ser texto, número, null o { f: "fórmula en inglés", v: valor calculado, e: estilo }.

export const ESTILO = { normal: 0, titulo: 1, encabezado: 2, numero: 3, entrada: 4, nota: 5, porcentaje: 6, enlace: 7 };
const ESTILOS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00##"/></numFmts>
<fonts count="6"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="14"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font><font><sz val="11"/><color rgb="FF0000FF"/><name val="Arial"/></font><font><i/><sz val="10"/><color rgb="FF555555"/><name val="Arial"/></font><font><sz val="11"/><color rgb="FF008000"/><name val="Arial"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF17324D"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF7D6"/></patternFill></fill></fills>
<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>
<cellXfs count="8"><xf fontId="0"/><xf fontId="1" applyFont="1"/><xf fontId="2" fillId="2" applyFont="1" applyFill="1" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf><xf numFmtId="164" fontId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="3" applyNumberFormat="1" applyFont="1"/><xf fontId="4" applyFont="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf><xf numFmtId="164" fontId="0" fillId="3" applyFill="1" applyNumberFormat="1"/><xf numFmtId="164" fontId="5" applyNumberFormat="1" applyFont="1"/></cellXfs>
</styleSheet>`;

const xml = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "");
export function columna(n) {
  let s = "";
  for (n += 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
function celda(c, ref) {
  const o = c !== null && typeof c === "object" ? c : { v: c };
  const e = o.e ? ` s="${o.e}"` : "";
  if (o.f) {
    const txt = typeof o.v === "string";
    return `<c r="${ref}"${e}${txt ? ' t="str"' : ""}><f>${xml(o.f)}</f>${o.v === null || o.v === undefined ? "" : `<v>${xml(o.v)}</v>`}</c>`;
  }
  if (o.v === null || o.v === undefined || o.v === "") return o.e ? `<c r="${ref}"${e}/>` : "";
  if (typeof o.v === "number") return `<c r="${ref}"${e}><v>${o.v}</v></c>`;
  return `<c r="${ref}"${e} t="inlineStr"><is><t xml:space="preserve">${xml(o.v)}</t></is></c>`;
}
function hojaXml({ filas, anchos = [], fijar }) {
  const cols = anchos.length ? `<cols>${anchos.map((a, i) => `<col min="${i + 1}" max="${i + 1}" width="${a}" customWidth="1"/>`).join("")}</cols>` : "";
  const panel = fijar ? `<sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="${fijar}" topLeftCell="B${fijar + 1}" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>` : "";
  const cuerpo = filas.map((f, r) => `<row r="${r + 1}">${f.map((c, i) => celda(c, columna(i) + (r + 1))).join("")}</row>`).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${panel}${cols}<sheetData>${cuerpo}</sheetData></worksheet>`;
}

const TABLA = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function crc(b) { let c = ~0; for (const x of b) c = TABLA[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; }
function zip(archivos) {
  const enc = new TextEncoder(), partes = [], indice = [];
  let pos = 0;
  for (const [nombre, texto] of archivos) {
    const n = enc.encode(nombre), d = enc.encode(texto), c = crc(d);
    const h = new DataView(new ArrayBuffer(30));
    [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x800, 2], [12, 0x21, 2], [14, c, 4], [18, d.length, 4], [22, d.length, 4], [26, n.length, 2]]
      .forEach(([o, v, t]) => (t === 4 ? h.setUint32(o, v, true) : h.setUint16(o, v, true)));
    partes.push(new Uint8Array(h.buffer), n, d);
    const k = new DataView(new ArrayBuffer(46));
    [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x800, 2], [14, 0x21, 2], [16, c, 4], [20, d.length, 4], [24, d.length, 4], [28, n.length, 2], [42, pos, 4]]
      .forEach(([o, v, t]) => (t === 4 ? k.setUint32(o, v, true) : k.setUint16(o, v, true)));
    indice.push(new Uint8Array(k.buffer), n);
    pos += 30 + n.length + d.length;
  }
  const largo = indice.reduce((a, b) => a + b.length, 0), fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, archivos.length, true); fin.setUint16(10, archivos.length, true);
  fin.setUint32(12, largo, true); fin.setUint32(16, pos, true);
  const todo = [...partes, ...indice, new Uint8Array(fin.buffer)];
  const salida = new Uint8Array(todo.reduce((a, b) => a + b.length, 0));
  let o = 0; for (const p of todo) { salida.set(p, o); o += p.length; }
  return salida;
}

/** hojas: [{ nombre, filas, anchos, fijar }] */
export function libro(hojas) {
  const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", P = "http://schemas.openxmlformats.org/package/2006";
  const cab = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', M = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  return zip([
    ["[Content_Types].xml", `${cab}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${M}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${M}.styles+xml"/>${hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${M}.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `${cab}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${cab}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${R}"><sheets>${hojas.map((h, i) => `<sheet name="${xml(h.nombre)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`],
    ["xl/_rels/workbook.xml.rels", `${cab}<Relationships xmlns="${P}/relationships">${hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${hojas.length + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", ESTILOS],
    ...hojas.map((h, i) => [`xl/worksheets/sheet${i + 1}.xml`, hojaXml(h)]),
  ]);
}
