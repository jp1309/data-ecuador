"""Instituto Nacional de Estadística y Censos (INEC): tabulados mensuales de empleo.

Fuente: Encuesta Nacional de Empleo, Desempleo y Subempleo (ENEMDU). Cada mes tiene una página
con un Excel que contiene la serie completa desde 2007.
"""
from __future__ import annotations

import html
import io
import re
from datetime import date

from openpyxl import load_workbook

from .bcedata import MESES, normalizar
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
