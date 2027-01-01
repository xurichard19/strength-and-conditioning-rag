""" shared, bounded http connections for backend requests """

import asyncio
from contextlib import asynccontextmanager
from http.cookiejar import CookieJar, DefaultCookiePolicy
import logging
from threading import Lock

import httpx

from app.observability import init_sentry


# request urls can contain private database filters; retain named application spans.
logging.getLogger("httpx").setLevel(logging.WARNING)
_client: httpx.Client | None = None
_async_client: httpx.AsyncClient | None = None
_LIMITS = httpx.Limits(max_connections=40, max_keepalive_connections=20, keepalive_expiry=30)
_lock = Lock()


def get_http_client() -> httpx.Client:
    """ **inputs**: none. **returns**: the process-wide synchronous http client """
    global _client
    with _lock:
        if _client is None:
            _client = httpx.Client(
                timeout=httpx.Timeout(10, pool=5),
                limits=_LIMITS,
                follow_redirects=False,
                cookies=CookieJar(policy=DefaultCookiePolicy(allowed_domains=[])),
            )
        return _client


def get_async_http_client() -> httpx.AsyncClient:
    """ **inputs**: none. **returns**: the service event loop's shared asynchronous http client """
    global _async_client
    if _async_client is None or _async_client.is_closed:
        _async_client = httpx.AsyncClient(limits=_LIMITS,
            cookies=CookieJar(policy=DefaultCookiePolicy(allowed_domains=[])))
    return _async_client


def close_http_client() -> None:
    """ release idle connections after the service has drained its requests

    - **inputs**: none
    - **returns**: none. closes the shared connection pool """
    global _client
    with _lock:
        if _client is not None:
            _client.close()
            _client = None


@asynccontextmanager
async def http_lifespan(app, *, service: str | None = None):
    """ close the lazily created pools on shutdown, including failed startup

    - **app**: service instance entering its lifespan
    - **service**: optional service name for startup checks
    - **yields**: control to the running service after startup checks """
    try:
        if service is not None:
            init_sentry(service)
        if service in ("planning-dispatcher", "planning-worker"):
            from app.config import get_billing_settings
            get_billing_settings()  # reject enabled-but-incomplete billing before accepting jobs
        if service in (None, "planning-worker"):  # the API uses the default lifespan
            from app.config import get_ai_settings
            if get_ai_settings().environment != "test":
                from app.db.vector_store import preload_research_models
                await asyncio.to_thread(preload_research_models)
        yield
    finally:
        close_http_client()
        if _async_client is not None:
            await _async_client.aclose()
