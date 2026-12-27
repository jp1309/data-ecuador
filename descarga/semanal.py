"""Reporte Monetario Semanal (RMS) del Banco Central del Ecuador (BCE): reservas y depósitos por semana."""
from __future__ import annotations

import io
import re
from datetime import date, datetime, timedelta
from zipfile import BadZipFile

from openpyxl import load_workbook

from . import almacen, boletin
from .bcedata import MESES, normalizar
from .inec import NOMBRES
from .periodos import fin
from .red import ErrorDeFuente, pedir
from .sri import ESTADO

SITIO = "https://contenido.bce.fin.ec"
INDICE = f"{SITIO}/reporte-monetario-semanal-indices/"
VERSION = 3  # subir cuando cambien las series que se acumulan en estado/semanal.json
COLUMNAS = {9: ("cuasidinero", "total"), 15: ("credito", "credito al sector privado")}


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


def cierres_mensuales(libro, clave: str) -> list:
    return [[f"{d.year}-{d.month:02d}", v[clave]] for d, cierre, v in _hoja_principal(libro) if cierre and clave in v]


def sumar(a: list, b: list) -> list:
    """Suma de dos series, solo en los meses que están en ambas."""
    otra = dict(b)
    return [[p, v + otra[p]] for p, v in a if p in otra]


def depositos(libro, desde: str) -> dict[str, dict[str, float]]:
    """Depósitos y crédito de la hoja IMS1: semanas del mes en curso y cierres de mes desde `desde`."""
    salida: dict[str, dict[str, float]] = {clave: {} for clave, _ in COLUMNAS.values()}
    for dia, _, valores in _hoja_principal(libro):
        if dia.isoformat() >= desde:
            for clave, v in valores.items():
                salida[clave][dia.isoformat()] = v
    return salida


# Hojas con meses y semanas en columnas: etiqueta exacta de la fila (se toma la primera que coincide).
MATRICES = {
    # Depósitos a la vista en otras sociedades de depósito: la misma definición de la serie mensual que compone M1.
    "IMS6": {"vista": "f.1 depositos a la vista"},
    "IMS2": {"divisas": "1. posicion neta en divisas", "oro": "2. oro", "total": "ri"},
    "IMS13": {"ahorro": "depositos de ahorro", "plazo": "depositos a plazo fijo", "vista-bancos": "depositos vista bancos", "cuasidinero-bancos": "cuasidinero bancos privados",
              "cuasidinero-cooperativas": "cuasidinero cooperativas"},
    "IMS14": {"credito-bancos": "credito bancos privados", "credito-cooperativas": "credito cooperativas", "credito-banecuador": "credito banecuador",
              "credito-mutualistas": "credito mutualistas", "vencida": "vencida"},
}


# Bloques de la hoja IMS14 con los que se calcula la cartera vencida en % de la cartera.
CARTERAS = {"pct": "credito panorama financiero", "pct-bancos": "credito bancos privados", "pct-cooperativas": "credito cooperativas"}


def cartera_vencida(libro) -> dict[str, list]:
    """Cartera vencida entre cartera total, en %, al cierre de cada mes. Las dos filas están dentro del bloque de cada entidad."""
    filas, columnas = _columnas(libro, "IMS14")
    limpia = [re.sub(r"\s*\(.*", "", normalizar(str(f[0] or ""))).strip() for f in filas]
    salida = {}
    for clave, bloque in CARTERAS.items():
        i = next((n for n, t in enumerate(limpia) if t == bloque), None)
        if i is None or limpia[i + 1] != "cartera" or limpia[i + 3] != "vencida":
            raise ErrorDeFuente(f"RMS: cambió el bloque {bloque!r} de IMS14")
        total, vencida = filas[i + 1], filas[i + 3]
        salida[clave] = [[p, vencida[j] / total[j] * 100] for j, p in columnas.items()
                         if len(p) == 7 and j < len(total) and isinstance(total[j], (int, float)) and isinstance(vencida[j], (int, float)) and total[j] > 0]
    return salida


def _columnas(libro, hoja: str) -> tuple[list, dict[int, str]]:
    """Filas de la hoja y {columna: periodo}. Un mes queda como 2026-11 y una semana como 2026-12-11."""
    filas = list(libro[hoja].iter_rows(values_only=True, max_row=80))
    im = next((i for i, f in enumerate(filas) if sum(normalizar(str(x or ""))[:3] in MESES for x in f) >= 12), None)
    if not im:
        raise ErrorDeFuente(f"RMS: la hoja {hoja} ya no tiene una fila de meses")
    columnas, anio, mes_previo = {}, None, 0
    for j, x in enumerate(filas[im]):
        arriba = re.fullmatch(r"\s*(20\d\d)\s*", str(filas[im - 1][j] if j < len(filas[im - 1]) else ""))
        anio = int(arriba[1]) if arriba else anio
        if isinstance(x, datetime):
            columnas[j] = x.date().isoformat()
        elif x and normalizar(str(x))[:3] in MESES and anio:
            mes = MESES[normalizar(str(x))[:3]]
            if not arriba and mes <= mes_previo:
                raise ErrorDeFuente(f"RMS: los meses de {hoja} no están en orden en {anio}")
            mes_previo = mes
            columnas[j] = f"{anio}-{mes:02d}"
    if len(set(columnas.values())) != len(columnas):
        raise ErrorDeFuente(f"RMS: hay periodos repetidos en la hoja {hoja}")
    return filas, columnas


def matriz(libro, hoja: str) -> dict[str, dict[str, float]]:
    """Filas de MATRICES como {clave: {periodo: valor}}."""
    filas, columnas = _columnas(libro, hoja)
    salida = {}
    for clave, etiqueta in MATRICES[hoja].items():
        fila = next((f for f in filas if any(x and re.sub(r"\s*\(.*", "", normalizar(str(x))).strip() == etiqueta for x in f[:2])), None)
        if not fila:
            raise ErrorDeFuente(f"RMS: falta la fila {etiqueta!r} en {hoja}")
        salida[clave] = {p: float(fila[j]) for j, p in columnas.items() if j < len(fila) and isinstance(fila[j], (int, float))}
    return salida


def abrir(url: str):
    try:
        return load_workbook(io.BytesIO(pedir(url, limite=180).content), data_only=True, read_only=True)
    except BadZipFile as e:
        raise ErrorDeFuente(f"RMS: Excel vacío o dañado en la fuente ({url.rsplit('/', 1)[1]})") from e


def leer(libro, inicio: str) -> dict[str, dict[str, float]]:
    """Todas las series del reporte menos las reservas totales, con meses y semanas mezclados."""
    datos = depositos(libro, inicio)
    for hoja in MATRICES:
        datos |= matriz(libro, hoja)
    return datos


def completar(estado: dict) -> None:
    """Busca en el boletín en PDF las semanas cuyo Excel llegó vacío. Cada una se intenta una sola vez."""
    hechos = estado.setdefault("boletines", {})
    faltan = [d for d in estado["ilegibles"] if d not in hechos]
    if not faltan:
        return
    urls = boletin.enlaces()
    for d in sorted(faltan):
        url = urls.get(date.fromisoformat(d))
        if not url:
            continue
        try:
            nuevos = boletin.comprobar(boletin.leer(url), estado["semanas"])
        except ErrorDeFuente as e:
            print(e, flush=True)
            hechos[d] = []
            continue
        for clave, valores in nuevos.items():
            estado["semanas"][clave] = dict(sorted({**estado["semanas"][clave], **valores}.items()))
        hechos[d] = sorted({p for v in nuevos.values() for p in v})
        almacen.escribir("semanal.json", estado, ESTADO)


def actualizar(historia: bool = False) -> dict:
    """Lee el último reporte. Las semanas se acumulan en estado/, porque cada Excel solo conserva las
    del mes en curso. Con `historia` recorre los reportes del año."""
    lista = enlaces(pedir(INDICE).text)
    estado = almacen.leer("semanal.json", ESTADO) or {}
    if estado.get("version") != VERSION:  # cambió el conjunto de series: hay que releer los reportes
        estado = {"version": VERSION, "leidos": [], "ilegibles": [], "semanas": {}}
        historia = True
    ultima = lista[-1][0]
    sin_leer = [x for x in lista if x[0].isoformat() not in estado["leidos"]]
    limite = date(ultima.year, 1, 1) if historia else ultima - timedelta(days=45)
    # El último reporte se relee siempre: trae la historia mensual y las revisiones del mes.
    pendientes = sorted({*[x for x in sin_leer if x[0] >= limite], lista[-1]})
    inicio = "2007-01-01"  # los cierres de mes dan la historia anterior a los reportes semanales
    libro, datos = None, {}
    for fecha, url in pendientes:
        try:
            abierto = abrir(url)
            datos = leer(abierto, inicio)
        except ErrorDeFuente as e:
            print(e, flush=True)
            estado["ilegibles"] = sorted({*estado["ilegibles"], fecha.isoformat()})
            continue
        libro = abierto
        for clave, d in datos.items():
            semanas = {p: v for p, v in d.items() if len(p) == 10}
            # La cartera vencida sube dentro de cada mes y baja al cierre: unir cierres sueltos con semanas engañaría.
            primero = "2025-12-01" if clave == "vencida" else inicio
            cierres = {fin(p).isoformat(): v for p, v in d.items() if len(p) == 7 and fin(p).isoformat() >= primero}
            estado["semanas"][clave] = dict(sorted({**estado["semanas"].get(clave, {}), **cierres, **semanas}.items()))
        estado["leidos"] = sorted({*estado["leidos"], fecha.isoformat()})
        almacen.escribir("semanal.json", estado, ESTADO)
    completar(estado)
    if libro is None:
        raise ErrorDeFuente("RMS: ninguno de los reportes recientes se pudo leer")
    meses = {k: [[p, v] for p, v in d.items() if len(p) == 7] for k, d in datos.items()}
    meses["credito"] = cierres_mensuales(libro, "credito")
    # Depósitos que forman parte de M2. La fuente publica las dos partes, no la suma.
    meses["depositos"] = sumar(meses["vista"], cierres_mensuales(libro, "cuasidinero"))
    meses["depositos-bancos"] = sumar(meses["vista-bancos"], meses["cuasidinero-bancos"])
    meses |= cartera_vencida(libro)
    propias = reservas(libro)
    cierres = [[fin(p).isoformat(), v] for p, v in datos["total"].items() if len(p) == 7 and fin(p).isoformat() < propias[0][0]]
    return {"reservas": cierres + propias, "meses": meses, "semanas": {k: [[p, v] for p, v in d.items()] for k, d in estado["semanas"].items()}}


if __name__ == "__main__":
    import sys
    r = actualizar("--historia" in sys.argv)
    for grupo in ("meses", "semanas"):
        for k, v in r[grupo].items():
            print(grupo, k, len(v), v[:1], v[-1:])
