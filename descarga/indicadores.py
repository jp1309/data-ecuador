"""Fichas de indicadores del Banco Central del Ecuador (BCE): datos diarios y de alta frecuencia.

Son los archivos JSON que alimentan las ventanas "Series de Datos" de la portada de información
económica del BCE. Cada archivo trae varias series mezcladas; aquí se separan por `Indicador`.
"""
from __future__ import annotations

from datetime import date

from .bcedata import normalizar
from .red import ErrorDeFuente, pedir

PORTAL = "https://contenido.bce.fin.ec/"
BASE = PORTAL + "wp-content/uploads/ESTADISTICAS-ECONOMICAS/indicadores/"


def _periodo(fecha: str, frecuencia: str) -> str:
    d = date.fromisoformat(fecha[:10])
    return {"D": d.isoformat(), "M": f"{d.year}-{d.month:02d}", "T": f"{d.year}-T{(d.month + 2) // 3}"}[frecuencia]


def interpretar(contenido: dict, series: list[dict], frecuencia: str) -> dict[str, list]:
    """{id: [[periodo, valor], ...]}. `series` trae id, indicador, medida y, si aplica, habiles.

    habiles: la fuente repite el último valor en sábados y domingos; esos dos días se omiten.
    """
    if not isinstance(contenido, dict) or len(contenido) != 1 or not isinstance(next(iter(contenido.values())), list):
        raise ErrorDeFuente("Indicadores del BCE: el archivo cambió de estructura")
    filas = next(iter(contenido.values()))
    salida = {}
    for s in series:
        datos: dict[str, float] = {}
        for f in filas:
            if f.get("Indicador") != s["indicador"] or f.get("Valor") in (None, ""):
                continue
            if normalizar(f["Medida"]) != normalizar(s["medida"]):
                raise ErrorDeFuente(f"Indicadores del BCE: {s['indicador']} cambió de unidad a {f['Medida']!r}")
            p = _periodo(f["Fecha"], frecuencia)
            v = float(str(f["Valor"]).strip())
            if s.get("habiles") and date.fromisoformat(p).weekday() >= 5:
                continue
            if datos.get(p, v) != v:
                raise ErrorDeFuente(f"Indicadores del BCE: {s['indicador']} trae dos valores para {p}")
            datos[p] = v
        if not datos:
            raise ErrorDeFuente(f"Indicadores del BCE: no aparece {s['indicador']!r}")
        salida[s["id"]] = [[p, datos[p]] for p in sorted(datos)]
    return salida


def descargar(archivo: str, series: list[dict], frecuencia: str) -> dict[str, list]:
    try:
        contenido = pedir(BASE + archivo, limite=90).json()
    except ValueError as e:
        raise ErrorDeFuente(f"Indicadores del BCE: {archivo} no es JSON") from e
    return interpretar(contenido, series, frecuencia)
