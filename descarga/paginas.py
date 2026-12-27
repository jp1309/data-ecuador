"""Páginas con dirección propia para cada serie y sector, y el mapa del sitio.

    python -m descarga.paginas [carpeta del sitio]

Los buscadores y las redes sociales leen el HTML sin esperar a los datos. Por eso, al publicar, se crea
`serie-<id>.html` y `sector-<id>.html` a partir de serie.html y sector.html, con su título y su último dato.
No se guardan en el repositorio: se rehacen en cada publicación. Solo usa la biblioteca estándar.
"""
from __future__ import annotations

import html
import json
import re
import sys
from pathlib import Path

PUBLICO = "https://jp1309.github.io/data-ecuador/"
FIJAS = ["", "mapa.html", "explorador.html", "calendario.html", "metodologia.html"]
MESES = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split()
TRIMESTRES = ["primer", "segundo", "tercer", "cuarto"]


def periodo(p: str) -> str:
    if len(p) == 4:
        return p
    if "T" in p:
        return f"{TRIMESTRES[int(p[-1]) - 1]} trimestre de {p[:4]}"
    mes = f"{MESES[int(p[5:7]) - 1]} de {p[:4]}"
    return mes if len(p) == 7 else f"{int(p[8:])} de {mes}"


def numero(v: float, decimales: int) -> str:
    """Formato del portal: 1.234,5."""
    t = f"{abs(v):,.{decimales}f}".translate(str.maketrans(",.", ".,"))
    return ("−" if v < 0 and re.search("[1-9]", t) else "") + t


def descripcion_serie(s: dict) -> str:
    p, v = next((p, v) for p, v in reversed(s["ultimos"]) if v is not None)
    unidad = "" if s["unidad"] == "%" else s["unidad"][1:].strip() if s["unidad"].startswith("%") else s["unidad"]
    valor = numero(v, s.get("dec", 1)) + (" %" if s["unidad"].startswith("%") else "")
    return f"{s['nombre']} en Ecuador: {valor} {unidad}".rstrip() + f", {periodo(p)}. Gráfico e historia desde {s['desde'][:4]}, con descarga en Excel. Fuente: {s['fuente']}."


def rellenar(plantilla: str, *, id_: str, direccion: str, titulo: str, encabezado: str, descripcion: str) -> str:
    """Copia de la plantilla con su identificador, sus textos y su dirección canónica."""
    t, d, e = html.escape(titulo), html.escape(descripcion), html.escape(encabezado)
    cambios = [
        (r'<html lang="es-EC"', f'<html lang="es-EC" data-id="{html.escape(id_)}"'),
        (r"<title>.*?</title>", f"<title>{t}</title>"),
        (r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{d}">\n  <link rel="canonical" href="{PUBLICO}{direccion}">'),
        (r'<meta property="og:title" content="[^"]*">', f'<meta property="og:title" content="{t}">\n  <meta property="og:url" content="{PUBLICO}{direccion}">'),
        (r'<meta property="og:description" content="[^"]*">', f'<meta property="og:description" content="{d}">'),
        (r"<h1>.*?</h1>", f"<h1>{e}</h1>"),
        (r'<noscript><p class="ancho mensaje">', f'<noscript><p class="ancho mensaje">{d} '),
    ]
    for patron, nuevo in cambios:
        plantilla, n = re.subn(patron, lambda _: nuevo, plantilla, count=1)
        if n != 1:
            raise ValueError(f"La plantilla ya no tiene {patron!r}")
    return plantilla


def generar(sitio: Path) -> int:
    leer = lambda n: json.loads((sitio / "datos" / n).read_text("utf-8"))
    series, sectores = leer("catalogo.json")["series"], leer("sectores.json")["sectores"]
    plantillas = {n: (sitio / f"{n}.html").read_text("utf-8") for n in ("serie", "sector")}
    paginas = [(f, max(s["actualizado"] for s in series)) for f in FIJAS]
    for x in sectores:
        propias = [s for s in series if s["sector"] == x["id"]]
        archivo = f"sector-{x['id']}.html"
        (sitio / archivo).write_text(rellenar(plantillas["sector"], id_=x["id"], direccion=archivo, titulo=f"{x['nombre']} de Ecuador | Data Ecuador", encabezado=x["nombre"],
                                              descripcion=f"{x['descripcion']} {len(propias)} series oficiales de Ecuador, con gráficos y descarga en Excel."), "utf-8")
        paginas.append((archivo, max(s["actualizado"] for s in propias)))
    for s in series:
        archivo = f"serie-{s['id']}.html"
        (sitio / archivo).write_text(rellenar(plantillas["serie"], id_=s["id"], direccion=archivo, titulo=f"{s['nombre']}, Ecuador | Data Ecuador", encabezado=s["nombre"], descripcion=descripcion_serie(s)), "utf-8")
        paginas.append((archivo, s["actualizado"]))
    urls = "\n".join(f"  <url><loc>{PUBLICO}{html.escape(a)}</loc><lastmod>{f}</lastmod></url>" for a, f in paginas)
    (sitio / "sitemap.xml").write_text(f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{urls}\n</urlset>\n', "utf-8")
    return len(paginas)


if __name__ == "__main__":
    destino = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / "sitio"
    print(f"{generar(destino)} direcciones en el mapa del sitio")
