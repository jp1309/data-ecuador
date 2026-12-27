"""Avisa en GitHub cuando una fuente deja de actualizarse.

    python -m descarga.aviso <resultado del proceso>

Se ejecuta al final de la actualización diaria. Mantiene un solo aviso (issue) abierto: lo crea cuando una fuente
lleva dos días o más con problemas, cuando el
BCE debió publicar un periodo y el portal no lo encuentra, o cuando el proceso se interrumpe; comenta si cambian las fuentes afectadas,
y lo cierra cuando todo vuelve a funcionar. Un fallo de un solo día no avisa: casi siempre se arregla solo.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from datetime import date, datetime, timedelta, timezone

from . import almacen, periodos

TITULO = "Aviso: hay fuentes que no se están actualizando"
METODOLOGIA = "https://jp1309.github.io/data-ecuador/metodologia.html#estado"
AUTOR = "github-actions[bot]"
MINIMO = 1  # días desde el primer fallo: 1 significa que falló hoy y también ayer
MARCA = "<!-- fuentes: {} -->"


def afectadas(estado: dict, hoy: date) -> list[dict]:
    return [f for f in estado.get("fuentes", []) if f["estado"] not in ("ok", None) and f.get("desde") and (hoy - date.fromisoformat(f["desde"])).days >= MINIMO]


def ausentes(series: list[dict]) -> list[dict]:
    """Cuadros sin el periodo que el calendario oficial daba por publicado: puede estar ya en otro archivo del BCE.
    Solo cuenta un periodo de retraso. Las series detenidas hace meses ya se muestran como atrasadas en el sitio."""
    grupos: dict[tuple, dict] = {}
    for s in series:
        a = s.get("atraso")
        ultimo = next((p for p, v in reversed(s["ultimos"]) if v is not None), None)
        if a and a["criterio"] == "calendario" and ultimo and s["frecuencia"] in "MTA" and periodos.desplazar(ultimo, 1, s["frecuencia"]) == a["periodo"]:
            g = grupos.setdefault((s["cuadro"], a["periodo"]), {"id": f"{s['origen']}:{s['cuadro']}:{a['periodo']}", "cuadro": s["cuadro"], "url": s["fuente_url"], **a, "n": 0})
            g["n"] += 1
    return list(grupos.values())


def texto(fuentes: list[dict], interrumpida: bool, dueno: str, ejecucion: str, faltan: list[dict] = ()) -> str:
    lineas = [f"@{dueno}, el portal necesita una revisión.", ""]
    if interrumpida:
        lineas += ["**La actualización de hoy no terminó.** El sitio conserva los últimos datos válidos.", ""]
    if fuentes:
        lineas += ["Estas fuentes llevan al menos dos días con problemas. El sitio sigue mostrando su último dato válido:", ""]
        for f in fuentes:
            alcance = "no responde" if f["estado"] == "fallo" else "algunas de sus series no se pudieron leer"
            lineas.append(f"- **[{f['nombre']}]({f['url']})**: {alcance}. Con problemas desde el {f['desde']}; última lectura válida: {f.get('ultima_valida') or 'ninguna'}.")
            lineas += [f"  - `{d.replace('`', '')[:220]}`" for d in (f.get("detalle") or [])[:4]]
        lineas.append("")
    if faltan:
        lineas += ["El calendario del BCE daba por publicados estos periodos, pero el portal no los encuentra. Pueden estar en otro archivo del BCE:", ""]
        lineas += [f"- **[{x['cuadro']}]({x['url']})**: falta {x['periodo']}, previsto para el {x['fecha']} ({x['n']} {'serie' if x['n'] == 1 else 'series'})." for x in faltan]
        lineas.append("")
    lineas += [f"[Detalle de la ejecución]({ejecucion}) · [Estado de las fuentes]({METODOLOGIA})", "", "Este aviso se cierra solo cuando todo vuelve a funcionar.",
               MARCA.format(",".join(sorted(f["id"] for f in [*fuentes, *faltan]) + ["proceso"] * interrumpida))]
    return "\n".join(lineas)


def marca(cuerpo: str) -> str:
    m = re.search(r"<!-- fuentes: (.*?) -->", cuerpo or "")
    return m[1] if m else ""


def gh(metodo: str, ruta: str, **campos):
    """Llama a la API de GitHub con el programa `gh`, que ya está en los servidores de Actions."""
    r = subprocess.run(["gh", "api", "-X", metodo, ruta, *(["--input", "-"] if campos else [])], input=json.dumps(campos) if campos else None, capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(f"GitHub no aceptó {metodo} {ruta}: {r.stderr.strip()[:300]}")
    return json.loads(r.stdout) if r.stdout.strip() else None


def avisar(fuentes: list[dict], interrumpida: bool, repo: str, ejecucion: str, api=gh, faltan: list[dict] = ()) -> str:
    abiertos = [i for i in api("GET", f"repos/{repo}/issues?state=open&per_page=100") if i["title"] == TITULO and i["user"]["login"] == AUTOR]
    actual = abiertos[0] if abiertos else None
    if not fuentes and not interrumpida and not faltan:
        if not actual:
            return "Todo en orden: no hay nada que avisar."
        api("POST", f"repos/{repo}/issues/{actual['number']}/comments", body="Todas las fuentes volvieron a responder. Se cierra el aviso.")
        api("PATCH", f"repos/{repo}/issues/{actual['number']}", state="closed")
        return "Todo en orden: se cerró el aviso anterior."
    cuerpo = texto(fuentes, interrumpida, repo.split("/")[0], ejecucion, faltan)
    if not actual:
        api("POST", f"repos/{repo}/issues", title=TITULO, body=cuerpo)
        return "Se abrió un aviso."
    if marca(actual["body"]) == marca(cuerpo):
        return "El aviso ya estaba abierto y no cambió."
    api("PATCH", f"repos/{repo}/issues/{actual['number']}", body=cuerpo)
    api("POST", f"repos/{repo}/issues/{actual['number']}/comments", body=cuerpo)
    return "Se actualizó el aviso abierto."


def main(resultado: str) -> None:
    repo, hoy = os.environ["GITHUB_REPOSITORY"], datetime.now(timezone(timedelta(hours=-5))).date()
    ejecucion = f"{os.environ.get('GITHUB_SERVER_URL', 'https://github.com')}/{repo}/actions/runs/{os.environ.get('GITHUB_RUN_ID', '')}"
    print(avisar(afectadas(almacen.leer("estado.json") or {}, hoy), resultado in ("failure", "cancelled"), repo, ejecucion,
                 faltan=ausentes((almacen.leer("catalogo.json") or {}).get("series", []))))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "success")
