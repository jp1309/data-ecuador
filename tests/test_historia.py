"""Unión de la historia oficial con la fuente vigente. Los números de las dos primeras pruebas son ficticios."""
from datetime import date

from descarga import actualizar, almacen
from descarga.historia import interpretar_tasas
from descarga.semanal import ESTADO


def test_une_solo_lo_que_falta(monkeypatch):
    guardado = {}
    monkeypatch.setattr(actualizar, "HISTORIA", {"x": {"datos": [["2010-01", 1], ["2010-02", 2], ["2010-03", 99]], "corte": "cambia", "nota": "Antes: otra."}})
    monkeypatch.setattr(almacen, "guardar_serie", lambda s, **k: guardado.update(s) or [])
    actualizar.Registro(date(2026, 12, 24)).guardar("bcedata", {"id": "x", "nombre": "X", "unidad": "u", "tipo": "nivel", "frecuencia": "M", "nota": "Nota.", "datos": [["2010-03", 3], ["2010-04", 4]]})
    assert guardado["datos"] == [["2010-01", 1], ["2010-02", 2], ["2010-03", 3], ["2010-04", 4]]  # manda la fuente vigente
    assert guardado["empalme"] == {"desde": "2010-03", "texto": "cambia"} and guardado["nota"] == "Nota. Antes: otra."


def test_tasas_de_la_pagina_mensual():
    pagina = "<p>Tasa Pasiva Efectiva Referencial 9,99</p><td>Pasiva Referencial</td><td>5.61</td><td>Activa Referencial</td><td>10,82</td><td>M&aacute;xima Convencional</td><td>14.03</td>"
    assert interpretar_tasas(pagina) == {"tasa-pasiva": 5.61, "tasa-activa": 10.82, "tasa-maxima": 14.03}
    assert interpretar_tasas("<p>sin datos</p>") == {}


def test_historia_publicada():
    for id_, h in almacen.leer("historia.json", ESTADO).items():
        s = almacen.leer(f"series/{id_}.json")
        assert s["datos"][0][0] <= "2008", id_
        assert bool(h.get("corte")) == ("empalme" in s), id_
        periodos = [p for p, _ in s["datos"]]
        assert periodos == sorted(set(periodos)), id_


def test_nada_anterior_a_2000(tmp_path):
    s = {"id": "x", "frecuencia": "A", "datos": [["1998", 1], ["1999", 2], ["2000", 3], ["2001", 4]]}
    assert almacen.guardar_serie(s, hoy=date(2026, 12, 24), raiz=tmp_path) == []
    assert [p for p, _ in almacen.leer("series/x.json", tmp_path)["datos"]] == ["2000", "2001"]
    for ficha in almacen.leer("catalogo.json")["series"]:
        assert ficha["desde"] >= "2000", ficha["id"]
