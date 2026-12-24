"""Pruebas del núcleo. Los números de este archivo son ficticios y solo sirven para probar."""
from datetime import date

import pytest

from descarga import almacen, periodos
from descarga.validar import validar

HOY = date(2026, 12, 24)


def serie(datos, f="M"):
    return {"id": "prueba", "frecuencia": f, "datos": datos}


def meses(n, valor=lambda i: 100.0 + i, desde="2025-01"):
    return [[periodos.desplazar(desde, i, "M"), valor(i)] for i in range(n)]


def test_periodos():
    assert periodos.desplazar("2026-01", -1, "M") == "2025-12"
    assert periodos.desplazar("2026-T1", -1, "T") == "2025-T4"
    assert periodos.hace_un_anio("2026-T2", "T") == "2025-T2"
    assert periodos.hace_un_anio("2026-11-27", "D") is None
    assert periodos.fin("2024-02") == date(2024, 2, 29)
    assert periodos.fin("2026-T2") == date(2026, 6, 30)
    assert not periodos.valido("2026-13", "M")
    assert not periodos.valido("2026-02-30", "D")


def test_acepta_serie_correcta_y_dato_nuevo():
    assert validar(serie(meses(13)), serie(meses(12)), hoy=HOY) == []


@pytest.mark.parametrize("datos,texto", [
    ([], "vacía"),
    ([["2026-01", None], ["2026-02", None]], "vacía"),
    ([["ene-26", 1.0], ["feb-26", 2.0]], "formato"),
    ([["2026-01", 1.0], ["2026-01", 2.0]], "repetidos"),
    ([["2026-02", 1.0], ["2026-01", 2.0]], "orden"),
    ([["2026-01", 1.0], ["2027-01", 2.0]], "futuro"),
    ([["2026-01", 1.0], ["2026-02", float("nan")]], "no numérico"),
])
def test_rechaza_datos_malos(datos, texto):
    assert any(texto in p for p in validar(serie(datos), None, hoy=HOY))


def test_rechaza_retroceso_y_cambio_de_unidad():
    previa = serie(meses(20))
    assert any("retrocede" in p for p in validar(serie(meses(19)), previa, hoy=HOY))
    assert any("unidad" in p for p in validar(serie(meses(20, lambda i: (100.0 + i) * 1000)), previa, hoy=HOY))


def test_rango():
    assert any("rango" in p for p in validar(serie(meses(3)), None, hoy=HOY, rango=(0, 50)))


def test_fuente_fallida_conserva_lo_anterior(tmp_path):
    assert almacen.guardar_serie(serie(meses(12)), hoy=date(2026, 12, 1), raiz=tmp_path) == []
    antes = almacen.leer("series/prueba.json", tmp_path)
    assert almacen.guardar_serie(serie([]), hoy=HOY, raiz=tmp_path)
    assert almacen.leer("series/prueba.json", tmp_path) == antes


def test_actualizado_solo_cambia_con_datos_nuevos(tmp_path):
    almacen.guardar_serie(serie(meses(12)), hoy=date(2026, 12, 1), raiz=tmp_path)
    almacen.guardar_serie(serie(meses(12)), hoy=date(2026, 12, 2), raiz=tmp_path)
    s = almacen.leer("series/prueba.json", tmp_path)
    assert (s["consultado"], s["actualizado"]) == ("2026-12-02", "2026-12-01")
    almacen.guardar_serie(serie(meses(13)), hoy=date(2026, 12, 3), raiz=tmp_path)
    assert almacen.leer("series/prueba.json", tmp_path)["actualizado"] == "2026-12-03"
