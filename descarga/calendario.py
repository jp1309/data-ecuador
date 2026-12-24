"""Calendario de publicaciones del Banco Central del Ecuador (BCE).

El CSV incluye nombres y correos de funcionarios. Aquí se lee solo una lista cerrada de columnas:
nada más llega a memoria ni al sitio.
"""
from __future__ import annotations

import csv
import io
import re
from datetime import date

from .bcedata import MESES, normalizar
from .red import ErrorDeFuente, pedir

URL = "https://contenido.bce.fin.ec/documentos/CalendarioEstadistico/calendario_publicaciones.csv"
PERMITIDAS = {"NOMBRE DE LA PUBLICACIÓN": "nombre", "TIPO DE PUBLICACIÓN": "tipo", "PERIODICIDAD": "periodicidad",
              "PERÍODO DE REFERENCIA": "referencia", "FECHA DE CORTE": "corte", "FECHA": "fecha",
              "Categoría de Publicaciones": "categoria", "Enlace": "enlace"}
ROMANOS = {"i": 1, "ii": 2, "iii": 3, "iv": 4}


def _fecha(t: str) -> str | None:
    m = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{4})", t.strip())
    return date(int(m[3]), int(m[2]), int(m[1])).isoformat() if m else None


def periodo_referencia(texto: str, corte: str = "") -> str | None:
    """"octubre de 2026" → 2026-10; "2026.III Trimestre" → 2026-T3; "semana anterior" → fecha de corte."""
    t = normalizar(texto)
    m = re.search(r"(\d{4})\.?\s*(iv|i{1,3}) trim", t) or None
    if m:
        return f"{m[1]}-T{ROMANOS[m[2]]}"
    m = re.search(r"\b(iv|i{1,3}) trimestre (?:de )?(\d{4})", t)
    if m:
        return f"{m[2]}-T{ROMANOS[m[1]]}"
    m = re.fullmatch(r"([a-z]{3})[a-z]*\.?(?: de | |-)(\d{4}|\d{2})", t)
    if m and m[1] in MESES:
        return f"{int(m[2]) % 100 + 2000}-{MESES[m[1]]:02d}"
    if "semana" in t:
        return _fecha(corte)
    return t if re.fullmatch(r"\d{4}", t) else None


def interpretar(texto: str) -> list[dict]:
    lector = csv.reader(io.StringIO(texto.lstrip("\ufeff")), delimiter=";")
    encabezado = [c.strip() for c in next(lector)]
    falta = [c for c in PERMITIDAS if c not in encabezado]
    if falta:
        raise ErrorDeFuente(f"Calendario: faltan columnas {falta}")
    indices = {clave: encabezado.index(col) for col, clave in PERMITIDAS.items()}
    eventos = []
    for fila in lector:
        if len(fila) != len(encabezado):
            continue
        e = {k: " ".join(fila[i].split()) for k, i in indices.items()}
        corte, e["fecha"] = e.pop("corte"), _fecha(e["fecha"])
        if not e["fecha"] or not e["nombre"]:
            continue
        if any("@" in v for v in e.values()):
            raise ErrorDeFuente("Calendario: apareció un correo en una columna pública")
        if not e["enlace"].startswith("https://"):
            e["enlace"] = ""
        e["periodo"] = periodo_referencia(e["referencia"], corte)
        eventos.append(e)
    if len(eventos) < 50:
        raise ErrorDeFuente(f"Calendario: solo {len(eventos)} publicaciones legibles")
    return sorted(eventos, key=lambda e: (e["fecha"], e["nombre"]))


def descargar() -> list[dict]:
    r = pedir(URL)
    return interpretar(r.content.decode("utf-8-sig"))
