""" shared, bounded http connections for synchronous backend requests """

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
_lock = Lock()


def get_http_client() -> httpx.Client:
    """ **inputs**: none. **returns**: the process-wide synchronous http client """
    global _client
    with _lock:
        if _client is None:
            _client = httpx.Client(
                timeout=httpx.Timeout(10, pool=5),
                limits=httpx.Limits(max_connections=40, max_keepalive_connections=20, keepalive_expiry=30),
                follow_redirects=False,
                cookies=CookieJar(policy=DefaultCookiePolicy(allowed_domains=[])),
            )
        return _client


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
    """ close the lazily created pool on shutdown, including failed startup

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
