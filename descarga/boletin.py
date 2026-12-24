"""Boletín Monetario Semanal del Banco Central del Ecuador (BCE), en PDF.

Respaldo del Reporte Monetario Semanal: cuando el Excel de una semana llega vacío, el PDF de esa misma
fecha trae los saldos con un decimal. Solo se aceptan si coinciden con las semanas que ya se conocen.
"""
from __future__ import annotations

import io
import logging
import re
from datetime import date

from .bcedata import MESES, normalizar
from .red import ErrorDeFuente, pedir

SITIO = "https://contenido.bce.fin.ec"
INDICE = f"{SITIO}/boletin-monetario-semanal-indices/"
# tabla: {clave en estado/semanal.json: inicio de la fila}
TABLAS = {1: {"divisas": "posicion neta en divisas", "oro": "oro"},
          3: {"vista": "depositos a la vista", "cuasidinero": "cuasidinero", "ahorro": "depositos de ahorro", "plazo": "depositos a plazo fijo"}}
FECHA = re.compile(r"(\d{1,2})-([a-z]{3})[a-z]*\.?-(\d{4})")
VALOR = re.compile(r"-?\d{1,3}(?:\.\d{3})*,\d")


def interpretar(texto: str) -> dict[str, dict[str, float]]:
    """{clave: {fecha: saldo}} de las tablas 1 (reservas) y 3 (otras sociedades de depósito)."""
    salida = {}
    partes = re.split(r"(?=Tabla \d\.)", texto)
    for n, filas in TABLAS.items():
        tabla = next((p for p in partes if p.startswith(f"Tabla {n}.")), None)
        if tabla is None:
            raise ErrorDeFuente(f"Boletín semanal: falta la tabla {n}")
        lineas = [normalizar(x) for x in tabla.splitlines()]
        fechas = next((FECHA.findall(x) for x in lineas if len(FECHA.findall(x)) >= 3), None)
        if not fechas or any(m not in MESES for _, m, _ in fechas):
            raise ErrorDeFuente(f"Boletín semanal: no se leen las fechas de la tabla {n}")
        dias = [date(int(a), MESES[m], int(d)).isoformat() for d, m, a in fechas]
        for clave, inicio in filas.items():
            fila = next((x for x in lineas if x.startswith(inicio) and VALOR.search(x)), "")
            valores = [float(v.replace(".", "").replace(",", ".")) for v in VALOR.findall(fila)][:len(dias)]
            if len(valores) != len(dias):
                raise ErrorDeFuente(f"Boletín semanal: la fila {inicio!r} no tiene un valor por fecha")
            salida[clave] = dict(zip(dias, valores))
    return salida


def comprobar(nuevo: dict[str, dict[str, float]], conocido: dict[str, dict[str, float]]) -> dict[str, dict[str, float]]:
    """Semanas que faltan. Falla si alguna semana ya conocida no coincide al decimal, o si no hay ninguna para comparar."""
    faltan = {}
    for clave, d in nuevo.items():
        antes = conocido.get(clave, {})
        comunes = [p for p in d if p in antes]
        malos = [p for p in comunes if abs(d[p] - antes[p]) > 0.06]
        if malos or not comunes:
            raise ErrorDeFuente(f"Boletín semanal: {clave} no coincide con el reporte en {malos or 'ninguna semana común'}")
        faltan[clave] = {p: v for p, v in d.items() if p not in antes}
    return faltan


def enlaces() -> dict[date, str]:
    salida = {}
    for u, d, m, a in re.findall(r'href="([^"]*IMS_\d+_(\d{2})(\d{2})(\d{4})[^"/]*\.pdf)"', pedir(INDICE).text):
        salida[date(int(a), int(m), int(d))] = u if u.startswith("http") else SITIO + u
    return salida


def leer(url: str) -> dict[str, dict[str, float]]:
    from pypdf import PdfReader  # solo hace falta cuando un Excel llega vacío
    logging.getLogger("pypdf").setLevel(logging.ERROR)
    paginas = PdfReader(io.BytesIO(pedir(url, limite=120).content)).pages
    return interpretar("\n".join(p.extract_text(extraction_mode="layout") for p in paginas))
