"""Lectura y escritura de los datos publicados. Escribe de forma atómica y solo si algo cambió."""
from __future__ import annotations

import json
import os
import tempfile
from datetime import date
from pathlib import Path

from .validar import validar

RAIZ = Path(__file__).resolve().parent.parent / "sitio" / "datos"


def leer(ruta: str, raiz: Path | None = None):
    archivo = (raiz or RAIZ) / ruta
    return json.loads(archivo.read_text("utf-8")) if archivo.exists() else None


def escribir(ruta: str, contenido, raiz: Path | None = None) -> bool:
    archivo = (raiz or RAIZ) / ruta
    archivo.parent.mkdir(parents=True, exist_ok=True)
    texto = json.dumps(contenido, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n"
    if archivo.exists() and archivo.read_text("utf-8") == texto:
        return False
    fd, temporal = tempfile.mkstemp(dir=archivo.parent, suffix=".tmp")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(texto)
    os.chmod(temporal, 0o644)
    os.replace(temporal, archivo)
    return True


def guardar_serie(serie: dict, *, hoy: date | None = None, rango=None, raiz: Path | None = None) -> list[str]:
    """Valida y publica. Si hay problemas no toca el archivo anterior y los devuelve.

    `consultado` es el día de la última descarga válida; `actualizado`, el día en que
    este portal vio cambiar los datos por última vez.
    """
    hoy = hoy or date.today()
    ruta = f"series/{serie['id']}.json"
    previa = leer(ruta, raiz)
    problemas = validar(serie, previa, hoy=hoy, rango=rango)
    if problemas:
        return problemas
    igual = previa is not None and previa["datos"] == [list(d) for d in serie["datos"]]
    serie = {**serie, "consultado": hoy.isoformat(),
             "actualizado": previa["actualizado"] if igual else hoy.isoformat()}
    escribir(ruta, serie, raiz)
    return []
