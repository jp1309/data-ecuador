"""Periodos en texto ordenable: A 2026, T 2026-T3, M 2026-11, S y D 2026-11-27. Semestral (B): el mes de la medición, 2026-06 o 2026-12."""
from __future__ import annotations

import calendar
import re
from datetime import date, timedelta

PATRON = {
    "A": re.compile(r"^\d{4}$"),
    "T": re.compile(r"^\d{4}-T[1-4]$"),
    "M": re.compile(r"^\d{4}-(0[1-9]|1[0-2])$"),
    "B": re.compile(r"^\d{4}-(06|12)$"),
    "S": re.compile(r"^\d{4}-\d{2}-\d{2}$"),
    "D": re.compile(r"^\d{4}-\d{2}-\d{2}$"),
}


def valido(periodo: str, frecuencia: str) -> bool:
    if not PATRON[frecuencia].match(periodo):
        return False
    if frecuencia in "SD":
        try:
            date.fromisoformat(periodo)
        except ValueError:
            return False
    return True


def fin(periodo: str) -> date:
    """Último día que cubre el periodo."""
    if len(periodo) == 4:
        return date(int(periodo), 12, 31)
    if "T" in periodo:
        mes = int(periodo[-1]) * 3
        return date(int(periodo[:4]), mes, calendar.monthrange(int(periodo[:4]), mes)[1])
    if len(periodo) == 7:
        a, m = int(periodo[:4]), int(periodo[5:])
        return date(a, m, calendar.monthrange(a, m)[1])
    return date.fromisoformat(periodo)


def inicio(periodo: str) -> date:
    if len(periodo) == 4:
        return date(int(periodo), 1, 1)
    if "T" in periodo:
        return date(int(periodo[:4]), int(periodo[-1]) * 3 - 2, 1)
    if len(periodo) == 7:
        return date(int(periodo[:4]), int(periodo[5:]), 1)
    return date.fromisoformat(periodo)


def desplazar(periodo: str, pasos: int, frecuencia: str) -> str:
    """Mueve un periodo n pasos dentro de su propia frecuencia."""
    if frecuencia == "A":
        return str(int(periodo) + pasos)
    if frecuencia == "T":
        n = int(periodo[:4]) * 4 + int(periodo[-1]) - 1 + pasos
        return f"{n // 4}-T{n % 4 + 1}"
    if frecuencia == "B":
        return desplazar(periodo, 6 * pasos, "M")
    if frecuencia == "M":
        n = int(periodo[:4]) * 12 + int(periodo[5:]) - 1 + pasos
        return f"{n // 12}-{n % 12 + 1:02d}"
    dias = 7 if frecuencia == "S" else 1
    return (date.fromisoformat(periodo) + timedelta(days=dias * pasos)).isoformat()


def hace_un_anio(periodo: str, frecuencia: str) -> str | None:
    """Mismo periodo del año anterior. En datos diarios y semanales no hay equivalente exacto."""
    return {"A": lambda: desplazar(periodo, -1, "A"), "T": lambda: desplazar(periodo, -4, "T"),
            "M": lambda: desplazar(periodo, -12, "M"), "B": lambda: desplazar(periodo, -2, "B")}.get(frecuencia, lambda: None)()
