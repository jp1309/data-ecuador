"""Servicio de Rentas Internas (SRI): agrega al vuelo dos archivos de más de 80 MB.

Los archivos crudos nunca se guardan. En estado/sri.json queda solo el agregado mensual por
archivo y su ETag, para no volver a descargar lo que no cambió.
"""
from __future__ import annotations

import csv
import re
from collections import defaultdict
from datetime import date
from email.utils import parsedate_to_datetime
from pathlib import Path

from . import almacen
from .bcedata import MESES, normalizar
from .red import ErrorDeFuente, pedir

BASE = "https://descargas.sri.gob.ec/download/datosAbiertos/"
PORTAL = "https://www.sri.gob.ec/datasets"
ESTADO = Path(__file__).resolve().parent.parent / "estado"
PRIMER_ANIO = {"recaudacion": 2017, "vehiculos": 2018}  # el archivo de vehículos de 2017 no trae la fecha de proceso
GRUPOS = {"IMPUESTO AL VALOR AGREGADO": "iva", "IMPUESTO A LA RENTA GLOBAL": "renta",
          "SALIDA DE DIVISAS": "isd", "IMPUESTO A LOS CONSUMOS ESPECIALES": "ice"}


def _decimal(texto: str) -> float:
    t = texto.strip()
    if not re.fullmatch(r"-?(\d+(,\d+)?|,\d+)", t):  # algunos años escriben el cero como ",0000"
        raise ErrorDeFuente(f"SRI: importe con formato nuevo ({texto!r})")
    return float(t.replace(",", "."))


def _texto(lineas):
    """Decodifica las líneas. La codificación cambia de un año a otro: se decide por la marca inicial."""
    codificacion = None
    for linea in lineas:
        codificacion = codificacion or ("utf-8-sig" if linea.startswith(b"\xef\xbb\xbf") else "cp1252")
        yield linea.decode(codificacion)


def _filas(lineas, delimitador: str, columnas: list[str | tuple]):
    lector = csv.reader(lineas, delimiter=delimitador)
    encabezado = [normalizar(c) for c in next(lector)]
    # Cada año trae variantes: "FECHA PROCESO (DD/MM/AA)" o "(DD/MM/AAAA)", con y sin tildes.
    variantes = [tuple(normalizar(x) for x in ((b,) if isinstance(b, str) else b)) for b in columnas]
    indices = [next((i for i, c in enumerate(encabezado) if c.startswith(v)), None) for v in variantes]
    if None in indices:
        raise ErrorDeFuente(f"SRI: falta la columna {columnas[indices.index(None)]}")
    for fila in lector:
        if fila:
            if len(fila) != len(encabezado):
                raise ErrorDeFuente("SRI: fila con número inesperado de columnas")
            yield [fila[i] for i in indices]


def _mes(fecha: str) -> str:
    """Mes de "5/2/2026", "28/12/2018 21:50" o "27-Nov-20". El día va primero en todos los archivos,
    aunque el encabezado de 2018 y 2019 diga (MM/DD/AA)."""
    m = re.fullmatch(r"\d{1,2}[/-](\d{1,2}|[a-z]{3})[a-z]*\.?[/-](\d{4}|\d{2})(?: \d{1,2}:\d{2}(?::\d{2})?)?", fecha.strip().lower())
    mes = (int(m[1]) if m[1].isdigit() else MESES.get(m[1], 0)) if m else 0
    if not 1 <= mes <= 12:
        raise ErrorDeFuente(f"SRI: fecha de proceso con formato nuevo ({fecha!r})")
    return f"{int(m[2]) % 100 + 2000}-{mes:02d}"


def agregar_recaudacion(lineas) -> dict:
    """Suma en USD por mes: total de conceptos del archivo y cuatro impuestos principales."""
    suma: dict = defaultdict(lambda: defaultdict(float))
    for anio, mes, grupo, valor in _filas(lineas, "|", ["ANIO", "MES", "GRUPO_IMPUESTO", "VALOR_RECAUDADO"]):
        periodo, v = f"{int(anio)}-{int(mes[:2]):02d}", _decimal(valor)
        suma["total"][periodo] += v
        if grupo.strip() in GRUPOS:
            suma[GRUPOS[grupo.strip()]][periodo] += v
    if set(suma) != {"total", *GRUPOS.values()}:
        raise ErrorDeFuente("SRI: no aparecen todos los grupos de impuesto esperados")
    return {k: {p: round(v, 2) for p, v in sorted(d.items())} for k, d in suma.items()}


def agregar_vehiculos(lineas) -> dict:
    """Cuenta códigos de vehículo distintos, cada uno en el mes de su primera fecha de proceso.

    El archivo repite vehículos cuando su trámite tiene varias fechas de proceso: contar filas
    sobrestima el total (24 % en 2026).
    """
    primero: dict[str, tuple[str, str]] = {}
    columnas = [("CÓDIGO DE VEHÍCULO", "CÓDIGO VEHÍCULO"), "CLASE", "TIPO COMBUSTIBLE", "FECHA PROCESO"]
    for codigo, clase, combustible, fecha in _filas(lineas, ";", columnas):
        periodo = _mes(fecha)
        tipo = "motos" if clase == "MOTOCICLETA" else (
            "electricos" if combustible == "ELECTRICO" else "hibridos" if combustible.startswith("HIBRIDO") else "otros")
        if codigo not in primero or periodo < primero[codigo][0]:
            primero[codigo] = (periodo, tipo)
    cuenta: dict = defaultdict(lambda: defaultdict(int))
    for periodo, tipo in primero.values():
        cuenta[tipo][periodo] += 1
        if tipo != "motos":
            cuenta["autos"][periodo] += 1
    return {k: dict(sorted(d.items())) for k, d in cuenta.items()}


ARCHIVOS = {"recaudacion": ("sri_recaudacion_{}.csv", agregar_recaudacion),
            "vehiculos": ("SRI_Vehiculos_Nuevos_{}.csv", agregar_vehiculos)}


def actualizar(cual: str, hoy: date | None = None) -> dict[str, list]:
    """Devuelve {concepto: [[mes, valor], ...]} desde PRIMER_ANIO."""
    hoy = hoy or date.today()
    plantilla, agregar = ARCHIVOS[cual]
    ruta = f"sri_{cual}.json"
    estado = almacen.leer(ruta, ESTADO) or {}
    for anio in range(PRIMER_ANIO[cual], hoy.year + 1):
        nombre, previo = plantilla.format(anio), estado.get(str(anio))
        # Los años cerrados no se vuelven a consultar una vez cargados con su archivo final.
        if previo and anio < hoy.year and previo["modificado"][:4] > str(anio) and (hoy - date(anio, 12, 31)).days > 120:
            continue
        try:
            r = pedir(BASE + nombre, stream=True, limite=120)
        except ErrorDeFuente:
            if anio == hoy.year and hoy.month < 3:
                continue  # el archivo del año nuevo aún no existe
            raise
        with r:
            etag = r.headers.get("ETag", "")
            if previo and etag and etag == previo["etag"]:
                continue
            modificado = parsedate_to_datetime(r.headers["Last-Modified"]).date()
            datos = agregar(_texto(r.iter_lines(chunk_size=1 << 20)))
        # Un mes solo se publica si terminó antes de que el SRI generara el archivo.
        corte = f"{modificado.year}-{modificado.month:02d}"
        datos = {k: {p: v for p, v in d.items() if p < corte and p[:4] == str(anio)} for k, d in datos.items()}
        estado[str(anio)] = {"etag": etag, "modificado": modificado.isoformat(), "datos": datos}
        almacen.escribir(ruta, estado, ESTADO)
    salida: dict[str, list] = defaultdict(list)
    for anio in sorted(estado):
        for concepto, d in estado[anio]["datos"].items():
            salida[concepto] += [[p, v] for p, v in d.items()]
    return dict(salida)


if __name__ == "__main__":
    import sys
    for c in sys.argv[1:] or ARCHIVOS:
        for k, v in actualizar(c).items():
            print(c, k, v[0], len(v), v[-1], flush=True)
