"""Revisión de lo que está publicado en sitio/datos."""
import json
import re
from datetime import date, timedelta
from pathlib import Path

import pytest

from descarga.actualizar import reglas
from descarga.catalogo import CINTA, MAPA, PANELES, PORTADA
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
    assert {x for i, _, a, _ in PORTADA for x in (i, a) if x} <= ids
    assert {i for ps in PANELES.values() for p in ps for i in p["series"]} <= ids
    assert {i for i, _ in CINTA} | {i for _, g in MAPA for i in g} <= ids
    assert all(s["flujo"] for g in leer("mapa.json")["grupos"] for s in g["series"])  # nunca se suman saldos
    assert len(leer("portada.json")["indicadores"]) == 10 and len(leer("sectores.json")["sectores"]) == 8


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


@pytest.mark.control
@pytest.mark.parametrize("id_,periodo,valor", [
    ("reservas-mensual", "2026-11", 10565.87), ("crudo-oriente", "2026-10", 90.84), ("produccion-petrolera", "2026-10", 448.7),
    ("riesgo-pais", "2026-11", 587.25), ("pib-trimestral", "2026-T2", -1.3)])
def test_valores_de_control(id_, periodo, valor):
    """Valores entregados por el autor, consultados el 23 de diciembre de 2026. El BCE puede revisarlos."""
    decimales = len(str(valor).split(".")[1])
    assert round(dict(leer(f"series/{id_}.json")["datos"])[periodo], decimales) == valor
