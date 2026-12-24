"""Indicador Mensual de Actividad Económica del Ecuador (IMAEc), Excel oficial del Banco Central del Ecuador (BCE)."""
from __future__ import annotations

import io
import re

from openpyxl import load_workbook

from .bcedata import MESES, normalizar
from .red import ErrorDeFuente, pedir

SITIO = "https://contenido.bce.fin.ec"
INDICE = f"{SITIO}/imaec-cuadros-de-resultados/"
# hoja: (sufijo, {inicio del encabezado: clave})
ACTIVIDADES = {"agricultura": "agricultura", "petroleo y minas": "petroleo-minas", "manufactura": "manufactura", "construccion": "construccion",
               "comercio": "comercio", "servicios": "servicios", "imaec": "total"}
HOJAS = {"Of_Ivol_brut_clas": ("", ACTIVIDADES), "Of_Ivol_ajus_clas": ("-ajustado", {"imaec": "total"}),
         "Of_Ivol_ajus_clas_vY": ("-variacion", ACTIVIDADES), "Of_Ivol_brut_clas_pet": ("", {"imaec no petrolero": "no-petrolero"}),
         "Of_Ivol_ajus_clas_vY_pet": ("-variacion", {"imaec no petrolero": "no-petrolero"})}


def interpretar(contenido: bytes) -> dict[str, list]:
    libro, salida = load_workbook(io.BytesIO(contenido), data_only=True, read_only=True), {}
    for hoja, (sufijo, columnas) in HOJAS.items():
        if hoja not in libro.sheetnames:
            raise ErrorDeFuente(f"IMAEc: falta la hoja {hoja}")
        filas = list(libro[hoja].iter_rows(values_only=True))
        i0 = next((i for i, f in enumerate(filas[:15]) if f and normalizar(str(f[0] or "")) == "fecha"), None)
        if i0 is None:
            raise ErrorDeFuente(f"IMAEc: falta el encabezado de {hoja}")
        encabezado = [normalizar(str(x or "")) for x in filas[i0]]
        for texto, clave in columnas.items():
            j = next((i for i, c in enumerate(encabezado) if c == texto or (texto != "imaec" and c.startswith(texto))), None)
            if j is None:
                raise ErrorDeFuente(f"IMAEc: falta la columna {texto!r} en {hoja}")
            datos = []
            for f in filas[i0 + 1:]:
                m = re.fullmatch(r"(\d{4})\.([a-z]{3})", normalizar(str(f[0] or "")))
                if m and m[2] in MESES and isinstance(f[j], (int, float)):
                    datos.append([f"{m[1]}-{MESES[m[2]]:02d}", float(f[j])])
            salida[clave + sufijo] = datos
    return salida


def descargar() -> dict[str, list]:
    enlaces = re.findall(r'href="([^"]*/IMAEc_(\d{6})\.xlsx)"', pedir(INDICE).text)
    if not enlaces:
        raise ErrorDeFuente("IMAEc: la página no enlaza el Excel")
    url = max(enlaces, key=lambda x: x[1])[0]
    return interpretar(pedir(url if url.startswith("http") else SITIO + url, limite=120).content)
