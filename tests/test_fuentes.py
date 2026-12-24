"""Pruebas de lectura de cada fuente con muestras mínimas y ficticias, sin conexión."""
import base64
from datetime import date, datetime

import pytest
from openpyxl import Workbook

from descarga import bcedata, calendario, semanal, sri
from descarga.actualizar import atraso
from descarga.red import ErrorDeFuente


def fila(numero, etiqueta, valores):
    return {"tipo": "Series", "token": base64.b64encode(f"{numero}:firma".encode()).decode(), "label": etiqueta, "ruta": "", "values": valores}


# BCEData
@pytest.mark.parametrize("columna,frecuencia,esperado", [
    ("Nov 2026", "M", "2026-11"), ("Sep 2026", "M", "2026-09"), ("2026-II", "T", "2026-T2"), ("2026-IV", "T", "2026-T4"), (2025, "A", "2025")])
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


# Aviso de atraso
EVENTOS = [{"nombre": "Reporte", "fecha": "2026-12-10", "periodo": "2026-11"}, {"nombre": "Reporte", "fecha": "2026-12-23", "periodo": "2026-12"}]


@pytest.mark.parametrize("ultimo,publicacion,esperado", [
    ("2026-11", "Reporte", None),  # al día: lo de diciembre sigue dentro de los 4 días de gracia
    ("2026-10", "Reporte", {"periodo": "2026-11", "fecha": "2026-12-10", "criterio": "calendario"}),
    ("2026-10", None, None),
    ("2026-09", None, {"periodo": "2026-10", "fecha": "2026-12-15", "criterio": "rezago"})])
def test_atraso(ultimo, publicacion, esperado):
    assert atraso(ultimo, "M", date(2026, 12, 24), EVENTOS, publicacion, 45) == esperado
