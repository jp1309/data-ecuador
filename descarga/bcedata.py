"""Lectura de BCEData, el servicio de series del Banco Central del Ecuador (BCE).

No se halló documentación pública del servicio. Todo lo que se sabe de su formato vive en
este módulo: si cambia, se corrige aquí y en tests/test_bcedata.py.

Formato observado en /grid:
  {"columns": ["Ago 2026", ...],
   "rows": [{"tipo": "Series", "token": base64("805:<firma>"), "label": ..., "ruta": ...,
             "values": {"Ago 2026": 12067.46, ...}}]}
El número al inicio del token identifica la serie; la firma que le sigue no se usa.
"""
from __future__ import annotations

import base64
import re
import unicodedata
from datetime import date

from .red import ErrorDeFuente, pedir

BASE = "https://contenido.bce.fin.ec/wp-json/bcedata/v1"
PORTAL = "https://contenido.bce.fin.ec/bcedata/"
FRECUENCIAS = {"Mensual": "M", "Trimestral": "T", "Anual": "A", "Semanal": "S"}
MESES = {m: i + 1 for i, m in enumerate("ene feb mar abr may jun jul ago sep oct nov dic".split())} | {"set": 9}
ROMANOS = {"i": 1, "ii": 2, "iii": 3, "iv": 4}
PATRONES = {"A": r"^(\d{4})$", "T": r"^(\d{4})-(iv|i{1,3})$", "M": r"^([a-z]{3}) (\d{4})$",
            "S": r"^([a-z]{3}) (\d{4}) \(\d{1,2}(?: [a-z]{3})? al (\d{1,2})(?: ([a-z]{3}))?(?: (\d{4}))?\)$"}


def normalizar(texto: str) -> str:
    t = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode().lower()
    return re.sub(r"\s+", " ", t).strip()


def id_serie(token: str) -> int:
    try:
        return int(base64.b64decode(token + "=" * (-len(token) % 4)).decode().split(":")[0])
    except ValueError as e:
        raise ErrorDeFuente(f"BCEData: token con formato nuevo ({token[:20]})") from e


def periodo(columna: str | int, frecuencia: str) -> str:
    """Convierte el encabezado de columna al periodo del portal.

    Formatos observados: "Nov 2026" (mensual), "2026-II" (trimestral), 2025 (anual, número)
    y "Nov 2026 (19 al 25)" o "Dic 2022 (29 dic al 04 ene 2023)" (semanal: se toma el último día).
    """
    t = normalizar(str(columna))
    m = re.match(PATRONES[frecuencia], t)
    if m:
        if frecuencia == "A":
            return m[1]
        if frecuencia == "T":
            return f"{m[1]}-T{ROMANOS[m[2]]}"
        if m[1] in MESES:
            if frecuencia == "S":
                return date(int(m[5] or m[2]), MESES[m[4] or m[1]], int(m[3])).isoformat()
            return f"{m[2]}-{MESES[m[1]]:02d}"
    raise ErrorDeFuente(f"BCEData: columna con formato nuevo ({columna!r}, frecuencia {frecuencia})")


def _json(url: str, params: dict | None = None):
    r = pedir(url, params=params, limite=120)
    try:
        return r.json()
    except ValueError as e:
        raise ErrorDeFuente(f"BCEData: respuesta que no es JSON en {url}") from e


def estructura(grupo: int) -> dict:
    d = _json(f"{BASE}/bundle/{grupo}")
    falta = {"context", "unidades", "range_by_freq", "rows"} - set(d)
    if falta:
        raise ErrorDeFuente(f"BCEData: /bundle/{grupo} no trae {sorted(falta)}")
    return d


def interpretar(grid: dict, frecuencia: str) -> dict[int, dict]:
    """{id: {"etiqueta", "ruta", "datos": [[periodo, valor], ...]}}. Un valor ausente queda como None."""
    if not isinstance(grid, dict) or not isinstance(grid.get("columns"), list) or not isinstance(grid.get("rows"), list):
        raise ErrorDeFuente("BCEData: /grid no trae columns y rows")
    # En los cuadros anuales las columnas llegan como número y las claves de "values" como texto.
    periodos = {str(c): periodo(c, frecuencia) for c in grid["columns"]}
    if len(set(periodos.values())) != len(periodos):
        raise ErrorDeFuente("BCEData: dos columnas corresponden al mismo periodo")
    salida = {}
    for fila in grid["rows"]:
        if fila.get("tipo") != "Series":
            continue
        valores = fila.get("values") or {}
        datos = []
        for c in sorted(periodos, key=periodos.get):
            v = valores.get(c)
            if isinstance(v, str):
                try:
                    v = float(v) if v.strip() else None
                except ValueError as e:
                    raise ErrorDeFuente(f"BCEData: valor no numérico {v!r} en {fila.get('label')!r}") from e
            datos.append([periodos[c], v])
        while datos and datos[0][1] is None:
            datos.pop(0)
        while datos and datos[-1][1] is None:
            datos.pop()
        salida[id_serie(fila["token"])] = {"etiqueta": " ".join(fila["label"].split()), "ruta": fila.get("ruta") or "", "datos": datos}
    if not any(s["datos"] for s in salida.values()):
        raise ErrorDeFuente("BCEData: el cuadro llegó sin ningún valor")
    return salida


def cuadro(grupo: int, frecuencia: str, unidad: str, estr: dict | None = None) -> dict[int, dict]:
    """Descarga un cuadro completo. `frecuencia` y `unidad` con el texto exacto de /bundle."""
    estr = estr or estructura(grupo)
    if unidad not in estr["unidades"].get(frecuencia, []):
        raise ErrorDeFuente(f"BCEData: el cuadro {grupo} ya no ofrece la unidad {unidad!r} en frecuencia {frecuencia}")
    r = estr["range_by_freq"][frecuencia]
    grid = _json(f"{BASE}/grid", {"id_grupo": grupo, "frecuencia": frecuencia, "unidad": unidad,
                                  "desde": r["minYm"], "hasta": r["maxYm"]})
    return interpretar(grid, FRECUENCIAS[frecuencia])
