"""El Excel del explorador debe abrirse y sus fórmulas deben dar lo mismo que muestra el sitio."""
import shutil
import subprocess
from pathlib import Path

import pytest
from openpyxl import load_workbook

AQUI = Path(__file__).parent


@pytest.mark.skipif(not shutil.which("node"), reason="requiere Node")
def test_formulas(tmp_path):
    libro = tmp_path / "prueba.xlsx"
    subprocess.run(["node", str(AQUI / "excel_ejemplo.mjs"), str(libro)], check=True)
    f, v = load_workbook(libro), load_workbook(libro, data_only=True)
    assert f.sheetnames[0] == "Resumen" and len(f.sheetnames) == 7 and f.sheetnames[-1] == "IPC"
    hoja = f.worksheets[1]
    assert str(hoja["C9"].value).startswith("=IF(") and hoja["B9"].value == 103
    if not shutil.which("soffice"):
        pytest.skip("sin LibreOffice no se recalcula")
    subprocess.run(["soffice", "--headless", "--convert-to", "ods", "--outdir", str(tmp_path), str(libro)], check=True, capture_output=True)
    subprocess.run(["soffice", "--headless", "--convert-to", "xlsx:Calc MS Excel 2007 XML", "--outdir", str(tmp_path / "r"), str(tmp_path / "prueba.ods")], check=True, capture_output=True)
    r = load_workbook(tmp_path / "r" / "prueba.xlsx", data_only=True)
    for a, b in zip(v.worksheets, r.worksheets):
        for fila in a.iter_rows():
            for c in fila:
                x, y = c.value, b[c.coordinate].value
                if isinstance(x, (int, float)):
                    assert y == pytest.approx(x), (a.title, c.coordinate)
                else:
                    assert (x or None) == (y or None), (a.title, c.coordinate)
