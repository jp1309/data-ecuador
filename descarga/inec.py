"""Instituto Nacional de Estadística y Censos (INEC): empleo, pobreza y canasta básica.

Fuente: Encuesta Nacional de Empleo, Desempleo y Subempleo (ENEMDU). Cada mes tiene una página
con un Excel que contiene la serie completa desde 2007.
"""
from __future__ import annotations

import html
import io
import re
import zipfile
from datetime import date

from openpyxl import load_workbook

from .bcedata import MESES, ROMANOS, normalizar
from .periodos import desplazar
from .red import ErrorDeFuente, pedir

SITIO = "https://www.ecuadorencifras.gob.ec"
NOMBRES = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split()
INDICADORES = {"empleo adecuado/pleno (%)": "adecuado", "desempleo (%)": "desempleo", "subempleo (%)": "subempleo",
               "empleo no remunerado (%)": "no-remunerado", "otro empleo no pleno(%)": "otro-no-pleno",
               "participacion global (%)": "participacion", "empleo bruto (%)": "ocupacion"}
AMBITOS = ["nacional", "urbano", "rural", "hombres", "mujeres"]


def interpretar(contenido: bytes) -> dict[str, list]:
    """{"adecuado-nacional": [[mes, tasa], ...], ...} a partir de la hoja de tasas."""
    libro = load_workbook(io.BytesIO(contenido), data_only=True, read_only=True)
    hoja = next((h for h in libro.worksheets if "tasas" in normalizar(h.title)), None)
    if hoja is None:
        raise ErrorDeFuente("INEC: el Excel no tiene hoja de tasas")
    filas = [f[:8] for f in hoja.iter_rows(values_only=True, max_col=8)]
    i = next((n for n, f in enumerate(filas) if f[1] and normalizar(str(f[1])) == "periodo"), None)
    if i is None or [normalizar(str(x)) for x in filas[i + 1][3:8]] != ["total", "urbana", "rural", "hombre", "mujer"]:
        raise ErrorDeFuente("INEC: el encabezado de la hoja de tasas cambió")
    salida: dict[str, list] = {}
    for f in filas[i + 2:]:
        clave = INDICADORES.get(normalizar(str(f[2] or "")))
        if not clave:
            continue
        if isinstance(f[1], date):  # algunos meses vienen como fecha y no como texto
            mes = f"{f[1].year}-{f[1].month:02d}"
        else:
            m = re.fullmatch(r"([a-z]{3})[a-z]*[-. ]+(\d{2}|\d{4})", normalizar(str(f[1])))
            if not m or m[1] not in MESES:
                raise ErrorDeFuente(f"INEC: periodo con formato nuevo ({f[1]!r})")
            mes = f"{int(m[2]) % 100 + 2000}-{MESES[m[1]]:02d}"
        for ambito, v in zip(AMBITOS, f[3:8]):
            salida.setdefault(f"{clave}-{ambito}", []).append([mes, float(v) if isinstance(v, (int, float)) else None])
    if len(salida) != len(INDICADORES) * len(AMBITOS):
        raise ErrorDeFuente("INEC: no aparecen todos los indicadores esperados")
    return {k: sorted(v) for k, v in salida.items()}


TRIMESTRAL = f"{SITIO}/enemdu-trimestral/"
DOMINIOS = {"total": "nacional", "urbana": "urbano", "rural": "rural", "quito": "quito", "guayaquil": "guayaquil", "cuenca": "cuenca", "machala": "machala", "ambato": "ambato"}
IND_TRIMESTRE = {"empleo adecuado/pleno (%)": "adecuado", "desempleo (%)": "desempleo", "subempleo (%)": "subempleo"}


def interpretar_trimestral(contenido: bytes) -> dict[str, list]:
    """{"adecuado-quito": [["2026-T3", tasa], ...], ...} a partir de la hoja de tasas por trimestre."""
    libro = load_workbook(io.BytesIO(contenido), data_only=True, read_only=True)
    hoja = next((h for h in libro.worksheets if "tasas" in normalizar(h.title)), None)
    filas = list(hoja.iter_rows(values_only=True)) if hoja else []
    i = next((n for n, f in enumerate(filas) if f and normalizar(str(f[0] or "")) == "trimestre"), None)
    if i is None:
        raise ErrorDeFuente("INEC trimestral: no aparece la hoja de tasas con su encabezado")
    encabezado = [normalizar(str(x or "")) for x in filas[i + 1]]
    if not set(DOMINIOS) <= set(encabezado):
        raise ErrorDeFuente("INEC trimestral: faltan dominios en el encabezado")
    salida: dict[str, list] = {}
    for f in filas[i + 2:]:
        clave = IND_TRIMESTRE.get(normalizar(str(f[1] or "")))
        if not clave:
            continue
        m = re.fullmatch(r"(iv|i{1,3}) ?- ?(\d{4})", normalizar(str(f[0] or "")))
        if not m:
            raise ErrorDeFuente(f"INEC trimestral: periodo con formato nuevo ({f[0]!r})")
        for texto, dominio in DOMINIOS.items():
            v = f[encabezado.index(texto)]
            salida.setdefault(f"{clave}-{dominio}", []).append([f"{m[2]}-T{ROMANOS[m[1]]}", float(v) if isinstance(v, (int, float)) else None])
    if len(salida) != len(DOMINIOS) * len(IND_TRIMESTRE):
        raise ErrorDeFuente("INEC trimestral: no aparecen todos los indicadores esperados")
    return {k: sorted(v) for k, v in salida.items()}


def empleo_trimestral() -> dict[str, list]:
    enlaces = re.findall(r'href="([^"]+/(\d{4})_(I{1,3}|IV)_trimestre_Tabulados[^"/]*\.xlsx)"', pedir(TRIMESTRAL).text, re.I)
    if not enlaces:
        raise ErrorDeFuente("INEC trimestral: la página no enlaza el Excel de tabulados")
    url = max(enlaces, key=lambda x: (x[1], ROMANOS[x[2].lower()]))[0]
    return interpretar_trimestral(pedir(html.unescape(url), limite=120).content)


def empleo(hoy: date | None = None) -> tuple[dict[str, list], str]:
    """Busca el tabulado más reciente, desde el mes actual hacia atrás."""
    hoy = hoy or date.today()
    mes = f"{hoy.year}-{hoy.month:02d}"
    errores = []
    for atras in range(6):
        p = desplazar(mes, -atras, "M")
        pagina = f"{SITIO}/empleo-{NOMBRES[int(p[5:]) - 1]}-{p[:4]}/"
        try:
            texto = pedir(pagina).text
        except ErrorDeFuente as e:
            errores.append(str(e))
            continue
        enlaces = [html.unescape(u) for u in re.findall(r'href="([^"]+)"', texto)]
        excel = [u for u in enlaces if re.search(rf"/{p[:4]}{p[5:]}_Tabulados[^/]*\.xlsx?$", u, re.I)]
        if excel:
            datos = interpretar(pedir(excel[0], limite=120).content)
            if datos["adecuado-nacional"][-1][0] != p:
                raise ErrorDeFuente(f"INEC: el Excel de {p} termina en {datos['adecuado-nacional'][-1][0]}")
            return datos, pagina
    raise ErrorDeFuente("INEC: no se encontró el Excel de empleo en los últimos seis meses. " + "; ".join(errores[:2]))


CANASTA = f"{SITIO}/canasta/"
POBREZA = f"{SITIO}/pobreza-por-ingresos/"
HOJAS_POBREZA = {"1.1.1.": "pobreza-nacional", "1.1.2.": "pobreza-urbana", "1.1.3.": "pobreza-rural", "1.2.1.": "pobreza-extrema-nacional", "1.2.2.": "pobreza-extrema-urbana",
                 "1.2.3.": "pobreza-extrema-rural", "2.1.": "gini-nacional", "2.2.": "gini-urbano", "2.3.": "gini-rural"}


def interpretar_canasta(contenido: bytes) -> list:
    """[[mes, costo en USD], ...] de la hoja con un año por fila y un mes por columna."""
    libro = load_workbook(io.BytesIO(contenido), data_only=True, read_only=True)
    hoja = next((h for h in libro.worksheets if "costo_serie" in normalizar(h.title)), None)
    filas = list(hoja.iter_rows(values_only=True)) if hoja else []
    i = next((n for n, f in enumerate(filas) if f and normalizar(str(f[0] or "")) == "periodo"), None)
    if i is None or [normalizar(str(x)) for x in filas[i][1:13]] != NOMBRES:
        raise ErrorDeFuente("INEC canasta: cambió el encabezado de la serie histórica")
    datos = [[f"{f[0]}-{m:02d}", float(v)] for f in filas[i + 1:] if re.fullmatch(r"\d{4}", str(f[0] or "")) for m, v in enumerate(f[1:13], 1) if isinstance(v, (int, float))]
    if not datos:
        raise ErrorDeFuente("INEC canasta: la serie llegó vacía")
    return sorted(datos)


def canasta() -> list:
    enlaces = re.findall(r'href="([^"]+/DECON_01_CFBC_costo_var_nacional_(\d{4})_(\d{2})\.xlsx)"', pedir(CANASTA).text)
    if not enlaces:
        raise ErrorDeFuente("INEC canasta: la página no enlaza el Excel con la serie histórica")
    url, anio, mes = max(enlaces, key=lambda x: x[1:])
    datos = interpretar_canasta(pedir(html.unescape(url), limite=120).content)
    if datos[-1][0] != f"{anio}-{mes}":
        raise ErrorDeFuente(f"INEC canasta: el Excel de {anio}-{mes} termina en {datos[-1][0]}")
    return datos


def interpretar_pobreza(contenido: bytes) -> dict[str, list]:
    """{"pobreza-nacional": [["2026-06", tasa], ...], ...}. Cada hoja lista los junios y después los diciembres."""
    libro = load_workbook(io.BytesIO(contenido), data_only=True, read_only=True)
    salida = {}
    for hoja in libro.worksheets:
        id_ = next((v for k, v in HOJAS_POBREZA.items() if hoja.title.strip().startswith(k)), None)
        if not id_:
            continue
        filas, mes, datos = [f[:4] for f in hoja.iter_rows(values_only=True, max_col=4)], None, []
        i = next((n for n, f in enumerate(filas) if f[1] and normalizar(str(f[1])) == "periodo"), None)
        esperado = "gini" if id_.startswith("gini") else "incidencia"
        if i is None or esperado not in normalizar(str(filas[i][3] or "")):
            raise ErrorDeFuente(f"INEC pobreza: cambió el encabezado de la hoja {hoja.title!r}")
        for f in filas[i + 1:]:
            mes = {"junio": "06", "diciembre": "12"}.get(normalizar(str(f[1] or "")), mes)
            anio = re.match(r"\s*(20\d\d)\b", str(f[2] or ""))
            if mes and anio and isinstance(f[3], (int, float)):  # "-": sin representatividad en ese dominio
                datos.append([f"{anio[1]}-{mes}", float(f[3])])
        salida[id_] = sorted(datos)
    if set(salida) != set(HOJAS_POBREZA.values()) or not all(salida.values()) or len({d[-1][0] for d in salida.values()}) != 1:
        raise ErrorDeFuente("INEC pobreza: faltan hojas o no terminan en el mismo periodo")
    return salida


def pobreza() -> dict[str, list]:
    enlaces = re.findall(r'href="([^"]+/(20\d\d)/([^/"]+)/tabulados_pobreza[^/"]*\.zip)"', pedir(POBREZA).text, re.I)
    if not enlaces:
        raise ErrorDeFuente("INEC pobreza: la página no enlaza los tabulados")
    url = max(enlaces, key=lambda x: (x[1], NOMBRES.index(normalizar(x[2])) if normalizar(x[2]) in NOMBRES else -1))[0]
    with zipfile.ZipFile(io.BytesIO(pedir(html.unescape(url), limite=120).content)) as z:
        nombre = next((n for n in z.namelist() if n.lower().endswith(".xlsx")), None)
        if not nombre:
            raise ErrorDeFuente("INEC pobreza: el archivo comprimido no trae un Excel")
        return interpretar_pobreza(z.read(nombre))
