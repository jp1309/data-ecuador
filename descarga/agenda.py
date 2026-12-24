"""Decide qué se consulta cada día, según la frecuencia de cada dato y el calendario oficial.

1. Series diarias: todos los días.
2. Con fecha en el calendario del Banco Central del Ecuador (BCE): desde el día previsto y a diario
   hasta que el dato aparece. Si pasan más de 10 días sin aparecer, solo lunes y jueves.
3. Sin fecha en el calendario: lunes y jueves, desde que pasa un tiempo mínimo (`minimo`) tras el fin del
   periodo esperado. Con un plazo habitual conocido (`desde`), a diario a partir de ese día. Cuando el
   calendario se termina, el plazo habitual es el que tuvo esa misma publicación en el calendario anterior.
4. Anuales: solo en la revisión semanal.
5. Domingo: revisión completa, porque las fuentes corrigen cifras ya publicadas sin avisar.
6. Lo que falló en la última consulta se repite al día siguiente.
"""
from __future__ import annotations

from datetime import date, timedelta

from . import periodos

REVISION = 6            # domingo
INTERMEDIOS = (0, 3)    # lunes y jueves
INSISTIR = 10           # días de consulta diaria tras la fecha prevista


def _tras(ultimo: str, esperado: str, frecuencia: str) -> bool:
    holgura = 5 if frecuencia == "S" else 0  # la fecha de corte semanal se mueve con los feriados
    return (periodos.fin(esperado) - periodos.fin(ultimo)).days > holgura


def proximo(ultimo: str, frecuencia: str, publicacion: str | None, eventos: list[dict]) -> dict | None:
    """Primera fecha del calendario oficial con un periodo posterior al último publicado."""
    e = [e for e in eventos if e["nombre"] == publicacion and e["periodo"] and periodos.valido(e["periodo"], frecuencia) and _tras(ultimo, e["periodo"], frecuencia)]
    return min(({"fecha": x["fecha"], "periodo": x["periodo"]} for x in e), key=lambda x: x["fecha"], default=None)


def plazo(frecuencia: str, publicacion: str | None, eventos: list[dict]) -> int | None:
    """Días que suelen pasar entre el fin del periodo y su publicación, según el calendario (mediana)."""
    dias = sorted((date.fromisoformat(e["fecha"]) - periodos.fin(e["periodo"])).days for e in eventos
                  if e["nombre"] == publicacion and e["periodo"] and periodos.valido(e["periodo"], frecuencia))
    return dias[len(dias) // 2] if dias else None


def toca(hoy: date, *, frecuencia: str, ultimo: str | None, consulta: str | None, publicacion: str | None = None,
         eventos: list[dict] = (), desde: int | None = None, minimo: int = 1, fallida: bool = False) -> str | None:
    """Motivo para consultar hoy, o None. `desde`: días tras el fin del periodo en que suele salir el dato.
    `minimo`: días que se espera antes de empezar a preguntar si no se conoce ese plazo."""
    if not ultimo or not consulta:
        return "primera consulta"
    if fallida:
        return "falló la última vez"
    if hoy.weekday() == REVISION or (hoy - date.fromisoformat(consulta)).days > 7:
        return "revisión semanal"
    if frecuencia == "D":
        return "dato diario"
    if frecuencia == "A":
        return None
    p = proximo(ultimo, frecuencia, publicacion, eventos) if publicacion else None
    cubierto = any(e["nombre"] == publicacion for e in eventos) and max(e["fecha"] for e in eventos) >= hoy.isoformat()
    if p and p["fecha"] <= hoy.isoformat():
        espera = (hoy - date.fromisoformat(p["fecha"])).days
        return "fecha del calendario" if espera <= INSISTIR else "atrasado según el calendario" if hoy.weekday() in INTERMEDIOS else None
    if cubierto:
        return None
    # Sin calendario, o con uno que ya terminó.
    dias = (hoy - periodos.fin(periodos.desplazar(ultimo, 1, frecuencia))).days
    if publicacion and desde is None and (habitual := plazo(frecuencia, publicacion, eventos)) is not None:
        desde = max(1, habitual - 1)
    if dias < (minimo if desde is None else desde):
        return None
    if desde is not None and dias <= desde + INSISTIR:
        return "plazo habitual"
    return "podría haber dato nuevo" if hoy.weekday() in INTERMEDIOS else None
