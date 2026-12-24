"""Actualización completa: descarga cada fuente, valida, publica lo válido y registra lo que falló.

Uso: python -m descarga.actualizar [bcedata semanal indicadores imaec inec sri calendario]
Sin argumentos consulta todo. El código de salida es 0 aunque falle una fuente: el sitio sigue
mostrando el último dato válido y lo avisa. Es 1 solo si no se pudo leer ninguna.
"""
from __future__ import annotations

import sys
from datetime import date, datetime, timedelta, timezone

from . import almacen, bcedata, calendario, imaec, indicadores, inec, periodos, semanal, sri
from .catalogo import (AMBITOS, BCE, CINTA, CUADROS, DOMINIOS, EMPLEO, EMPLEO_T, IMAEC, INDICADORES, MAPA, MUSD, NOTA_EMPLEO, NOTA_IMAEC, PANELES, PB, PCT, PORTADA, PP, RMS,
                       SECTORES, SEMANAL, SRI)
from .red import ErrorDeFuente

ECUADOR = timezone(timedelta(hours=-5))
GRACIA = 4  # días entre la fecha del calendario y el aviso de atraso
FUENTES = {
    "bcedata": ("BCEData, Banco Central del Ecuador (BCE)", bcedata.PORTAL),
    "semanal": ("Reporte Monetario Semanal, Banco Central del Ecuador (BCE)", semanal.INDICE),
    "indicadores": ("Indicadores diarios, Banco Central del Ecuador (BCE)", indicadores.PORTAL),
    "imaec": ("Indicador Mensual de Actividad Económica (IMAEc), Banco Central del Ecuador (BCE)", imaec.INDICE),
    "inec": ("Empleo (ENEMDU), Instituto Nacional de Estadística y Censos (INEC)", f"{inec.SITIO}/estadisticas-laborales-enemdu/"),
    "sri": ("Datos abiertos, Servicio de Rentas Internas (SRI)", sri.PORTAL),
    "calendario": ("Calendario de publicaciones, Banco Central del Ecuador (BCE)", "https://contenido.bce.fin.ec/calendario-de-publicaciones/"),
}


def decimales(serie: dict) -> int:
    """Decimales que se muestran en pantalla. Las descargas llevan siempre el valor completo."""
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


class Registro:
    def __init__(self, hoy: date):
        self.hoy, self.problemas, self.validas, self.reglas = hoy, {}, {}, {}

    def fallo(self, fuente: str, texto: str) -> None:
        self.problemas.setdefault(fuente, []).append(texto)
        print(f"[{fuente}] {texto}", flush=True)

    def guardar(self, fuente: str, serie: dict, *, rango=None) -> None:
        serie = {**serie, "origen": fuente}
        serie.setdefault("nota", "")
        serie["datos"] = [[p, None if v is None else round(v, 6)] for p, v in serie["datos"]]
        serie["dec"] = decimales(serie)
        problemas = almacen.guardar_serie(serie, hoy=self.hoy, rango=rango)
        if problemas:
            self.fallo(fuente, f"{serie['nombre']}: {'; '.join(problemas)}")
        else:
            self.validas[serie["id"]] = self.hoy.isoformat()


def series_bcedata(reg: Registro) -> None:
    estructuras: dict[int, dict] = {}
    for c in CUADROS:
        g = c["grupo"]
        try:
            if g not in estructuras:
                estructuras[g] = bcedata.estructura(g)
            datos = bcedata.cuadro(g, c["frecuencia"], c["unidad_bce"], estructuras[g])
        except ErrorDeFuente as e:
            reg.fallo("bcedata", f"cuadro {g}: {e}")
            continue
        titulo = " ".join(estructuras[g]["context"].get("nom_alias_grupo", "").split())
        for x in c["series"]:
            d = datos.get(x["numero"])
            if d is None or not bcedata.normalizar(d["etiqueta"]).startswith(bcedata.normalizar(x["etiqueta"])) \
                    or bcedata.normalizar(x.get("ruta", "")) not in bcedata.normalizar(d["ruta"]):
                reg.fallo("bcedata", f"cuadro {g}: la serie {x['numero']} ya no es {x['etiqueta']!r}")
                continue
            f = c.get("escala", 1)
            serie = {k: x.get(k, c.get(k)) for k in ("id", "nombre", "corto", "unidad", "tipo", "dif", "nota")}
            reg.guardar("bcedata", {**serie, "nota": serie["nota"] or "", "sector": c["sector"], "frecuencia": bcedata.FRECUENCIAS[c["frecuencia"]],
                                    "fuente": BCE, "fuente_url": bcedata.PORTAL, "cuadro": titulo,
                                    "datos": [[p, None if v is None else v * f] for p, v in d["datos"]]}, rango=c.get("rango"))


def series_inec(reg: Registro) -> None:
    try:
        series_inec_trimestral(reg)
    except ErrorDeFuente as e:
        reg.fallo("inec", str(e))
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
                            "nota": "Saldo en la fecha de corte de cada reporte y al cierre de cada mes.", "cuadro": "Hoja IMS5, sistema de balances", "datos": datos["reservas"]})
    for clave, (id_s, id_m, nombre, corto, hoja) in SEMANAL.items():
        base = {**comun, "corto": corto, "cuadro": f"Hoja {hoja}"}
        if id_s:
            reg.guardar("semanal", {**base, "id": id_s, "nombre": f"{nombre}, dato semanal", "frecuencia": "S", "datos": datos["semanas"][clave],
                                    "nota": "Cifras provisionales en la fecha de corte de cada reporte y al cierre de cada mes. Cada reporte solo conserva las semanas de su mes, por lo que la historia comienza con los reportes de 2026."})
        if id_m:
            reg.guardar("semanal", {**base, "id": id_m, "nombre": f"{nombre}, cierre de mes", "frecuencia": "M", "datos": datos["meses"][clave],
                                    "nota": "Saldo al final del mes. Los últimos meses son provisionales."})


def series_indicadores(reg: Registro) -> None:
    grupos: dict[tuple, list] = {}
    for x in INDICADORES:
        grupos.setdefault((x["archivo"], x["frecuencia"]), []).append(x)
    for (archivo, frecuencia), lista in grupos.items():
        for x in lista:
            x.setdefault("medida", "")
        try:
            datos = indicadores.descargar(archivo, lista, frecuencia)
        except ErrorDeFuente as e:
            reg.fallo("indicadores", str(e))
            continue
        for x in lista:
            f = x.get("escala", 1)
            reg.guardar("indicadores", {**{k: x.get(k) for k in ("id", "nombre", "corto", "unidad", "tipo", "dif", "sector", "frecuencia")}, "nota": x.get("nota", ""),
                                        "fuente": BCE, "fuente_url": indicadores.PORTAL, "cuadro": f"Series de datos de la portada, {x['indicador']}",
                                        "datos": [[p, v * f] for p, v in datos[x["id"]]]}, rango=x.get("rango"))


def series_imaec(reg: Registro) -> None:
    datos = imaec.descargar()
    for clave, id_, nombre, corto, tipo in IMAEC:
        tasa = tipo == "tasa"
        reg.guardar("imaec", {"id": id_, "nombre": nombre, "corto": corto, "tipo": tipo, "dif": PP if tasa else None, "sector": "actividad", "frecuencia": "M",
                              "unidad": "% frente al mismo mes del año anterior" if tasa else "índice, 2018 = 100", "nota": NOTA_IMAEC + (" Variación de la serie ajustada, calculada por el BCE." if tasa else ""),
                              "fuente": BCE, "fuente_url": imaec.INDICE, "cuadro": "Cuadros de resultados del IMAEc", "datos": datos[clave]}, rango=(-95, 500))


def series_sri(reg: Registro) -> None:
    for cual, conceptos in SRI.items():
        datos = sri.actualizar(cual, reg.hoy)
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
    r["reservas"] = ("Reporte de Datos Monetario Semanal", 12)
    r |= {x["id"]: (x.get("publicacion"), x["rezago"]) for x in INDICADORES}
    r |= {x[1]: ("Reporte del IMAEc", 90) for x in IMAEC}
    return r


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
        ficha |= {"flujo": es_flujo(serie), "desde": con_dato[0][0], "n": len(con_dato), "ultimos": serie["datos"][-2:],
                  "consultado": reg.validas.get(id_) or previo.get(id_, {}).get("consultado") or serie["actualizado"],
                  "atraso": atraso(con_dato[-1][0], serie["frecuencia"], reg.hoy, eventos, publicacion, rezago)}
        fichas.append(ficha)
    por_id = {f["id"]: f for f in fichas}
    almacen.escribir("catalogo.json", {"series": fichas})

    def recorte(id_):
        if id_ not in por_id:
            return None
        n = {"M": 121, "T": 61, "A": 26, "S": 270, "D": 1310}[por_id[id_]["frecuencia"]]
        return {**por_id[id_], "datos": completas[id_]["datos"][-n:]}
    almacen.escribir("portada.json", {"indicadores": [{"titulo": t, "id": i, "serie": recorte(i), "apoyo": {"titulo": at, "serie": recorte(a)} if a else None}
                                                      for i, t, a, at in PORTADA],
                                      "cinta": [{**recorte(i), "rotulo": r, "datos": recorte(i)["datos"][-300:]} for i, r in CINTA if i in por_id]})
    almacen.escribir("mapa.json", {"grupos": [{"nombre": n, "series": [{**por_id[i], "datos": completas[i]["datos"][-144:]} for i in ids if i in por_id]} for n, ids in MAPA]})
    almacen.escribir("sectores.json", {"sectores": [{"id": i, "nombre": n, "descripcion": d, "paneles": PANELES[i]} for i, n, d in SECTORES]})

    anterior = {f["id"]: f for f in (almacen.leer("estado.json") or {}).get("fuentes", [])}
    fuentes = []
    for clave, (nombre, url) in FUENTES.items():
        ant = anterior.get(clave, {})
        if clave not in consultadas:
            fuentes.append({"id": clave, "nombre": nombre, "url": url, **{k: ant.get(k) for k in ("estado", "ultima_valida", "detalle")}})
            continue
        problemas = reg.problemas.get(clave, [])
        alguna = clave == "calendario" and not problemas or any(por_id[i]["origen"] == clave for i in reg.validas if i in por_id)
        fuentes.append({"id": clave, "nombre": nombre, "url": url, "estado": "ok" if not problemas else "parcial" if alguna else "fallo",
                        "ultima_valida": reg.hoy.isoformat() if alguna else ant.get("ultima_valida"), "detalle": problemas[:12]})
    almacen.escribir("estado.json", {"generado": datetime.now(ECUADOR).isoformat(timespec="minutes"), "fuentes": fuentes})


def main(pedidas: list[str]) -> int:
    hoy = datetime.now(ECUADOR).date()
    reg = Registro(hoy)
    consultadas = pedidas or list(FUENTES)
    tareas = {"bcedata": series_bcedata, "semanal": series_semanales, "indicadores": series_indicadores, "imaec": series_imaec,
              "inec": series_inec, "sri": series_sri}
    if "calendario" in consultadas:
        try:
            almacen.escribir("calendario.json", {"eventos": calendario.descargar()})
        except (ErrorDeFuente, ValueError, KeyError) as e:
            reg.fallo("calendario", str(e))
    for clave, tarea in tareas.items():
        if clave in consultadas:
            try:
                tarea(reg)
            except Exception as e:  # una fuente rota no debe impedir que se publiquen las demás
                reg.fallo(clave, f"{type(e).__name__}: {e}" if not isinstance(e, ErrorDeFuente) else str(e))
    if consultadas != ["indices"]:
        print(f"{len(reg.validas)} series válidas; problemas: { {k: len(v) for k, v in reg.problemas.items()} or 'ninguno'}")
    publicar_indices(reg, consultadas)
    return 1 if consultadas != ["indices"] and set(reg.problemas) >= set(consultadas) and not reg.validas else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
