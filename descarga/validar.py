"""Validación de una serie nueva frente a la guardada, antes de reemplazarla."""
from __future__ import annotations

import math
from datetime import date

from . import periodos


def validar(nueva: dict, previa: dict | None, *, hoy: date | None = None,
            rango: tuple[float, float] | None = None) -> list[str]:
    """Devuelve la lista de problemas. Lista vacía significa que la serie puede publicarse."""
    hoy = hoy or date.today()
    datos, f = nueva["datos"], nueva["frecuencia"]
    problemas = []
    if sum(v is not None for _, v in datos) < 2:
        return ["la serie llegó vacía o con menos de dos observaciones"]

    claves = [p for p, _ in datos]
    malos = [p for p in claves if not periodos.valido(p, f)]
    if malos:
        return [f"periodo con formato inesperado: {malos[0]!r}"]
    if len(set(claves)) != len(claves):
        problemas.append("hay periodos repetidos")
    if claves != sorted(claves):
        problemas.append("los periodos no están en orden")
    if periodos.inicio(max(claves)) > hoy:
        problemas.append(f"hay un periodo futuro: {max(claves)}")

    for p, v in datos:
        if v is None:
            continue
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
            problemas.append(f"valor no numérico en {p}")
            break
        if rango and not rango[0] <= v <= rango[1]:
            problemas.append(f"valor fuera del rango admisible en {p}: {v}")
            break
    if problemas or not previa:
        return problemas

    antes = {p: v for p, v in previa["datos"] if v is not None}
    ahora = {p: v for p, v in datos if v is not None}
    if not antes:
        return problemas
    if max(ahora) < max(antes):
        problemas.append(f"el último dato retrocede de {max(antes)} a {max(ahora)}")
    if len(ahora) < 0.97 * len(antes):
        problemas.append(f"la serie se acorta de {len(antes)} a {len(ahora)} observaciones")
    comunes = [p for p in antes if p in ahora]
    if len(comunes) >= 8:
        escala = max(abs(antes[p]) for p in comunes) or 1
        saltos = sum(abs(ahora[p] - antes[p]) > 0.5 * max(abs(antes[p]), 0.05 * escala) for p in comunes)
        if saltos > 0.3 * len(comunes):
            problemas.append("más del 30 % de la historia cambia en más de la mitad: posible cambio de unidad o de serie")
    return problemas
