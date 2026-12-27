"""Cuentas nacionales trimestrales (CNT), Excel oficiales del Banco Central del Ecuador (BCE).

El BCE publica primero estos archivos. BCEData y las series diarias, con las mismas cifras, los reciben días después:
el tercer trimestre de 2026 salió aquí el 24 de diciembre y el 27 todavía no estaba en ellas.
Cada edición trae la serie completa desde 2000 y revisa los trimestres del año en curso.
"""
from __future__ import annotations

import io
import re

from openpyxl import load_workbook

from .bcedata import ROMANOS, normalizar
from .red import ErrorDeFuente, pedir

SITIO = "https://contenido.bce.fin.ec"
INDICE = f"{SITIO}/boletin-de-cuentas-nacionales-trimestrales/"
# Todas las hojas son índices de volumen encadenados con ajuste estacional: _vQ frente al trimestre anterior, _vY frente a un año antes.
GASTO = {"pib": "pib", "gasto de consumo final hogares": "consumo-hogares", "gasto de consumo final gobierno": "consumo-gobierno", "fbkf": "inversion",
         "exportaciones": "exportaciones", "importaciones": "importaciones"}


def leer_hoja(libro, hoja: str, columnas: dict[str, str]) -> dict[str, list]:
    """{clave: [["2026-T3", variación], ...]}. `columnas`: inicio del encabezado y clave."""
    if hoja not in libro.sheetnames:
        raise ErrorDeFuente(f"CNT: falta la hoja {hoja}")
    filas = list(libro[hoja].iter_rows(values_only=True))
    i = next((n for n, f in enumerate(filas) if f and normalizar(str(f[0] or "")) in ("industrias", "variables")), None)
    if i is None:
        raise ErrorDeFuente(f"CNT: falta el encabezado de {hoja}")
    encabezado, salida = [normalizar(str(x or "")) for x in filas[i]], {}
    for texto, clave in columnas.items():
        j = [n for n, c in enumerate(encabezado) if c == texto or texto != "pib" and c.startswith(texto)]
        if len(j) != 1:
            raise ErrorDeFuente(f"CNT: la columna {texto!r} aparece {len(j)} veces en {hoja}")
        datos = []
        for f in filas[i + 1:]:
            m = re.match(r"(\d{4})\.(iv|i{1,3})\b", normalizar(str(f[0] or "")))
            if m and isinstance(f[j[0]], (int, float)):
                datos.append([f"{m[1]}-T{ROMANOS[m[2]]}", float(f[j[0]])])
        salida[clave] = datos
    return salida


def interpretar(gasto: bytes, industrias: bytes, columnas: dict[str, str], edicion: str) -> dict[str, list]:
    """Variaciones trimestrales del gasto y de cada industria, y variación interanual del PIB ("pib-interanual")."""
    g, v = (load_workbook(io.BytesIO(x), data_only=True, read_only=True) for x in (gasto, industrias))
    salida = leer_hoja(g, "Dem_Ivol_ajus_vQ", GASTO)
    salida["pib-interanual"] = leer_hoja(g, "Dem_Ivol_ajus_vY", {"pib": "pib"})["pib"]
    por_industria = leer_hoja(v, "Of_Ivol_ajus_agr_vQ", {**columnas, "pib": "pib"})
    a, b = dict(salida["pib"]), dict(por_industria.pop("pib"))
    if set(a) != set(b) or any(abs(a[p] - b[p]) > 1e-6 for p in a):
        raise ErrorDeFuente("CNT: el PIB del archivo de gasto no coincide con el de industrias")
    salida |= por_industria
    if malos := {k: d[-1][0] if d else "vacía" for k, d in salida.items() if not d or d[-1][0] != edicion}:
        raise ErrorDeFuente(f"CNT: la edición de {edicion} no termina en ese trimestre: {malos}")
    return salida


def ultima_edicion(pagina: str) -> tuple[str, str, str]:
    """(enlace de gasto, enlace de industrias, trimestre) de la edición más reciente que trae los dos archivos."""
    ediciones: dict[tuple[int, str], dict[str, str]] = {}
    for url, tipo, numero, corte in re.findall(r'href="([^"]*/(tou|vab)_(\d+)_(\d{4}0[1-4])\.xlsx)"', pagina):
        ediciones.setdefault((int(numero), corte), {})[tipo] = url if url.startswith("http") else SITIO + url
    completas = [k for k, v in ediciones.items() if set(v) == {"tou", "vab"}]
    if not completas:
        raise ErrorDeFuente("CNT: la página no enlaza los Excel de gasto y de industrias")
    n = max(completas)
    return ediciones[n]["tou"], ediciones[n]["vab"], f"{n[1][:4]}-T{n[1][-1]}"


def descargar(columnas: dict[str, str]) -> dict[str, list]:
    gasto, industrias, edicion = ultima_edicion(pedir(INDICE).text)
    return interpretar(pedir(gasto, limite=120).content, pedir(industrias, limite=120).content, columnas, edicion)
