"""Historia oficial que la fuente vigente ya no entrega. Se genera una sola vez y queda en estado/historia.json.

    python -m descarga.historia            rehace todo (necesita `pip install xlrd` para la balanza de pagos)
    python -m descarga.historia fiscal     rehace un grupo: fiscal, balanza, remesas, inversion o tasas

Cada serie se compara con la vigente en los periodos comunes:
- Si coinciden, se unen sin marca.
- Si cambió la metodología, se guarda `corte`: el portal separa la línea y no calcula variaciones entre ambos tramos.
"""
from __future__ import annotations

import html
import io
import re
import sys

from . import almacen
from .bcedata import normalizar
from .red import ErrorDeFuente, pedir

SITIO = "https://contenido.bce.fin.ec"
FISCAL = f"{SITIO}/documentos/Estadisticas/SectorFiscal/OperacionesSPNF/OperSPNF_Historico.xlsx"
BALANZA = f"{SITIO}/documentos/Estadisticas/SectorExterno/BalanzaPagos/boletin69/1_BdPNormalizada.xls"
INVERSION = f"{SITIO}/documentos/Estadisticas/SectorExterno/BalanzaPagos/InversionExtranjera/Directa/ID.xlsx"
REMESAS = f"{SITIO}/documentos/Estadisticas/SectorExterno/BalanzaPagos/Remesas/Serie_hist%C3%B3rica_remesas_de_trabajadores.xlsx"
TASAS = f"{SITIO}/documentos/Estadisticas/SectorMonFin/TasasInteres/TasasVigentes{{mes:02d}}{{anio}}.htm"
ROMANOS = {"I": 1, "II": 2, "III": 3, "IV": 4}

FILAS_FISCAL = {
    "SPNF-Dólares": {"spnf-ingresos": "total ingresos", "spnf-gastos": "gastos totales", "spnf-resultado": "resultado global", "spnf-primario": "resultado primario",
                     "spnf-ingresos-petroleros": "ingresos petroleros", "spnf-ingresos-tributarios": "ingresos tributarios",
                     "spnf-contribuciones": "contribuciones seguridad social", "spnf-sueldos": "sueldos", "spnf-bienes-servicios": "compra de bienes y servicios",
                     "spnf-intereses": "intereses", "spnf-prestaciones": "prestaciones de seguridad social"},
    "PGE": {"gc-ingresos": "total ingresos", "gc-gastos": "total gastos", "gc-resultado": "deficit (-) o superavit (+)"},
    "%PIB": {"spnf-ingresos-pib": "ingresos totales", "spnf-gastos-pib": "gastos totales", "spnf-resultado-pib": "resultado global", "spnf-primario-pib": "resultado primario"},
}
# Código del quinto manual: (serie, signo). Las importaciones y los pagos venían en negativo.
FILAS_BALANZA = {"1": ("cuenta-corriente", 1), "1.1": ("bp-bienes", 1), "1.1.1": ("bp-bienes-exp", 1), "1.1.2": ("bp-bienes-imp", -1), "1.2": ("bp-servicios", 1),
                 "1.2.1": ("bp-servicios-exp", 1), "1.2.1.2": ("bp-viajes-exp", 1), "1.2.2": ("bp-servicios-imp", -1), "1.2.2.1": ("bp-transporte-imp", -1),
                 "1.3": ("bp-ingreso-primario", 1), "1.3.1": ("bp-primario-credito", 1), "1.3.2": ("bp-primario-debito", -1), "1.4": ("bp-ingreso-secundario", 1),
                 "2.1": ("bp-capital", 1)}


def _libro(url: str):
    from openpyxl import load_workbook
    return load_workbook(io.BytesIO(pedir(url, limite=180).content), data_only=True, read_only=True)


def _es(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def fiscal() -> dict:
    libro, salida = _libro(FISCAL), {}
    for hoja, series in FILAS_FISCAL.items():
        filas = list(libro[hoja].iter_rows(values_only=True))
        i = next(i for i, f in enumerate(filas) if f[0] and normalizar(str(f[0])).startswith("transacciones"))
        columnas, anio = {}, None
        for j, x in enumerate(filas[i][1:], 1):
            m = re.match(r"\d{4}", str(x or ""))
            anio = int(m[0]) if m else anio
            if hoja == "%PIB":
                if m:
                    columnas[j] = str(anio)
            elif anio and j < len(filas[i + 1]) and filas[i + 1][j]:
                columnas[j] = f"{anio}-{(j - 1) % 12 + 1:02d}"
        esperado = 29 if hoja == "%PIB" else 144
        if len(columnas) != esperado or len(set(columnas.values())) != esperado:
            raise ErrorDeFuente(f"Historia fiscal: la hoja {hoja} trae {len(columnas)} periodos y se esperaban {esperado}")
        for id_, etiqueta in series.items():
            fila = next((f for f in filas[i + 1:] if re.sub(r"\s*\(\d\)", "", normalizar(str(f[0] or ""))).strip() == etiqueta), None)
            if not fila:
                raise ErrorDeFuente(f"Historia fiscal: falta la fila {etiqueta!r} en {hoja}")
            salida[id_] = {"datos": [[p, fila[j]] for j, p in columnas.items() if _es(fila[j])], "corte": "en 2012 cambia la metodología del Banco Central del Ecuador (BCE)", "url": FISCAL,
                           "nota": "Antes de 2012: Presupuesto General del Estado, metodología anterior." if hoja == "PGE" else
                                   "Antes de 2012: metodología anterior, con las empresas públicas por su resultado operacional y no por el total de sus ingresos y gastos."}
    return salida


def balanza() -> dict:
    import xlrd  # formato .xls antiguo: solo hace falta aquí
    h = xlrd.open_workbook(file_contents=pedir(BALANZA, limite=120).content).sheet_by_index(0)
    fila = next(i for i in range(20) if sum(bool(re.match(r"\d{4}-I", str(h.cell_value(i, j)))) for j in range(h.ncols)) > 20)
    columnas = {}
    for j in range(h.ncols):
        m = re.match(r"(\d{4})-(IV|I{1,3})\b", str(h.cell_value(fila, j)))
        if m:
            columnas[j] = f"{m[1]}-T{ROMANOS[m[2]]}"
    salida = {}
    for i in range(fila + 1, h.nrows):
        id_, signo = FILAS_BALANZA.get(str(h.cell_value(i, 1)).strip().removesuffix(".0"), (None, 1))
        if id_ and id_ not in salida:
            salida[id_] = {"datos": [[p, signo * h.cell_value(i, j)] for j, p in columnas.items() if _es(h.cell_value(i, j))], "url": BALANZA,
                           "corte": "en 2016 el BCE pasa del quinto al sexto manual de balanza de pagos", "nota": "Antes de 2016: quinto manual del Fondo Monetario Internacional."}
    if len(salida) != len(FILAS_BALANZA):
        raise ErrorDeFuente(f"Historia de balanza de pagos: faltan {({x for x, _ in FILAS_BALANZA.values()} - set(salida))}")
    return salida


def remesas() -> dict:
    datos = []
    for f in _libro(REMESAS)["MTR_t"].iter_rows(values_only=True):
        m = re.fullmatch(r"(\d{4})\.\s*(IV|I{1,3})", str(f[1] or "").strip()) if len(f) > 2 else None
        if m and _es(f[2]):
            datos.append([f"{m[1]}-T{ROMANOS[m[2]]}", f[2] / 1000])
    return {"remesas": {"datos": datos, "url": REMESAS, "nota": "Antes de 2016: serie histórica de remesas del BCE."}}


def inversion() -> dict:
    filas = list(_libro(INVERSION).worksheets[0].iter_rows(values_only=True))
    fila = next(f for f in filas if sum(bool(re.match(r"\d{4}-I", str(x))) for x in f) > 20)
    valores = next(f for f in filas if normalizar(str(f[0] or "")) == "en el pais")
    datos = []
    for j, x in enumerate(fila):
        m = re.match(r"(\d{4})-(IV|I{1,3})\b", str(x or ""))
        if m and _es(valores[j]):
            datos.append([f"{m[1]}-T{ROMANOS[m[2]]}", valores[j]])
    return {"inversion-directa": {"datos": datos, "url": INVERSION, "nota": "Antes de 2016: serie de inversión directa del BCE."}}


def interpretar_tasas(pagina: str) -> dict[str, float]:
    """Tasas referenciales de la página de un mes. El texto cambia de forma entre años, pero no los rótulos."""
    t = re.sub(r"(?is)<(style|script|xml)\b.*?</\1>|<!--.*?-->", " ", pagina)
    t = normalizar(html.unescape(re.sub(r"<[^>]+>", " ", t)))
    salida = {}
    for clave, rotulo in (("tasa-pasiva", r"pasiva referencial"), ("tasa-activa", r"(?<!efectiva )activa referencial"), ("tasa-maxima", r"maxima convencional")):
        m = re.search(rf"{rotulo}\s*(?:\(?\d\)?\s+)?(\d{{1,2}}[.,]\d{{1,2}})(?!\d)", t)
        if m:
            salida[clave] = float(m[1].replace(",", "."))
    return salida


def tasas(desde: int = 2007, hasta: int = 2016) -> dict:
    series: dict[str, list] = {"tasa-activa": [], "tasa-pasiva": [], "tasa-maxima": []}
    for anio in range(desde, hasta + 1):
        for mes in range(8 if anio == 2007 else 1, 13):
            leidas = interpretar_tasas(pedir(TASAS.format(mes=mes, anio=anio)).content.decode("cp1252", "ignore"))
            for k, v in leidas.items():
                series[k].append([f"{anio}-{mes:02d}", v])
            if len(leidas) < 3:
                print(anio, mes, "solo trae", sorted(leidas), flush=True)
    return {k: {"datos": d, "url": f"{SITIO}/informacion-historica-de-tasas-maximas-y-referenciales/", "nota": "Antes de 2015: tasas vigentes publicadas cada mes por el BCE."} for k, d in series.items()}


GRUPOS = {f.__name__: f for f in (fiscal, balanza, remesas, inversion, tasas)}


def comparar(id_: str, h: dict) -> str:
    """Diferencia con la serie vigente, sin contar lo que ya vino de la historia."""
    s = almacen.leer(f"series/{id_}.json")
    antes = dict(h["datos"])
    comunes = [(p, v) for p, v in s["datos"] if v is not None and p in antes and p >= s.get("propia", "")]
    if not comunes:
        return "sin periodos comunes"
    peor = max(comunes, key=lambda x: abs(x[1] - antes[x[0]]))
    if not h.get("corte") and abs(peor[1] - antes[peor[0]]) > 0.011 * max(1, abs(peor[1])):
        raise ErrorDeFuente(f"{id_}: la historia no coincide con la serie vigente en {peor[0]}: {antes[peor[0]]} y {peor[1]}")
    return f"{len(comunes)} comunes, mayor diferencia {abs(peor[1] - antes[peor[0]]):.3f} en {peor[0]}"


def main(pedidos: list[str]) -> None:
    from .semanal import ESTADO
    todo = almacen.leer("historia.json", ESTADO) or {}
    for g in pedidos or list(GRUPOS):
        for id_, h in GRUPOS[g]().items():
            h["datos"] = sorted([p, round(v, 6)] for p, v in h["datos"] if p >= almacen.PRIMER_ANIO)
            print(f"{g} {id_}: {h['datos'][0][0]} a {h['datos'][-1][0]}, {comparar(id_, h)}", flush=True)
            todo[id_] = h
        almacen.escribir("historia.json", todo, ESTADO)


if __name__ == "__main__":
    main(sys.argv[1:])
