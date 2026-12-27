"""Pruebas de lectura de cada fuente con muestras mínimas y ficticias, sin conexión."""
import base64
import io
from datetime import date, datetime

import pytest
from openpyxl import Workbook

from descarga import bcedata, boletin, calendario, cnt, imaec, indicadores, inec, semanal, sri
from descarga.actualizar import atraso, decimales, es_flujo
from descarga.red import ErrorDeFuente


def fila(numero, etiqueta, valores):
    return {"tipo": "Series", "token": base64.b64encode(f"{numero}:firma".encode()).decode(), "label": etiqueta, "ruta": "", "values": valores}


# BCEData
@pytest.mark.parametrize("columna,frecuencia,esperado", [
    ("Nov 2026", "M", "2026-11"), ("Sep 2026", "M", "2026-09"), ("2026-II", "T", "2026-T2"), ("2026-IV", "T", "2026-T4"), (2025, "A", "2025"),
    ("Nov 2026 (19 al 25)", "S", "2026-11-25"), ("Mar 2022 (31 mar al 06 abr)", "S", "2022-04-06"), ("Dic 2022 (29 dic al 04 ene 2023)", "S", "2023-01-04")])
def test_bcedata_periodo(columna, frecuencia, esperado):
    assert bcedata.periodo(columna, frecuencia) == esperado


def test_bcedata_periodo_desconocido():
    with pytest.raises(ErrorDeFuente):
        bcedata.periodo("11/2026", "M")


def test_bcedata_ordena_y_no_rellena():
    grid = {"columns": ["Mar 2026", "Ene 2026", "Feb 2026", "Abr 2026"],
            "rows": [{"tipo": "Titulo", "label": "x"}, fila(805, " Reservas  totales ", {"Mar 2026": "3.5", "Ene 2026": 1, "Feb 2026": None})]}
    s = bcedata.interpretar(grid, "M")[805]
    assert s["etiqueta"] == "Reservas totales"
    assert s["datos"] == [["2026-01", 1], ["2026-02", None], ["2026-03", 3.5]]


def test_bcedata_columnas_anuales_numericas():
    assert bcedata.interpretar({"columns": [2024, 2025], "rows": [fila(1, "a", {"2024": 1.0, "2025": 2.0})]}, "A")[1]["datos"][-1] == ["2025", 2.0]


@pytest.mark.parametrize("grid", [{}, {"columns": ["Ene 2026"], "rows": [fila(1, "a", {})]}, {"columns": ["Ene 2026"], "rows": [fila(1, "a", {"Ene 2026": "n/d"})]}])
def test_bcedata_rechaza_formato_nuevo(grid):
    with pytest.raises(ErrorDeFuente):
        bcedata.interpretar(grid, "M")


# Calendario
ENCABEZADO = [*calendario.PERMITIDAS, "RESPONSABLE", "CORREO"]


def csv_calendario(**cambios):
    base = {"NOMBRE DE LA PUBLICACIÓN": "Reporte", "PERIODICIDAD": "Mensual", "PERÍODO DE REFERENCIA": "octubre de 2026", "FECHA": "5/12/2026",
            "Enlace": "https://ejemplo.ec", "RESPONSABLE": "Persona Ficticia", "CORREO": "persona@ejemplo.ec", **cambios}
    linea = ";".join(base.get(c, "") for c in ENCABEZADO)
    return "\ufeff" + ";".join(ENCABEZADO) + "\n" + "\n".join([linea] * 60)


def test_calendario_no_expone_personas():
    e = calendario.interpretar(csv_calendario())
    assert e[0] == {"nombre": "Reporte", "tipo": "", "periodicidad": "Mensual", "referencia": "octubre de 2026", "categoria": "",
                    "enlace": "https://ejemplo.ec", "fecha": "2026-12-05", "periodo": "2026-10"}
    assert "Ficticia" not in str(e) and "@" not in str(e)
    with pytest.raises(ErrorDeFuente):
        calendario.interpretar(csv_calendario(**{"PERIODICIDAD": "persona@ejemplo.ec"}))


@pytest.mark.parametrize("texto,esperado", [("III Trimestre 2026", "2026-T3"), ("2026.III Trimestre", "2026-T3"), ("noviembre de 2026", "2026-11"),
                                            ("última información disponible", None), ("semana anterior", "2026-12-18")])
def test_calendario_referencia(texto, esperado):
    assert calendario.periodo_referencia(texto, "18/12/2026") == esperado


# INEC trimestral
def test_inec_trimestral():
    import io
    libro = Workbook()
    h = libro.active
    h.title = "2. Tasas"
    h.append(["Trimestre", "Indicadores", "Nacional", "Área"]), h.append([None, None, *[d.capitalize() for d in inec.DOMINIOS]])
    for t in (" IV - 2025", " I - 2026"):
        for k in ("Empleo Adecuado/Pleno (%)", "Desempleo (%)", "Subempleo (%)", "Empleo Bruto (%)"):
            h.append([t, k, *range(1, 9)])
    b = io.BytesIO()
    libro.save(b)
    r = inec.interpretar_trimestral(b.getvalue())
    assert r["adecuado-quito"] == [["2025-T4", 4.0], ["2026-T1", 4.0]] and len(r) == 24
    h["A3"] = "2025 IV"
    b = io.BytesIO()
    libro.save(b)
    with pytest.raises(ErrorDeFuente):
        inec.interpretar_trimestral(b.getvalue())


# SRI
def test_sri_vehiculos_cuenta_codigos_distintos():
    lineas = ["CODIGO DE VEHICULO;CLASE;TIPO COMBUSTIBLE;FECHA PROCESO (DD/MM/AA)", "1;AUTOMOVIL;GASOLINA;5/2/2026", "1;AUTOMOVIL;GASOLINA;28/01/2026",
              "2;JEEP;ELECTRICO;01/02/2026", "3;MOTOCICLETA;GASOLINA;01/02/2026"]
    c = sri.agregar_vehiculos(lineas)
    assert c["autos"] == {"2026-01": 1, "2026-02": 1} and c["electricos"] == {"2026-02": 1} and c["motos"] == {"2026-02": 1}


def test_sri_recaudacion():
    lineas = ["ANIO|MES|GRUPO_IMPUESTO|VALOR_RECAUDADO"] + [f"2026|01 ENERO|{g}|10,5" for g in sri.GRUPOS] + ["2026|01 ENERO|OTRO|1"]
    r = sri.agregar_recaudacion(lineas)
    assert r["total"] == {"2026-01": 43.0} and r["iva"] == {"2026-01": 10.5}
    with pytest.raises(ErrorDeFuente):
        sri.agregar_recaudacion(["ANIO|MES|GRUPO_IMPUESTO|VALOR_RECAUDADO", "2026|01|OTRO|1.000,5"])


# Reporte Monetario Semanal
def test_semanal_corrige_anio_mal_escrito():
    libro = Workbook()
    h = libro.active
    h.title = "IMS5"
    fechas = [datetime(2026, 1, 2 + i) for i in range(25)] + [datetime(2025, 2, 6), datetime(2026, 2, 13)]
    h.append([None, 2026]), h.append([None, *fechas]), h.append(["TOTAL RESERVAS INTERNACIONALES", *range(1, 28)])
    r = semanal.reservas(libro)
    assert r[-2:] == [["2026-02-06", 26.0], ["2026-02-13", 27.0]]


def test_semanal_matriz_separa_meses_y_semanas():
    libro = Workbook()
    h = libro.active
    h.title = "IMS2"
    meses = "Ene Feb Mar Abr May Jun Jul Ago Sep Oct Nov Dic".split()
    h.append([None, "2025", *[None] * 11, 2026]), h.append([None, *meses, "Ene", datetime(2026, 2, 6)])
    h.append(["1. Posición neta en divisas (1.1+1.2)", *range(1, 15)]), h.append(["2. Oro ", *range(11, 24), "n.d."])
    h.append(["RI (1+2+3)", *range(20, 34)])
    m = semanal.matriz(libro, "IMS2")
    assert m["divisas"]["2025-12"] == 12 and m["divisas"]["2026-01"] == 13 and m["divisas"]["2026-02-06"] == 14
    assert "2026-02-06" not in m["oro"]  # "n.d." no es un dato
    h["A4"] = "Otra cosa"
    with pytest.raises(ErrorDeFuente):
        semanal.matriz(libro, "IMS2")


# Boletín semanal en PDF
BOLETIN = """Tabla 1. Reservas internacionales
   31-dic.-2025   15-may.-2026   22-may.-2026   29-may.-2026   Millones de USD
 Posición neta en divisas   6.057,3   9.409,4   9.203,6   8.602,7   -600,9
 Oro   3.690,6   3.826,0   3.807,5   3.841,2   33,6
Tabla 2. Otra
Tabla 3. Panorama de las OSD
   8-may.-2026   15-may.-2026   22-may.-2026   Millones de USD
 Depósitos a la vista   12.902,8   12.257,0   12.582,4   325,4
 Cuasidinero   68.248,8   68.175,0   68.547,0   372,0
 Depósitos de ahorro   24.104,6   23.922,7   24.149,4   226,6
 Depósitos a plazo fijo   41.071,2   41.249,6   41.425,2   175,6
"""


def test_boletin_pdf_solo_completa_si_coincide():
    n = boletin.interpretar(BOLETIN)
    assert n["divisas"] == {"2025-12-31": 6057.3, "2026-05-15": 9409.4, "2026-05-22": 9203.6, "2026-05-29": 8602.7}
    conocido = {k: {"2026-05-08": n[k].get("2026-05-08", 0), "2026-05-15": n[k]["2026-05-15"] + 0.04} for k in n}
    f = boletin.comprobar(n, conocido)
    assert f["ahorro"] == {"2026-05-22": 24149.4} and f["oro"] == {"2025-12-31": 3690.6, "2026-05-22": 3807.5, "2026-05-29": 3841.2}
    with pytest.raises(ErrorDeFuente):
        boletin.comprobar(n, {**conocido, "plazo": {"2026-05-15": 41000.0}})  # una cifra distinta invalida el boletín
    with pytest.raises(ErrorDeFuente):
        boletin.comprobar(n, {**conocido, "plazo": {}})  # sin semana en común no hay cómo verificarlo
    with pytest.raises(ErrorDeFuente):
        boletin.interpretar(BOLETIN.replace("24.149,4   226,6", ""))


# Indicadores diarios
def test_indicadores_diarios():
    f = lambda fecha, v, m="Puntos Básicos": {"Indicador": "Riesgo País", "Fecha": fecha, "Valor": v, "Medida": m}
    s = [dict(id="rp", indicador="Riesgo País", medida="Puntos Básicos", habiles=True)]
    datos = {"vista": [f("2026-12-21", 540.8), f("2026-12-18", 549.2), f("2026-12-19", 549.2), f("2026-12-20", 549.2), {"Indicador": "Oro", "Fecha": "2026-12-18", "Valor": 1, "Medida": "USD"}]}
    assert indicadores.interpretar(datos, s, "D")["rp"] == [["2026-12-18", 549.2], ["2026-12-21", 540.8]]
    for malo in ({"vista": [f("2026-12-21", 5.4, "Porcentaje")]}, {"vista": [f("2026-12-21", 1), f("2026-12-21", 2)]}, {"vista": []}, {}):
        with pytest.raises(ErrorDeFuente):
            indicadores.interpretar(malo, s, "D")
    t = [dict(id="q", indicador="PIB", medida="Porcentaje")]
    assert indicadores.interpretar({"v": [{"Indicador": "PIB", "Fecha": "2026-04-01", "Valor": "  2.1", "Medida": "Porcentaje"}]}, t, "T")["q"] == [["2026-T2", 2.1]]


def test_imaec():
    import io
    libro = Workbook()
    for hoja, (_, columnas) in imaec.HOJAS.items():
        h = libro.create_sheet(hoja)
        h.append(["Banco Central del Ecuador"]), h.append(["Fecha", *columnas]), h.append(["2026.ene", *range(1, len(columnas) + 1)]), h.append(["Nota: texto"])
    b = io.BytesIO()
    libro.save(b)
    r = imaec.interpretar(b.getvalue())
    assert r["total"] == [["2026-01", 7.0]] and r["agricultura-variacion"] == [["2026-01", 1.0]]


@pytest.mark.parametrize("fecha,mes", [("5/2/2026", "2026-02"), ("28/12/2018 21:50", "2018-12"), ("27-Nov-20", "2020-11"), ("2-dic-21", "2021-12")])
def test_sri_fechas(fecha, mes):
    assert sri._mes(fecha) == mes


def test_sri_fecha_invalida():
    with pytest.raises(ErrorDeFuente):
        sri._mes("12/28/2018")


def test_decimales_y_flujos():
    s = lambda id_, v, u="millones de USD", **k: {"id": id_, "unidad": u, "frecuencia": "M", "tipo": "nivel", "datos": [["2026-10", v], ["2026-11", None]], **k}
    assert decimales(s("reservas", 10565.87)) == 0 and decimales(s("exp-cacao", 378.3)) == 1 and decimales(s("crudo-oriente", 90.84, "USD por barril")) == 2
    assert decimales(s("riesgo-pais-diario", 545.75, "puntos básicos")) == 0
    assert not es_flujo(s("dep-desembolsos", 1, "millones de USD, acumulado desde enero"))  # sumar acumulados contaría dos veces
    assert es_flujo(s("exp-cacao", 1)) and not es_flujo(s("reservas-oro", 1)) and not es_flujo(s("credito-bancos", 1))


# Aviso de atraso
EVENTOS = [{"nombre": "Reporte", "fecha": "2026-12-10", "periodo": "2026-11"}, {"nombre": "Reporte", "fecha": "2026-12-23", "periodo": "2026-12"}]


@pytest.mark.parametrize("ultimo,publicacion,esperado", [
    ("2026-11", "Reporte", None),  # al día: lo de diciembre sigue dentro de los 4 días de gracia
    ("2026-10", "Reporte", {"periodo": "2026-11", "fecha": "2026-12-10", "criterio": "calendario"}),
    ("2026-10", None, None),
    ("2026-09", None, {"periodo": "2026-10", "fecha": "2026-12-15", "criterio": "rezago"})])
def test_atraso(ultimo, publicacion, esperado):
    assert atraso(ultimo, "M", date(2026, 12, 24), EVENTOS, publicacion, 45) == esperado


# INEC: canasta y pobreza (números ficticios)
def _bytes(libro):
    b = io.BytesIO()
    libro.save(b)
    return b.getvalue()


def test_canasta_por_anio_y_mes():
    libro = Workbook()
    h = libro.active
    h.title = "1.Costo_serie"
    h.append(["Periodo", *[m.capitalize() for m in inec.NOMBRES]])
    h.append(["2025", *range(100, 112)]), h.append(["2026", 200, 201, "-"]), h.append(["Notas: algo 2026"])
    d = inec.interpretar_canasta(_bytes(libro))
    assert d[0] == ["2025-01", 100.0] and d[-1] == ["2026-02", 201.0] and len(d) == 14
    h["B1"] = "Otro"
    with pytest.raises(ErrorDeFuente):
        inec.interpretar_canasta(_bytes(libro))


def test_pobreza_junios_y_diciembres():
    libro = Workbook()
    libro.remove(libro.active)
    for k, id_ in inec.HOJAS_POBREZA.items():
        h = libro.create_sheet(k + id_[:12])
        h.append([None, "Período", None, "Índice de Gini" if id_.startswith("gini") else "Incidencia (1)"])
        for f in (["Junio", "  2007 (2)", "-"], [None, 2008, 0.35], [None, 2026, 0.22], ["Diciembre", 2007, 0.36], [None, 2025, 0.21], ["Fuente: X", None, None]):
            h.append([None, *f])
    d = inec.interpretar_pobreza(_bytes(libro))
    assert d["pobreza-nacional"] == [["2007-12", 0.36], ["2008-06", 0.35], ["2025-12", 0.21], ["2026-06", 0.22]]
    libro.remove(libro.worksheets[0])
    with pytest.raises(ErrorDeFuente):
        inec.interpretar_pobreza(_bytes(libro))


def test_cartera_vencida_en_porcentaje():
    libro = Workbook()
    h = libro.active
    h.title = "IMS14"
    h.append([None, "2025", *[None] * 11, 2026]), h.append([None, *"Ene Feb Mar Abr May Jun Jul Ago Sep Oct Nov Dic Ene".split(), datetime(2026, 2, 6)])
    for bloque in ("Crédito Panorama Financiero (9)", "Crédito Bancos Privados (4)(5)", "Crédito Cooperativas"):
        h.append([bloque, *[1] * 14]), h.append(["   Cartera", *[200] * 14]), h.append(["      Por vencer", *[190] * 14]), h.append(["      Vencida (2)", *range(1, 15)])
    d = semanal.cartera_vencida(libro)
    assert d["pct-bancos"][0] == ["2025-01", 0.5] and d["pct"][-1] == ["2026-01", 6.5]  # las semanas no entran


# Cuentas nacionales trimestrales (números ficticios)
def _cnt(pib_industrias=(1.0, 2.0), fin="2026.II"):
    from descarga.catalogo import CNT_INDUSTRIAS
    gasto, industrias = Workbook(), Workbook()
    for libro, hojas, nombres in ((gasto, ("Dem_Ivol_ajus_vQ", "Dem_Ivol_ajus_vY"), ["PIB", "Gasto de Consumo final  Hogares (*)", "Gasto de Consumo final Gobierno General", "FBKF", "Exportaciones de bienes", "Importaciones de bienes"]),
                                  (industrias, ("Of_Ivol_ajus_agr_vQ",), [*CNT_INDUSTRIAS, "VAB TOTAL", "Otros Elementos del PIB", "PIB"])):
        for hoja in hojas:
            h = libro.create_sheet(hoja)
            h.append(["Título"]), h.append(["   Industrias" if libro is industrias else "Variables", *nombres]), h.append(["Trimestres"]), h.append(["2000.I"])
            for k, p in enumerate(("2026.I", fin)):
                h.append([p, *[pib_industrias[k] if libro is industrias and n == "PIB" else float(k + 1) for n in nombres]])
            h.append(["Nota: 2026.IV no es un dato"])
    return _bytes(gasto), _bytes(industrias), CNT_INDUSTRIAS


def test_cnt_lee_gasto_e_industrias():
    d = cnt.interpretar(*_cnt(), "2026-T2")
    assert len(d) == 27 and d["industria-minas"] == [["2026-T1", 1.0], ["2026-T2", 2.0]] and d["pib-interanual"][-1] == ["2026-T2", 2.0]
    with pytest.raises(ErrorDeFuente):
        cnt.interpretar(*_cnt(pib_industrias=(1.0, 2.5)), "2026-T2")  # el PIB debe ser el mismo en los dos archivos
    with pytest.raises(ErrorDeFuente):
        cnt.interpretar(*_cnt(), "2026-T3")  # el nombre del archivo promete un trimestre que no trae


def test_cnt_elige_la_ultima_edicion_completa():
    a = lambda n: f'<a href="/d/{n}.xlsx">'
    pagina = "".join(map(a, ["tou_136_202602", "vab_136_202602", "vab_4g_137_202603", "vab_p_np_137_202603", "vab_137_202603"]))
    assert cnt.ultima_edicion(pagina)[2] == "2026-T2"  # la 137 todavía no trae los dos archivos
    assert cnt.ultima_edicion(pagina + a("tou_137_202603")) == (f"{cnt.SITIO}/d/tou_137_202603.xlsx", f"{cnt.SITIO}/d/vab_137_202603.xlsx", "2026-T3")


def test_semanal_suma_depositos_solo_donde_estan_las_dos_partes():
    assert semanal.sumar([["2026-01", 1.0], ["2026-02", 2.0]], [["2026-02", 10.0], ["2026-03", 5.0]]) == [["2026-02", 12.0]]
