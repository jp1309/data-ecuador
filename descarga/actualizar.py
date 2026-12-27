"""Actualización completa: descarga cada fuente, valida, publica lo válido y registra lo que falló.

Uso: python -m descarga.actualizar          consulta lo que toca hoy según descarga/agenda.py
     python -m descarga.actualizar todo     consulta todas las fuentes
     python -m descarga.actualizar bcedata cnt semanal indicadores imaec inec sri calendario   solo esas, completas
     python -m descarga.actualizar plan     muestra qué toca hoy, sin consultar
     python -m descarga.actualizar indices  rehace los índices, sin consultar
El código de salida es 0 aunque falle una fuente: el sitio sigue mostrando el último dato válido y lo
avisa. Es 1 solo si no se pudo leer ninguna.
"""
from __future__ import annotations

import sys
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone

from . import agenda, almacen, bcedata, calendario, cnt, imaec, indicadores, inec, periodos, semanal, sri
from .catalogo import (AMBITOS, BCE, BUSCADAS, CARTERA, CINTA, CNT, CNT_INDUSTRIAS, CUADROS, DOMINIOS, EMPLEO, EMPLEO_T, IMAEC, INDICADORES, INEC, MAPA, NOTA_CANASTA, NOTA_CARTERA, NOTA_POBREZA, POBREZA, MUSD, NOTA_EMPLEO, NOTA_IMAEC, PANELES, PB, PCT, PORTADA, PP, RMS,
                       SECTORES, SEMANAL, SEMANAL_NOTAS, SRI)
from .red import ErrorDeFuente

ECUADOR = timezone(timedelta(hours=-5))
GRACIA = 4  # días entre la fecha del calendario y el aviso de atraso
FUENTES = {
    "bcedata": ("BCEData, Banco Central del Ecuador (BCE)", bcedata.PORTAL),
    "semanal": ("Reporte Monetario Semanal, Banco Central del Ecuador (BCE)", semanal.INDICE),
    "indicadores": ("Indicadores diarios, Banco Central del Ecuador (BCE)", indicadores.PORTAL),
    "cnt": ("Cuentas nacionales trimestrales, Banco Central del Ecuador (BCE)", cnt.INDICE),
    "imaec": ("Indicador Mensual de Actividad Económica (IMAEc), Banco Central del Ecuador (BCE)", imaec.INDICE),
    "inec": ("Empleo (ENEMDU), Instituto Nacional de Estadística y Censos (INEC)", f"{inec.SITIO}/estadisticas-laborales-enemdu/"),
    "sri": ("Datos abiertos, Servicio de Rentas Internas (SRI)", sri.PORTAL),
    "calendario": ("Calendario de publicaciones, Banco Central del Ecuador (BCE)", "https://contenido.bce.fin.ec/calendario-de-publicaciones/"),
}


def decimales(serie: dict) -> int:
    """Decimales que se muestran en pantalla. Las descargas llevan siempre el valor completo."""
    if serie["id"].startswith(("gini-", "canasta-")):
        return 3 if serie["id"].startswith("gini-") else 2
    if serie["unidad"] in ("vehículos", PB, "USD por onza troy", "USD por mes"):
        return 0
    if serie["unidad"] in ("USD por barril", PCT) or serie["id"] == "inflacion-mensual":
        return 2
    recientes = [abs(v) for _, v in serie["datos"] if v is not None][-24:]
    return 0 if recientes and max(recientes) >= 1000 else 1


EXISTENCIAS = ("m1", "m2", "especies-", "depositos-", "cuasidinero", "reservas", "deuda-", "pii-", "cemento-inventarios", "credito-", "cartera-", "encaje-")


def es_flujo(s: dict) -> bool:
    """Un flujo del periodo se puede sumar en 12 meses. Un saldo a una fecha (reservas, deuda, crédito) no."""
    if s["id"].startswith("vol-"):
        return True
    if s["id"].startswith("imaec-"):
        return s["tipo"] == "indice" and not s["id"].endswith("ajustado")
    return s["frecuencia"] in "MT" and s["unidad"] in (MUSD, "vehículos", "miles de barriles", "miles de toneladas métricas") and not s["id"].startswith(EXISTENCIAS)


# Orden en el buscador: 2, series de la portada; 1, sus series de apoyo y las más buscadas de cada tema.
DESTACADAS = {x: 1 for x in [*BUSCADAS, *(i for i, _ in CINTA), *(a for _, g in PORTADA for _, _, a, _ in g if a != "suma12")]} | {i: 2 for _, g in PORTADA for i, *_ in g}
HISTORIA = almacen.leer("historia.json", semanal.ESTADO) or {}



def ultimo_periodo(serie: dict) -> str:
    return next((p for p, v in reversed(serie["datos"]) if v is not None), "")


def anotar_novedades(nuevas: list[dict], hoy: date) -> None:
    """Periodos nuevos de los últimos 45 días, uno por serie. Los datos diarios no cuentan: cambian siempre."""
    antes = (almacen.leer("novedades.json") or {}).get("novedades", [])
    por_serie = {n["id"]: n for n in [*antes, *nuevas]}
    desde = (hoy - timedelta(days=45)).isoformat()
    almacen.escribir("novedades.json", {"novedades": sorted((n for n in por_serie.values() if n["fecha"] >= desde), key=lambda n: (n["fecha"], n["id"]), reverse=True)})


class Registro:
    def __init__(self, hoy: date):
        self.hoy, self.problemas, self.validas = hoy, {}, {}
        self.unidades: set[str] | None = None  # None: consultar todo
        self.fallidas: set[str] = set()
        self.novedades: list[dict] = []  # series con un periodo nuevo en esta consulta

    def toca(self, unidad: str) -> bool:
        return self.unidades is None or unidad in self.unidades

    @contextmanager
    def consultando(self, unidad: str):
        """Anota la unidad como fallida si algo sale mal, para repetirla mañana."""
        fuente = unidad.split(":")[0]
        antes = len(self.problemas.get(fuente, []))
        try:
            yield
        except Exception as e:  # una fuente rota no debe impedir que se publiquen las demás
            self.fallo(fuente, str(e) if isinstance(e, ErrorDeFuente) else f"{type(e).__name__}: {e}")
        if len(self.problemas.get(fuente, [])) > antes:
            self.fallidas.add(unidad)

    def fallo(self, fuente: str, texto: str) -> None:
        self.problemas.setdefault(fuente, []).append(texto)
        print(f"[{fuente}] {texto}", flush=True)

    def guardar(self, fuente: str, serie: dict, *, rango=None) -> None:
        serie = {**serie, "origen": fuente}
        serie.setdefault("nota", "")
        h, propia = HISTORIA.get(serie["id"]), next((p for p, v in serie["datos"] if v is not None), None)
        if h and propia and h["datos"][0][0] < propia:  # años que la fuente vigente ya no entrega (descarga/historia.py)
            serie |= {"datos": [d for d in h["datos"] if d[0] < propia] + [d for d in serie["datos"] if d[0] >= propia], "propia": propia, "nota": f"{serie['nota']} {h['nota']}".strip()}
            if h.get("corte"):
                serie["empalme"] = {"desde": propia, "texto": h["corte"]}
        serie["datos"] = [[p, None if v is None else round(v, 6)] for p, v in serie["datos"]]
        serie["dec"] = decimales(serie)
        previa = almacen.leer(f"series/{serie['id']}.json")
        problemas = almacen.guardar_serie(serie, hoy=self.hoy, rango=rango)
        if problemas:
            self.fallo(fuente, f"{serie['nombre']}: {'; '.join(problemas)}")
        else:
            self.validas[serie["id"]] = self.hoy.isoformat()
            if serie["frecuencia"] != "D" and previa and (nuevo := ultimo_periodo(serie)) > ultimo_periodo(previa):
                self.novedades.append({"fecha": self.hoy.isoformat(), "id": serie["id"], "periodo": nuevo})


def unidad_cuadro(c: dict) -> str:
    return f"bcedata:{c['grupo']}:{c['frecuencia']}:{c['unidad_bce'][:24]}"


def series_bcedata(reg: Registro) -> None:
    estructuras: dict[int, dict] = {}
    for c in CUADROS:
        if reg.toca(unidad_cuadro(c)):
            with reg.consultando(unidad_cuadro(c)):
                _cuadro_bcedata(reg, c, estructuras)


def _cuadro_bcedata(reg: Registro, c: dict, estructuras: dict[int, dict]) -> None:
    g, f = c["grupo"], c.get("escala", 1)
    try:
        if g not in estructuras:
            estructuras[g] = bcedata.estructura(g)
        datos = bcedata.cuadro(g, c["frecuencia"], c["unidad_bce"], estructuras[g])
    except ErrorDeFuente as e:
        raise ErrorDeFuente(f"cuadro {g}: {e}") from e
    titulo = " ".join(estructuras[g]["context"].get("nom_alias_grupo", "").split())
    for x in c["series"]:
        d = datos.get(x["numero"])
        if d is None or not bcedata.normalizar(d["etiqueta"]).startswith(bcedata.normalizar(x["etiqueta"])) \
                or bcedata.normalizar(x.get("ruta", "")) not in bcedata.normalizar(d["ruta"]):
            reg.fallo("bcedata", f"cuadro {g}: la serie {x['numero']} ya no es {x['etiqueta']!r}")
            continue
        serie = {k: x.get(k, c.get(k)) for k in ("id", "nombre", "corto", "unidad", "tipo", "dif", "nota")}
        reg.guardar("bcedata", {**serie, "nota": serie["nota"] or "", "sector": c["sector"], "frecuencia": bcedata.FRECUENCIAS[c["frecuencia"]],
                                "fuente": BCE, "fuente_url": bcedata.PORTAL, "cuadro": titulo,
                                "datos": [[p, None if v is None else v * f] for p, v in d["datos"]]}, rango=c.get("rango"))


def series_inec(reg: Registro) -> None:
    for unidad, tarea in (("inec:trimestral", series_inec_trimestral), ("inec:mensual", series_inec_mensual), ("inec:canasta", serie_canasta), ("inec:pobreza", series_pobreza)):
        if reg.toca(unidad):
            with reg.consultando(unidad):
                tarea(reg)


def serie_canasta(reg: Registro) -> None:
    reg.guardar("inec", {"id": "canasta-basica", "nombre": "Costo de la canasta familiar básica", "corto": "Canasta básica", "unidad": "USD por mes", "tipo": "nivel", "dif": None, "sector": "precios", "frecuencia": "M",
                         "nota": NOTA_CANASTA, "fuente": INEC, "fuente_url": inec.CANASTA, "cuadro": "Serie histórica del costo de la canasta", "datos": inec.canasta(),
                         "empalme": {"desde": "2026-07", "texto": "en julio de 2026 el INEC cambió la canasta básica por una nueva, que no es comparable"}}, rango=(50, 5000))


def series_pobreza(reg: Registro) -> None:
    datos = inec.pobreza()
    for id_, (nombre, corto) in POBREZA.items():
        gini = id_.startswith("gini-")
        reg.guardar("inec", {"id": id_, "nombre": nombre, "corto": corto, "unidad": "índice de 0 a 1" if gini else "% de la población", "tipo": "tasa", "dif": "puntos" if gini else PP, "sector": "empleo", "frecuencia": "B",
                             "nota": NOTA_POBREZA + (" Cero es igualdad total y uno es desigualdad total." if gini else ""), "fuente": INEC, "fuente_url": inec.POBREZA, "cuadro": "Tabulados de pobreza y desigualdad",
                             "datos": datos[id_]}, rango=(0, 1) if gini else (0, 100))


def series_inec_mensual(reg: Registro) -> None:
    datos, pagina = inec.empleo(reg.hoy)
    for clave, nombre in EMPLEO.items():
        for ambito, texto in AMBITOS.items():
            reg.guardar("inec", {"id": f"{clave}-{ambito}", "nombre": f"{nombre}, {texto}",
                                 "corto": nombre if ambito == "nacional" else texto.replace("área ", "").capitalize(),
                                 "unidad": "% de la población económicamente activa" if clave not in ("participacion", "ocupacion") else "% de la población en edad de trabajar",
                                 "tipo": "tasa", "dif": PP, "sector": "empleo", "frecuencia": "M", "nota": NOTA_EMPLEO,
                                 "fuente": "Instituto Nacional de Estadística y Censos (INEC)", "fuente_url": pagina,
                                 "cuadro": "Tabulados de mercado laboral, hoja de tasas", "datos": datos[f"{clave}-{ambito}"]}, rango=(0, 100))


def series_inec_trimestral(reg: Registro) -> None:
    datos = inec.empleo_trimestral()
    for clave, nombre in EMPLEO_T.items():
        for d, texto in DOMINIOS.items():
            reg.guardar("inec", {"id": f"{clave}-{d}-t", "nombre": f"{nombre}, {texto}, dato trimestral", "corto": texto.replace("área ", "").capitalize(), "unidad": "% de la población económicamente activa",
                                 "tipo": "tasa", "dif": PP, "sector": "empleo", "frecuencia": "T", "nota": "Encuesta Nacional de Empleo, Desempleo y Subempleo (ENEMDU), acumulado trimestral. Son estimaciones de una muestra.",
                                 "fuente": "Instituto Nacional de Estadística y Censos (INEC)", "fuente_url": inec.TRIMESTRAL, "cuadro": "Tabulados trimestrales de mercado laboral, hoja de tasas",
                                 "datos": datos[f"{clave}-{d}"]}, rango=(0, 100))


def series_semanales(reg: Registro) -> None:
    datos = semanal.actualizar()
    comun = {"unidad": MUSD, "tipo": "nivel", "dif": None, "sector": "dinero", "fuente": f"{BCE}, {RMS}", "fuente_url": semanal.INDICE}
    reg.guardar("semanal", {**comun, "id": "reservas", "nombre": "Reservas internacionales, dato semanal", "corto": "Reservas", "frecuencia": "S",
                            "nota": "Saldo en la fecha de corte de cada reporte y al cierre de cada mes. Antes de 2024, solo cierres de mes.", "cuadro": "Hoja IMS5, sistema de balances", "datos": datos["reservas"]})
    for clave, (id_s, id_m, nombre, corto, hoja) in SEMANAL.items():
        base = {**comun, "corto": corto, "cuadro": f"Hoja {hoja}"}
        if id_s:
            reg.guardar("semanal", {**base, "id": id_s, "nombre": f"{nombre}, dato semanal", "frecuencia": "S", "datos": datos["semanas"][clave],
                                    "nota": "Cifras provisionales por semana y al cierre de cada mes. " + ("Sube dentro de cada mes y baja al cierre; la serie mensual muestra los cierres desde 2006. " if clave == "vencida" else "Antes de diciembre de 2025, solo cierres de mes. ") + "Si un reporte llega vacío, la semana se toma del Boletín Monetario Semanal en PDF, con un decimal, cuando la incluye."})
        if id_m:
            reg.guardar("semanal", {**base, "id": id_m, "nombre": f"{nombre}, cierre de mes", "frecuencia": "M", "datos": datos["meses"][clave],
                                    "nota": f"Saldo al final del mes. Los últimos meses son provisionales. {SEMANAL_NOTAS.get(clave, '')}".strip()})

    for clave, (id_, nombre, corto) in CARTERA.items():
        reg.guardar("semanal", {**comun, "id": id_, "nombre": nombre, "corto": corto, "unidad": "% de la cartera", "tipo": "tasa", "dif": PP, "frecuencia": "M", "cuadro": "Hoja IMS14, crédito al sector privado",
                                "nota": NOTA_CARTERA, "datos": datos["meses"][clave]}, rango=(0, 100))


def series_indicadores(reg: Registro) -> None:
    grupos: dict[tuple, list] = {}
    for x in INDICADORES:
        grupos.setdefault((x["archivo"], x["frecuencia"]), []).append(x)
    for (archivo, frecuencia), lista in grupos.items():
        unidad = f"indicadores:{archivo}:{frecuencia}"
        if not reg.toca(unidad):
            continue
        with reg.consultando(unidad):
            datos = indicadores.descargar(archivo, lista, frecuencia)
            for x in lista:
                f = x.get("escala", 1)
                reg.guardar("indicadores", {**{k: x.get(k) for k in ("id", "nombre", "corto", "unidad", "tipo", "dif", "sector", "frecuencia")}, "nota": x.get("nota", ""),
                                            "fuente": BCE, "fuente_url": indicadores.PORTAL, "cuadro": f"Series de datos de la portada, {x['indicador']}",
                                            "datos": [[p, v * f] for p, v in datos[x["id"]]]}, rango=x.get("rango"))


def series_cnt(reg: Registro) -> None:
    datos = cnt.descargar(CNT_INDUSTRIAS)
    for clave, id_, nombre, corto in CNT:
        anual = clave == "pib-interanual"
        reg.guardar("cnt", {"id": id_, "nombre": nombre, "corto": corto, "tipo": "tasa", "dif": PP, "sector": "actividad", "frecuencia": "T",
                            "unidad": "% frente al mismo trimestre del año anterior" if anual else "% frente al trimestre anterior",
                            "nota": "Índice de volumen encadenado, con ajuste estacional. " + ("" if anual else "No es la variación anual. ") + "Cada edición revisa los trimestres del año en curso.",
                            "fuente": BCE, "fuente_url": cnt.INDICE, "cuadro": "Cuentas nacionales trimestrales, " + ("valor agregado bruto por industrias" if clave.startswith("industria-") else "oferta y utilización"),
                            "datos": datos[clave]}, rango=(-60, 60) if anual else (-90, 400))


def series_imaec(reg: Registro) -> None:
    datos = imaec.descargar()
    for clave, id_, nombre, corto, tipo in IMAEC:
        tasa = tipo == "tasa"
        reg.guardar("imaec", {"id": id_, "nombre": nombre, "corto": corto, "tipo": tipo, "dif": PP if tasa else None, "sector": "actividad", "frecuencia": "M",
                              "unidad": "% frente al mismo mes del año anterior" if tasa else "índice, 2018 = 100", "nota": NOTA_IMAEC + (" Variación de la serie ajustada, calculada por el BCE." if tasa else ""),
                              "fuente": BCE, "fuente_url": imaec.INDICE, "cuadro": "Cuadros de resultados del IMAEc", "datos": datos[clave]}, rango=(-95, 500))


def series_sri(reg: Registro) -> None:
    for cual in SRI:
        if reg.toca(f"sri:{cual}"):
            with reg.consultando(f"sri:{cual}"):
                _archivos_sri(reg, cual)


def _archivos_sri(reg: Registro, cual: str) -> None:
    datos, conceptos = sri.actualizar(cual, reg.hoy), SRI[cual]
    dinero = cual == "recaudacion"
    for clave, (id_, nombre, corto) in conceptos.items():
        reg.guardar("sri", {"id": id_, "nombre": nombre, "corto": corto, "unidad": MUSD if dinero else "vehículos", "tipo": "nivel", "dif": None,
                            "sector": "fiscal" if dinero else "actividad", "frecuencia": "M", "fuente": "Servicio de Rentas Internas (SRI)", "fuente_url": sri.PORTAL,
                            "cuadro": "Recaudación por impuesto, datos abiertos" if dinero else "Vehículos nuevos, datos abiertos",
                            "nota": ("Suma de los valores del archivo de datos abiertos. El total incluye multas, intereses, contribuciones y otros conceptos, y puede diferir de la recaudación que el SRI comunica."
                                     if dinero else "Vehículos distintos, contados en el mes de su primera fecha de proceso. El archivo repite un vehículo cuando su trámite tiene varias fechas."),
                            "datos": [[p, v / 1e6 if dinero else v] for p, v in datos[clave]]}, rango=(0, 1e6))


def esperado(eventos: list[dict], publicacion: str, frecuencia: str, hoy: date) -> dict | None:
    """Último periodo que, según el calendario oficial, ya debía estar publicado."""
    limite = (hoy - timedelta(days=GRACIA)).isoformat()
    vistos = [e for e in eventos if e["nombre"] == publicacion and e["fecha"] <= limite and e["periodo"] and periodos.valido(e["periodo"], frecuencia)]
    if not vistos:
        return None
    e = max(vistos, key=lambda e: periodos.fin(e["periodo"]))
    return {"periodo": e["periodo"], "fecha": e["fecha"], "criterio": "calendario"}


def atraso(ultimo: str, frecuencia: str, hoy: date, eventos: list[dict], publicacion: str | None, rezago: int) -> dict | None:
    """None si el dato está al día; si no, el periodo que debería estar disponible y por qué."""
    if publicacion:
        e = esperado(eventos, publicacion, frecuencia, hoy)
        if e:
            holgura = 5 if frecuencia == "S" else 0  # la fecha de corte semanal se mueve con los feriados
            return e if (periodos.fin(e["periodo"]) - periodos.fin(ultimo)).days > holgura else None
    siguiente = periodos.desplazar(ultimo, 1, frecuencia)
    limite = periodos.fin(siguiente) + timedelta(days=rezago)
    return {"periodo": siguiente, "fecha": limite.isoformat(), "criterio": "rezago"} if limite < hoy else None


def reglas() -> dict[str, tuple[str | None, int]]:
    r = {x["id"]: (c.get("publicacion"), x.get("rezago", c["rezago"])) for c in CUADROS for x in c["series"]}
    r |= {f"{k}-{a}": (None, 40) for k in EMPLEO for a in AMBITOS}
    r |= {f"{k}-{d}-t": (None, 75) for k in EMPLEO_T for d in DOMINIOS}
    r |= {v[0]: (None, 45) for v in SRI["recaudacion"].values()} | {v[0]: (None, 30) for v in SRI["vehiculos"].values()}
    r |= {v[0]: ("Reporte de Datos Monetario Semanal", 20) if v[0].startswith("reservas") else (None, 20) for v in SEMANAL.values() if v[0]}
    r |= {v[1]: (None, 45) for v in SEMANAL.values() if v[1]}
    r |= {v[0]: (None, 45) for v in CARTERA.values()} | {k: (None, 60) for k in POBREZA} | {"canasta-basica": (None, 15)}
    r["reservas"] = ("Reporte de Datos Monetario Semanal", 12)
    r |= {x["id"]: (x.get("publicacion"), x["rezago"]) for x in INDICADORES}
    r |= {x[1]: ("Reporte del IMAEc", 90) for x in IMAEC} | {x[1]: ("Reporte de las Cuentas Nacionales Trimestrales", 100) for x in CNT}
    return r


def unidades() -> dict[str, dict]:
    """Lo mínimo que se puede consultar por separado: su frecuencia, su publicación en el calendario y sus series."""
    u: dict[str, dict] = {}
    for c in CUADROS:  # un mismo cuadro puede aparecer en varias entradas del catálogo
        x = u.setdefault(unidad_cuadro(c), dict(frecuencia=bcedata.FRECUENCIAS[c["frecuencia"]], publicacion=None, ids=[]))
        x["publicacion"] = x["publicacion"] or c.get("publicacion")
        x["ids"] += [s["id"] for s in c["series"]]
    for x in INDICADORES:
        u.setdefault(f"indicadores:{x['archivo']}:{x['frecuencia']}", dict(frecuencia=x["frecuencia"], publicacion=x.get("publicacion"), ids=[]))["ids"].append(x["id"])
    u["semanal"] = dict(frecuencia="S", publicacion="Reporte de Datos Monetario Semanal", ids=["reservas"], desde=1)
    u["cnt"] = dict(frecuencia="T", publicacion="Reporte de las Cuentas Nacionales Trimestrales", ids=[x[1] for x in CNT])
    u["imaec"] = dict(frecuencia="M", publicacion="Reporte del IMAEc", ids=[x[1] for x in IMAEC])
    u["inec:mensual"] = dict(frecuencia="M", publicacion=None, ids=[f"{k}-{a}" for k in EMPLEO for a in AMBITOS], desde=15)
    u["inec:trimestral"] = dict(frecuencia="T", publicacion=None, ids=[f"{k}-{d}-t" for k in EMPLEO_T for d in DOMINIOS])
    u["inec:canasta"] = dict(frecuencia="M", publicacion=None, ids=["canasta-basica"], desde=4)
    u["inec:pobreza"] = dict(frecuencia="B", publicacion=None, ids=list(POBREZA), desde=20)
    u |= {f"sri:{cual}": dict(frecuencia="M", publicacion=None, ids=[v[0] for v in conceptos.values()]) for cual, conceptos in SRI.items()}
    return u


def plan(hoy: date) -> dict[str, str]:
    """{unidad: motivo} de lo que toca consultar hoy."""
    eventos = (almacen.leer("calendario.json") or {}).get("eventos", [])
    fichas = {x["id"]: x for x in (almacen.leer("catalogo.json") or {}).get("series", [])}
    estado = almacen.leer("estado.json") or {}
    salida, plazos = {}, reglas()
    for unidad, u in unidades().items():
        f = [fichas[i] for i in u["ids"] if i in fichas]
        completa = len(f) == len(u["ids"])
        ultimo = max((d[0] for x in f for d in x["ultimos"] if d[1] is not None), key=periodos.fin, default=None)
        motivo = agenda.toca(hoy, frecuencia=u["frecuencia"], ultimo=ultimo if completa else None, consulta=min((x["consultado"] for x in f), default=None),
                             publicacion=u["publicacion"], eventos=eventos, desde=u.get("desde"), minimo=min(plazos[i][1] for i in u["ids"]) // 2, fallida=unidad in estado.get("fallidas", []))
        if motivo:
            salida[unidad] = motivo
    valida = next((x["ultima_valida"] for x in estado.get("fuentes", []) if x["id"] == "calendario"), None)
    agotado = not eventos or eventos[-1]["fecha"] < (hoy + timedelta(days=7)).isoformat()
    if not valida or "calendario" in estado.get("fallidas", []) or hoy.weekday() == agenda.REVISION or (agotado and hoy.weekday() in agenda.INTERMEDIOS):
        salida["calendario"] = "busca el calendario del año siguiente" if agotado else "revisión semanal"
    return salida


def publicar_indices(reg: Registro, consultadas: list[str]) -> None:
    """Reconstruye catálogo, portada, sectores y estado a partir de lo que quedó publicado."""
    eventos = (almacen.leer("calendario.json") or {}).get("eventos", [])
    previo = {x["id"]: x for x in (almacen.leer("catalogo.json") or {}).get("series", [])}
    fichas, completas = [], {}
    for id_, (publicacion, rezago) in reglas().items():
        serie = almacen.leer(f"series/{id_}.json")
        if not serie:
            continue
        completas[id_] = serie
        con_dato = [d for d in serie["datos"] if d[1] is not None]
        ficha = {k: v for k, v in serie.items() if k != "datos"}
        if id_ in DESTACADAS:
            ficha["destacada"] = DESTACADAS[id_]
        ficha |= {"flujo": es_flujo(serie), "desde": con_dato[0][0], "n": len(con_dato), "ultimos": serie["datos"][-2:],
                  "consultado": reg.validas.get(id_) or previo.get(id_, {}).get("consultado") or serie["actualizado"],
                  "proximo": agenda.proximo(con_dato[-1][0], serie["frecuencia"], publicacion, eventos),
                  "atraso": atraso(con_dato[-1][0], serie["frecuencia"], reg.hoy, eventos, publicacion, rezago)}
        fichas.append(ficha)
    por_id = {f["id"]: f for f in fichas}
    almacen.escribir("catalogo.json", {"series": fichas})

    def recorte(id_):
        if id_ not in por_id:
            return None
        n = {"B": 22, "M": 121, "T": 61, "A": 26, "S": 270, "D": 1850}[por_id[id_]["frecuencia"]]
        return {**por_id[id_], "datos": completas[id_]["datos"][-n:]}
    almacen.escribir("portada.json", {"grupos": [{"nombre": g, "indicadores": [{"titulo": t, "id": i, "serie": recorte(i), "apoyo": {"titulo": at, **({"modo": a} if a == "suma12" else {"serie": recorte(a)})}}
                                                                               for i, t, a, at in lista]} for g, lista in PORTADA],
                                      "cinta": [{**recorte(i), "rotulo": r, "datos": recorte(i)["datos"][-300:]} for i, r in CINTA if i in por_id]})
    almacen.escribir("mapa.json", {"grupos": [{"nombre": n, "series": [{**por_id[i], "datos": completas[i]["datos"][-144:]} for i in ids if i in por_id]} for n, ids in MAPA]})
    almacen.escribir("sectores.json", {"sectores": [{"id": i, "nombre": n, "descripcion": d, "paneles": PANELES[i]} for i, n, d in SECTORES]})

    anterior = {f["id"]: f for f in (almacen.leer("estado.json") or {}).get("fuentes", [])}
    fuentes = []
    for clave, (nombre, url) in FUENTES.items():
        ant = anterior.get(clave, {})
        if clave not in consultadas:  # hoy no tocaba: sigue vigente lo que se supo la última vez
            fuentes.append({"id": clave, "nombre": nombre, "url": url, **{k: ant.get(k) for k in ("estado", "desde", "ultima_valida", "detalle")}})
            continue
        problemas = reg.problemas.get(clave, [])
        alguna = clave == "calendario" and not problemas or any(por_id[i]["origen"] == clave for i in reg.validas if i in por_id)
        fuentes.append({"id": clave, "nombre": nombre, "url": url, "estado": "ok" if not problemas else "parcial" if alguna else "fallo",
                        "desde": None if not problemas else (ant.get("estado") not in ("ok", None) and ant.get("desde")) or reg.hoy.isoformat(),  # primer día con problemas
                        "ultima_valida": reg.hoy.isoformat() if alguna else ant.get("ultima_valida"), "detalle": problemas[:12]})
    previo_estado = almacen.leer("estado.json") or {}
    if not consultadas and previo_estado:
        return  # solo se rehicieron los índices: no hubo consulta que anotar
    previas = set(previo_estado.get("fallidas", []))
    intentadas = set(unidades()) | {"calendario"} if reg.unidades is None else reg.unidades
    pendientes = {x for x in previas if x.split(":")[0] not in consultadas or x not in intentadas} | reg.fallidas
    almacen.escribir("estado.json", {"generado": datetime.now(ECUADOR).isoformat(timespec="minutes"), "consultadas": len([x for x in intentadas if x.split(":")[0] in consultadas]),
                                     "unidades": len(unidades()) + 1, "fallidas": sorted(pendientes), "fuentes": fuentes})


def main(pedidas: list[str]) -> int:
    hoy = datetime.now(ECUADOR).date()
    reg = Registro(hoy)
    if pedidas in ([], ["plan"]):
        motivos = plan(hoy)
        reg.unidades = set(motivos)
        todas = len(unidades()) + 1
        print(f"Hoy tocan {len(motivos)} de {todas} consultas:")
        for motivo in sorted(set(motivos.values())):
            print(f"  {motivo}: {', '.join(u for u, m in motivos.items() if m == motivo)}")
        if pedidas:
            return 0
        consultadas = sorted({u.split(":")[0] for u in motivos})
    elif pedidas == ["indices"]:
        consultadas = []
    else:
        consultadas = list(FUENTES) if pedidas == ["todo"] else pedidas
        if desconocidas := set(consultadas) - set(FUENTES):
            print(f"Fuentes desconocidas: {', '.join(sorted(desconocidas))}. Use: {', '.join(FUENTES)}")
            return 2
    if "calendario" in consultadas:
        with reg.consultando("calendario"):
            almacen.escribir("calendario.json", {"eventos": calendario.descargar()})
    tareas = {"bcedata": series_bcedata, "indicadores": series_indicadores, "inec": series_inec, "sri": series_sri}
    for clave, tarea in tareas.items():
        if clave in consultadas:
            tarea(reg)
    for clave, tarea in (("semanal", series_semanales), ("cnt", series_cnt), ("imaec", series_imaec)):
        if clave in consultadas:
            with reg.consultando(clave):
                tarea(reg)
    if consultadas:
        print(f"{len(reg.validas)} series válidas; problemas: { {k: len(v) for k, v in reg.problemas.items()} or 'ninguno'}")
    if consultadas:
        anotar_novedades(reg.novedades, hoy)
    publicar_indices(reg, consultadas)
    return 1 if consultadas and set(reg.problemas) >= set(consultadas) and not reg.validas else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
