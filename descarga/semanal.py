"""Reporte Monetario Semanal (RMS) del Banco Central del Ecuador (BCE): reservas y depósitos por semana."""
from __future__ import annotations

import io
import re
from datetime import date, datetime, timedelta
from zipfile import BadZipFile

from openpyxl import load_workbook

from . import almacen
from .bcedata import normalizar
from .inec import NOMBRES
from .periodos import fin
from .red import ErrorDeFuente, pedir
from .sri import ESTADO

SITIO = "https://contenido.bce.fin.ec"
INDICE = f"{SITIO}/reporte-monetario-semanal-indices/"
COLUMNAS = {8: ("vista", "depositos a la vista"), 9: ("cuasidinero", "total"), 15: ("credito", "credito al sector privado")}


def enlaces(pagina: str) -> list[tuple[date, str]]:
    salida = {}
    for u in re.findall(r'href="([^"]*BMS_\d{8}\.xlsx)"', pagina):
        d, m, a = re.search(r"BMS_(\d{2})(\d{2})(\d{4})", u).groups()
        salida[date(int(a), int(m), int(d))] = u if u.startswith("http") else SITIO + u
    if not salida:
        raise ErrorDeFuente("RMS: la página no enlaza ningún Excel")
    return sorted(salida.items())


def reservas(libro) -> list:
    """Reservas internacionales por semana, de la hoja del sistema de balances (2024 en adelante)."""
    filas = list(libro["IMS5"].iter_rows(values_only=True, max_row=70))
    fila_fechas = next((f for f in filas[:12] if sum(isinstance(x, datetime) for x in f) > 20), None)
    total = next((f for f in filas if f[0] and normalizar(str(f[0])).startswith("total reservas internacionales")), None)
    anios = filas[filas.index(fila_fechas) - 1] if fila_fechas else None
    if not (fila_fechas and total and anios):
        raise ErrorDeFuente("RMS: cambió la hoja del sistema de balances (IMS5)")
    datos, bloque = {}, None
    for j, x in enumerate(fila_fechas):
        if j < len(anios) and isinstance(anios[j], int):
            bloque = anios[j]
        if not isinstance(x, datetime) or not isinstance(total[j], (int, float)):
            continue
        # El Excel trae al menos una fecha con el año mal escrito (6 de febrero de 2025 dentro del
        # bloque de 2026). Manda el año del bloque, y el orden de las semanas lo confirma abajo.
        datos[date(bloque, x.month, x.day).isoformat()] = float(total[j])
        if list(datos) != sorted(datos):
            raise ErrorDeFuente(f"RMS: las semanas no están en orden cerca de {x.date()}")
    return [[p, v] for p, v in datos.items()]


def _hoja_principal(libro) -> list:
    """Filas (fecha, es cierre de mes, valores) de la hoja IMS1, con las columnas ya comprobadas."""
    filas = list(libro["IMS1"].iter_rows(values_only=True, max_col=16))
    for c, (_, texto) in COLUMNAS.items():
        if not any(texto in normalizar(str(f[c] or "")) for f in filas[6:10]):
            raise ErrorDeFuente(f"RMS: la columna {c} de IMS1 ya no es {texto!r}")
    salida, anio = [], None
    for f in filas[10:]:
        if isinstance(f[0], (int, float)):
            anio = int(f[0])
        mes = normalizar(str(f[1] or ""))
        if anio is None or mes not in NOMBRES or not isinstance(f[2], (int, float)):
            continue
        dia = date(anio, NOMBRES.index(mes) + 1, int(f[2]))
        # "n.d." (no disponible) queda fuera: la fuente aún no publica el dato.
        valores = {clave: float(f[c]) for c, (clave, _) in COLUMNAS.items() if isinstance(f[c], (int, float))}
        salida.append((dia, dia == fin(f"{dia.year}-{dia.month:02d}"), valores))
    return salida


def credito_mensual(libro) -> list:
    return [[f"{d.year}-{d.month:02d}", v["credito"]] for d, cierre, v in _hoja_principal(libro) if cierre and "credito" in v]


def depositos(libro, desde: str) -> dict[str, dict[str, float]]:
    """Depósitos y crédito de la hoja IMS1: semanas del mes en curso y cierres de mes desde `desde`."""
    salida: dict[str, dict[str, float]] = {clave: {} for clave, _ in COLUMNAS.values()}
    for dia, _, valores in _hoja_principal(libro):
        if dia.isoformat() >= desde:
            for clave, v in valores.items():
                salida[clave][dia.isoformat()] = v
    return salida


def abrir(url: str):
    try:
        return load_workbook(io.BytesIO(pedir(url, limite=180).content), data_only=True, read_only=True)
    except BadZipFile as e:
        raise ErrorDeFuente(f"RMS: Excel vacío o dañado en la fuente ({url.rsplit('/', 1)[1]})") from e


def actualizar(historia: bool = False) -> tuple[dict[str, list], str]:
    """Lee el último reporte. Los depósitos semanales se acumulan en estado/, porque cada Excel solo
    conserva las semanas del mes en curso. Con `historia` recorre los reportes del año."""
    lista = enlaces(pedir(INDICE).text)
    estado = almacen.leer("semanal.json", ESTADO) or {"leidos": [], "depositos": {}}
    ultima = lista[-1][0]
    sin_leer = [x for x in lista if x[0].isoformat() not in estado["leidos"]]
    limite = date(ultima.year, 1, 1) if historia else ultima - timedelta(days=45)
    # El último reporte se relee siempre: trae la historia de reservas y las revisiones del mes.
    pendientes = sorted({*[x for x in sin_leer if x[0] >= limite], lista[-1]})
    inicio = f"{(ultima - timedelta(days=60)).year}-01-01"
    libro, usado = None, None
    for fecha, url in pendientes:
        try:
            abierto = abrir(url)
            nuevos = depositos(abierto, inicio)
        except ErrorDeFuente as e:
            print(e, flush=True)
            estado["ilegibles"] = sorted({*estado.get("ilegibles", []), fecha.isoformat()})
            continue
        libro, usado = abierto, url
        for clave, d in nuevos.items():
            estado["depositos"].setdefault(clave, {}).update(d)
        estado["leidos"] = sorted({*estado["leidos"], fecha.isoformat()})
        estado["depositos"] = {k: dict(sorted(v.items())) for k, v in estado["depositos"].items()}
        almacen.escribir("semanal.json", estado, ESTADO)
    if libro is None:
        raise ErrorDeFuente("RMS: ninguno de los reportes recientes se pudo leer")
    return {"reservas": reservas(libro), "credito_mensual": credito_mensual(libro),
            **{k: [[p, v] for p, v in d.items()] for k, d in estado["depositos"].items()}}, usado


if __name__ == "__main__":
    import sys
    datos, url = actualizar("--historia" in sys.argv)
    for k, v in datos.items():
        print(k, v[0], len(v), v[-1])
