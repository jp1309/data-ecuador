"""Qué se consulta cada día. Fechas de 2026: 21 lunes, 22 martes, 24 jueves, 25 viernes, 27 domingo (diciembre)."""
from datetime import date

import pytest

from descarga import agenda
from descarga.actualizar import plan, reglas, unidades

LUN, MAR, JUE, VIE, DOM = (date(2026, 12, d) for d in (21, 22, 24, 25, 27))
EV = [{"nombre": "Informe", "fecha": "2026-11-05", "periodo": "2026-10"}, {"nombre": "Informe", "fecha": "2026-12-04", "periodo": "2026-11"},
      {"nombre": "Informe", "fecha": "2026-12-24", "periodo": "2026-12"}, {"nombre": "Otro", "fecha": "2026-12-31", "periodo": None}]


def toca(hoy, ultimo, frecuencia="M", consulta="2026-12-20", **k):
    return agenda.toca(hoy, frecuencia=frecuencia, ultimo=ultimo, consulta=consulta, eventos=EV, **k)


def test_diario_siempre_y_anual_solo_en_la_revision():
    assert toca(MAR, "2026-12-21", "D") == "dato diario"
    assert toca(LUN, "2025", "A") is None and toca(DOM, "2025", "A") == "revisión semanal"


def test_con_calendario_espera_la_fecha_y_no_repite_lo_que_ya_llego():
    assert toca(MAR, "2026-11", publicacion="Informe") is None
    assert toca(JUE, "2026-11", publicacion="Informe") == "fecha del calendario"
    assert toca(VIE, "2026-11", publicacion="Informe") == "fecha del calendario"  # insiste si no llegó
    assert toca(VIE, "2026-12", publicacion="Informe") is None


def test_un_atraso_largo_se_consulta_dos_veces_por_semana():
    assert toca(MAR, "2026-10", publicacion="Informe") is None
    assert toca(LUN, "2026-10", publicacion="Informe") == "atrasado según el calendario"


def test_sin_calendario_espera_el_plazo_minimo():
    assert toca(LUN, "2026-10", minimo=30) is None  # noviembre terminó hace 21 días
    assert toca(LUN, "2026-10", minimo=20) == "podría haber dato nuevo"
    assert toca(MAR, "2026-10", minimo=20) is None
    assert toca(MAR, "2026-10", desde=15) == "plazo habitual"


def test_cuando_el_calendario_termina_usa_el_plazo_que_tuvo():
    enero = date(2027, 2, 5)  # viernes; el calendario de prueba acaba en 2026
    assert agenda.plazo("M", "Informe", EV) == 4
    assert toca(enero, "2026-12", publicacion="Informe", consulta="2027-01-31") == "plazo habitual"
    assert toca(date(2027, 2, 2), "2026-12", publicacion="Informe", consulta="2027-01-31") is None


@pytest.mark.parametrize("k,motivo", [(dict(fallida=True), "falló la última vez"), (dict(consulta=None), "primera consulta"), (dict(consulta="2026-12-13"), "revisión semanal")])
def test_repite_fallas_y_consultas_viejas(k, motivo):
    assert toca(MAR, "2026-11", publicacion="Informe", **k) == motivo


def test_toda_serie_pertenece_a_una_consulta():
    """Una serie fuera de las unidades solo se actualizaría en la revisión semanal sin que nadie lo note."""
    en_unidades = {i for u in unidades().values() for i in u["ids"]}
    semanales = {i for i in reglas() if i not in en_unidades}
    from descarga.catalogo import CARTERA, SEMANAL
    assert semanales == {x for v in SEMANAL.values() for x in v[:2] if x} | {v[0] for v in CARTERA.values()}
    assert len(plan(DOM)) >= len(unidades())  # el domingo se revisa todo


def test_los_flujos_de_github_son_validos():
    yaml = pytest.importorskip("yaml")
    from pathlib import Path
    for f in (Path(__file__).parent.parent / ".github" / "workflows").glob("*.yml"):
        d = yaml.safe_load(f.read_text(encoding="utf-8"))
        assert d["jobs"] and "workflow_dispatch" in d[True], f.name  # YAML lee la clave "on" como True
