"""Avisos de fallas y páginas que se crean al publicar."""
import json
import re
import shutil
import xml.etree.ElementTree as ET
from datetime import date

import pytest

from descarga import actualizar, almacen, aviso, paginas

HOY = date(2026, 12, 27)
FUENTE = {"id": "sri", "nombre": "SRI", "url": "https://example.org", "estado": "fallo", "desde": "2026-12-26", "ultima_valida": "2026-12-25", "detalle": ["HTTP 503"]}


class Api:
    """GitHub de mentira: guarda los pedidos y devuelve los avisos abiertos."""

    def __init__(self, abiertos=()):
        self.abiertos, self.pedidos = list(abiertos), []

    def __call__(self, metodo, ruta, **campos):
        if metodo == "GET":
            return self.abiertos
        self.pedidos.append((metodo, ruta, campos))


def abierto(cuerpo, autor=aviso.AUTOR):
    return {"number": 7, "title": aviso.TITULO, "body": cuerpo, "user": {"login": autor}}


def test_un_solo_dia_no_avisa_y_dos_si():
    assert aviso.afectadas({"fuentes": [{**FUENTE, "desde": "2026-12-27"}]}, HOY) == []
    assert [f["id"] for f in aviso.afectadas({"fuentes": [FUENTE, {**FUENTE, "id": "inec", "estado": "ok", "desde": None}]}, HOY)] == ["sri"]


def test_abre_actualiza_y_cierra_un_unico_aviso():
    api = Api()
    aviso.avisar([FUENTE], False, "jp1309/x", "https://e", api)
    assert [p[:2] for p in api.pedidos] == [("POST", "repos/jp1309/x/issues")] and "HTTP 503" in api.pedidos[0][2]["body"]
    cuerpo = api.pedidos[0][2]["body"]
    igual = Api([abierto(cuerpo)])
    aviso.avisar([FUENTE], False, "jp1309/x", "https://e", igual)
    assert igual.pedidos == []  # no insiste todos los días con lo mismo
    otra = Api([abierto(cuerpo)])
    aviso.avisar([FUENTE, {**FUENTE, "id": "inec"}], False, "jp1309/x", "https://e", otra)
    assert [p[0] for p in otra.pedidos] == ["PATCH", "POST"]
    cierra = Api([abierto(cuerpo)])
    aviso.avisar([], False, "jp1309/x", "https://e", cierra)
    assert cierra.pedidos[-1] == ("PATCH", "repos/jp1309/x/issues/7", {"state": "closed"})
    ajeno = Api([abierto("texto", autor="otra-persona")])
    aviso.avisar([], False, "jp1309/x", "https://e", ajeno)
    assert ajeno.pedidos == []  # nunca toca lo que escribió otra persona


def test_avisa_si_el_proceso_se_interrumpe():
    api = Api()
    aviso.avisar([], True, "jp1309/x", "https://e", api)
    assert "no terminó" in api.pedidos[0][2]["body"]


def test_estado_recuerda_el_primer_dia_con_problemas(monkeypatch, tmp_path):
    shutil.copytree(almacen.RAIZ, tmp_path / "datos")
    monkeypatch.setattr(almacen, "RAIZ", tmp_path / "datos")
    for dia, problema, esperado in (("2026-12-27", True, "2026-12-27"), ("2026-12-28", True, "2026-12-27"), ("2026-12-29", False, None), ("2026-12-30", True, "2026-12-30")):
        reg = actualizar.Registro(date.fromisoformat(dia))
        reg.unidades = {"sri:recaudacion"}
        if problema:
            reg.fallo("sri", "HTTP 503")
        actualizar.publicar_indices(reg, ["sri"])
        sri = next(f for f in almacen.leer("estado.json")["fuentes"] if f["id"] == "sri")
        assert sri["desde"] == esperado, dia


@pytest.fixture(scope="module")
def publicado(tmp_path_factory):
    sitio = tmp_path_factory.mktemp("sitio")
    for n in ("serie.html", "sector.html"):
        shutil.copy(almacen.RAIZ.parent / n, sitio / n)
    (sitio / "datos").mkdir()
    for n in ("catalogo.json", "sectores.json"):
        shutil.copy(almacen.RAIZ / n, sitio / "datos" / n)
    paginas.generar(sitio)
    return sitio


def test_cada_serie_y_sector_tiene_su_pagina(publicado):
    series = json.loads((publicado / "datos/catalogo.json").read_text("utf-8"))["series"]
    titulos = set()
    for s in series:
        t = (publicado / f"serie-{s['id']}.html").read_text("utf-8")
        assert f'data-id="{s["id"]}"' in t and f'href="{paginas.PUBLICO}serie-{s["id"]}.html"' in t
        titulos.add(re.search("<title>(.*?)</title>", t)[1])
        assert s["fuente"].split("(")[0].strip() in re.search('name="description" content="([^"]*)"', t)[1]
    assert len(titulos) == len(series)
    mapa = ET.parse(publicado / "sitemap.xml").getroot()
    assert len(mapa) == len(series) + 8 + len(paginas.FIJAS)


def test_descripcion_con_formato_del_portal():
    s = {"nombre": "Inflación anual", "unidad": "% frente al mismo mes del año anterior", "dec": 1, "ultimos": [["2026-10", 1.4], ["2026-11", 2.04]], "desde": "2006-01", "fuente": "BCE"}
    assert paginas.descripcion_serie(s) == "Inflación anual en Ecuador: 2,0 % frente al mismo mes del año anterior, noviembre de 2026. Gráfico e historia desde 2006, con descarga en Excel. Fuente: BCE."
    assert paginas.numero(-1234.56, 1) == "−1.234,6" and paginas.periodo("2026-12-24") == "24 de diciembre de 2026"


def test_avisa_si_el_calendario_daba_algo_por_publicado():
    s = {"origen": "bcedata", "cuadro": "PIB", "fuente_url": "https://example.org", "frecuencia": "T", "ultimos": [["2026-T1", 1], ["2026-T2", 2]], "atraso": {"periodo": "2026-T3", "fecha": "2026-12-24", "criterio": "calendario"}}
    detenida = {**s, "cuadro": "Confianza", "frecuencia": "M", "ultimos": [["2026-04", 1], ["2026-05", 2]], "atraso": {"periodo": "2026-10", "fecha": "2026-11-30", "criterio": "calendario"}}
    faltan = aviso.ausentes([s, {**s, "id": "otra"}, detenida, {**s, "atraso": None}])
    assert [(x["cuadro"], x["periodo"], x["n"]) for x in faltan] == [("PIB", "2026-T3", 2)]
    api = Api()
    aviso.avisar([], False, "jp1309/x", "https://e", api, faltan)
    assert "falta 2026-T3" in api.pedidos[0][2]["body"]
