"""Revisión de lo que está publicado en sitio/datos."""
import json
import re
from datetime import date, timedelta
from pathlib import Path

import pytest

from descarga import almacen
from descarga.actualizar import reglas
from descarga.catalogo import BUSCADAS, CINTA, MAPA, PANELES, PORTADA
from descarga.validar import validar

SITIO = Path(__file__).resolve().parent.parent / "sitio"
DATOS = SITIO / "datos"


def leer(ruta):
    return json.loads((DATOS / ruta).read_text(encoding="utf-8"))


def test_cada_serie_es_valida_y_lleva_su_ficha():
    archivos = sorted(DATOS.glob("series/*.json"))
    assert {a.stem for a in archivos} == set(reglas()) == {s["id"] for s in leer("catalogo.json")["series"]}
    for a in archivos:
        s = json.loads(a.read_text(encoding="utf-8"))
        assert validar(s, None, hoy=date.today() + timedelta(days=1)) == [], a.stem
        assert all(s[k] for k in ("nombre", "corto", "unidad", "fuente", "fuente_url", "cuadro", "actualizado")), a.stem
        assert s["tipo"] in ("nivel", "indice", "saldo", "tasa") and (s["dif"] or s["tipo"] in ("nivel", "indice")), a.stem


def test_portada_y_paneles_usan_series_existentes():
    ids = set(reglas())
    assert {x for _, g in PORTADA for i, _, a, _ in g for x in (i, a) if x != "suma12"} <= ids
    assert set(BUSCADAS) <= ids
    assert {i for ps in PANELES.values() for p in ps for i in p["series"]} <= ids
    assert {i for i, _ in CINTA} | {i for _, g in MAPA for i in g} <= ids
    assert all(s["flujo"] for g in leer("mapa.json")["grupos"] for s in g["series"])  # nunca se suman saldos
    assert [len(g["indicadores"]) for g in leer("portada.json")["grupos"]] == [3, 3, 3, 3] and len(leer("sectores.json")["sectores"]) == 8


def test_sin_correos_ni_rayas_largas():
    for a in [*SITIO.glob("*.html"), *SITIO.glob("js/*.js"), *DATOS.rglob("*.json")]:
        t = a.read_text(encoding="utf-8")
        assert "\u2014" not in t, a.name
        assert not re.search(r"[\w.]+@[\w-]+\.\w+", t), a.name


def test_riesgo_pais_diario_coincide_con_el_cierre_mensual():
    diario, cierre = dict(leer("series/riesgo-pais-diario.json")["datos"]), {}
    for p in sorted(diario):
        cierre[p[:7]] = diario[p]
    mensual = {p: v for p, v in leer("series/riesgo-pais.json")["datos"] if v is not None and p >= "2020-01"}
    assert sum(abs(cierre[p] - v) < 0.01 for p, v in mensual.items() if p in cierre) >= 0.95 * len(mensual)


def test_acumulados_vuelven_a_empezar_cada_enero():
    """La deuda externa viene acumulada en el año. Si la fuente cambia a flujo mensual, el rótulo dejaría de ser cierto."""
    acumuladas = [s["id"] for s in leer("catalogo.json")["series"] if s["unidad"].endswith("USD, acumulado desde enero")]
    assert len(acumuladas) == 6
    for i in acumuladas:
        d = [x for x in leer(f"series/{i}.json")["datos"] if x[1] is not None]
        assert all(b[1] >= a[1] - 0.01 for a, b in zip(d, d[1:]) if a[0][:4] == b[0][:4]), i


def test_ninguna_serie_esta_en_cero():
    """Un cuadro que llega lleno de ceros suele ser un cuadro sin datos, no una medición."""
    for a in DATOS.glob("series/*.json"):
        v = [x[1] for x in json.loads(a.read_text(encoding="utf-8"))["datos"] if x[1] is not None]
        assert any(v[-6:]), a.stem


def test_identidades_contables():
    x = lambda i: dict(leer(f"series/{i}.json")["datos"])
    ing, cos, dif = x("der-ingreso-total"), x("der-costo-total"), x("der-diferencia-total")
    assert all(abs(ing[p] - cos[p] - dif[p]) < 0.01 for p in dif)
    i, e, r = x("caja-ingresos"), x("caja-erogaciones"), x("caja-resultado")
    assert all(abs(i[p] - e[p] - r[p]) < 0.15 for p in r)  # hasta 2004 la fuente redondea a un decimal


@pytest.mark.control
@pytest.mark.parametrize("id_,periodo,valor", [
    ("reservas-mensual", "2026-11", 10565.87), ("crudo-oriente", "2026-10", 90.84), ("produccion-petrolera", "2026-10", 448.7),
    ("riesgo-pais", "2026-11", 587.25), ("pib-trimestral", "2026-T3", 2.3), ("pib-interanual", "2026-T3", 5.3)])
def test_valores_de_control(id_, periodo, valor):
    """Valores entregados por el autor, consultados el 23 de diciembre de 2026, y PIB del tercer trimestre según la presentación del BCE. El BCE puede revisarlos."""
    decimales = len(str(valor).split(".")[1])
    assert round(dict(leer(f"series/{id_}.json")["datos"])[periodo], decimales) == valor


def test_cada_pagina_tiene_los_elementos_que_busca_su_programa():
    """Si falta un id, la página entera deja de cargar."""
    sitio = almacen.RAIZ.parent
    for pagina in sitio.glob("*.html"):
        texto = pagina.read_text("utf-8")
        programa = re.search(r'src="(js/\w+\.js)"', texto)[1]
        ids = set(re.findall(r'\bid="([\w-]+)"', texto))
        faltan = {x for x in re.findall(r'\$\("#([\w-]+)"\)', (sitio / programa).read_text("utf-8")) if x not in ids}
        assert not faltan, (pagina.name, faltan)


def test_cada_serie_esta_en_el_sector_de_su_tema():
    """El número del cuadro del BCE dice el tema. Gana el prefijo más largo."""
    temas = {"1.": "dinero", "2.": "fiscal", "3.": "externo", "3.3.1": "fiscal", "3.4.3": "riesgo", "4.1.": "petroleo", "4.2.": "precios", "4.2.2": "empleo", "4.2.3": "empleo", "4.3.": "actividad", "4.5.": "actividad"}
    series = leer("catalogo.json")["series"]
    for s in series:
        tema = max((t for t in temas if s["origen"] == "bcedata" and s["cuadro"].startswith(t)), key=len, default=None)
        if tema and s["id"] != "inflacion-eeuu":  # viene en el cuadro de tasas internacionales, pero es un precio
            assert s["sector"] == temas[tema], (s["id"], s["cuadro"])
        if s["id"].startswith("pagos-") or s["origen"] == "semanal":
            assert s["sector"] == "dinero", s["id"]
    sector = {s["id"]: s["sector"] for s in series}
    ajenas = [(k["id"], p["titulo"], i) for k in leer("sectores.json")["sectores"] for p in k["paneles"] for i in p["series"] if sector[i] != k["id"]]
    assert not ajenas, ajenas


def test_depositos_son_los_de_la_liquidez_total():
    """Las mismas dos partes que componen M2 en BCEData. Hasta julio de 2015 el reporte semanal suma, además, BEV y CFN."""
    x = lambda i: dict(leer(f"series/{i}.json")["datos"])
    d, vista, cuasidinero = x("depositos-total"), x("depositos-vista"), x("cuasidinero")
    comunes = [p for p in d if p in vista and p in cuasidinero]
    assert len(comunes) > 200
    for p in comunes:
        resto = d[p] - vista[p] - cuasidinero[p]
        assert -0.5 < resto < (130 if p < "2015-08" else 0.5), (p, resto)
    bancos, coop = x("depositos-bancos"), x("cuasidinero-cooperativas")
    assert all(bancos[p] + coop[p] < d[p] for p in d)
