"""Acceso HTTP respetuoso: una consulta a la vez, con pausa por servidor y reintentos."""
from __future__ import annotations

import time
from urllib.parse import urlparse

import requests

AGENTE = "Mozilla/5.0 (compatible; DataEcuador/1.0; portal estadistico sin fines de lucro)"
PAUSA = 1.2
ESPERAS = (3, 10, 25)
_ultima: dict[str, float] = {}
_sesion = requests.Session()
_sesion.headers.update({"User-Agent": AGENTE, "Accept-Language": "es-EC,es;q=0.9"})


class ErrorDeFuente(Exception):
    """La fuente no respondió, o respondió algo distinto de lo esperado."""


def _pausar(url: str) -> None:
    servidor = urlparse(url).netloc
    falta = PAUSA - (time.monotonic() - _ultima.get(servidor, -1e9))
    if falta > 0:
        time.sleep(falta)
    _ultima[servidor] = time.monotonic()


def pedir(url: str, *, params: dict | None = None, stream: bool = False, limite: int = 60) -> requests.Response:
    error: Exception | None = None
    for espera in (0, *ESPERAS):
        time.sleep(espera)
        _pausar(url)
        try:
            r = _sesion.get(url, params=params, timeout=(15, limite), stream=stream)
        except requests.RequestException as e:
            error = e
            if isinstance(e, requests.exceptions.ProxyError):
                break
            continue
        if r.status_code == 200:
            return r
        error = ErrorDeFuente(f"HTTP {r.status_code}")
        if r.status_code not in (429, 500, 502, 503, 504):
            break
    raise ErrorDeFuente(f"{urlparse(url).netloc}{urlparse(url).path}: {error}")
