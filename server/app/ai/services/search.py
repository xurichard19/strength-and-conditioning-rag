import asyncio
from collections.abc import Awaitable, Callable, Iterable, Sequence
from functools import lru_cache
from itertools import chain
import logging
from urllib.parse import parse_qsl, urlencode, urlsplit

import cohere
import httpx
from langsmith import traceable
from pydantic import BaseModel, Field

from app.config import get_ai_settings
from app.contracts import RESEARCH_METADATA_FIELDS, Source, metadata_text
from app.db import SupabaseDataError, vector_store
from app.http import get_async_http_client
from app.observability import capture_failure


logger = logging.getLogger(__name__)
SEARCH_TIMEOUT_SECONDS = 25


class SearchResponse(BaseModel):
    results: list[Source] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


def new_search_query(query: str | None, attempted: Iterable[str] = ()) -> str:
    """ **query**: proposed search. **attempted**: earlier queries in this run.
    **returns**: trimmed query or an empty string for missing, punctuation-only or repeated queries """
    def key(text: str) -> str:
        return " ".join("".join(char if char.isalnum() else " " for char in text.casefold()).split())

    query = (query or "").strip()
    candidate = key(query)
    return query if candidate and candidate not in map(key, attempted) else ""


@lru_cache(maxsize=1)
def rerank_client():
    """ **inputs**: none. **returns**: cached asynchronous cohere reranking client """
    return cohere.AsyncClientV2(api_key=get_ai_settings().cohere_api_key, timeout=20)


def _research_source(identifier: str, text: str, metadata: dict | None, score: float | None = None) -> Source:
    """ map research results to citation fields and chunk identifiers """
    metadata = metadata or {}
    citation = {field: metadata_text(metadata.get(field)) for field in RESEARCH_METADATA_FIELDS}
    page = metadata.get("page")
    return Source(source_type="research", chunk_id=str(identifier), score=score,
        page=page if isinstance(page, int) and page > 0 else None,
        content=text.strip(), **citation)


@traceable(name="pgvector_search", run_type="retriever",
    process_inputs=lambda args: {"top_k": args.get("top_k"), "dense_only": args.get("dense_only")},
    process_outputs=lambda sources: {"result_count": len(sources)} if sources is not None else {})
async def search_research_docs(query: str, top_k: int, *, dense_only: bool = True) -> list[Source]:
    """ embed and search off the event loop

    - **query**: standalone research question
    - **top_k**: maximum number of chunks
    - **dense_only**: use cosine distance alone. set to false to restore sparse bm25 fusion
    - **returns**: ranked excerpts with citations and chunk ids. only hybrid scores are exposed """
    rows = await asyncio.to_thread(vector_store.search, query, top_k, dense_only=dense_only)
    return [_research_source(row["id"], row["content"], row["metadata"], None if dense_only else row["score"])
        for row in rows if row["content"] and row["content"].strip()]


async def rerank_research_results(query: str, research_documents: list[str], top_n: int = 5) -> list[str]:
    """ rerank research excerpts with cohere and return them in relevance order

    - **query**: research question used to score relevance
    - **research_documents**: research excerpts to rank
    - **top_n**: maximum number of excerpts to return
    - **returns**: excerpts in relevance order """
    if not research_documents:
        return []

    result = await rerank_client().rerank(model="rerank-v4.0-fast", query=query,
        documents=research_documents, top_n=min(top_n, len(research_documents)), request_options={"max_retries": 0})
    ranked = []
    for item in result.results:
        if not 0 <= item.index < len(research_documents):
            raise ValueError("reranker returned an invalid document index")
        ranked.append(research_documents[item.index])
    return ranked


@traceable(name="tavily_search", run_type="tool",
    process_inputs=lambda args: {"top_k": args["top_k"]},
    process_outputs=lambda sources: {"result_count": len(sources)} if sources is not None else {})
async def web_search(query: str, top_k: int) -> list[Source]:
    """ return tavily titles, snippets and citation links without fetching raw page content

    - **query**: research question
    - **top_k**: configured maximum web results
    - **returns**: web snippets with titles and citation links in tavily rank order """
    response = await get_async_http_client().post("https://api.tavily.com/search",
        headers={"Authorization": f"Bearer {get_ai_settings().tavily_api_key}"},
        json={"query": query, "max_results": top_k, "search_depth": "fast", "include_answer": False,
            "include_raw_content": False, "include_images": False, "auto_parameters": False},
        timeout=SEARCH_TIMEOUT_SECONDS)
    response.raise_for_status()
    result = response.json()
    if not isinstance(result, dict) or not isinstance(result.get("results"), list):
        raise ValueError("web search returned no result envelope")

    sources = []
    for item in result["results"]:
        if not isinstance(item, dict):
            continue
        text, url = metadata_text(item.get("content")), metadata_text(item.get("url"))
        if text and url:
            sources.append(Source(source_type="web", url=url, title=metadata_text(item.get("title")) or "web source",
                content=text))

    return sources


async def search_sources(query: str, *, top_k: int = 5, web_top_k: int | None = None) -> SearchResponse:
    """ search pgvector and tavily concurrently. workflows deduplicate when merging rounds

    - **query**: public search query
    - **top_k**: maximum results per provider, 5 for quick and 10 for deep
    - **web_top_k**: optional separate web result limit for planning
    - **returns**: results in provider order, including duplicates, and partial-failure warnings """
    if web_top_k is None:
        web_top_k = top_k
    if not query.strip() or min(top_k, web_top_k) < 1:
        raise ValueError("invalid search query or result limit")

    warnings = []

    async def retrieve(provider: str, fetch: Callable[[str, int], Awaitable[list[Source]]], limit: int) -> list[Source]:
        try:
            async with asyncio.timeout(SEARCH_TIMEOUT_SECONDS):
                return await fetch(query, limit)
        except Exception as exc:
            cause = exc.__cause__ if isinstance(exc, SupabaseDataError) else exc
            if not isinstance(cause, (TimeoutError, httpx.TimeoutException)):
                await asyncio.to_thread(capture_failure, exc, f"retrieval.{provider}")
            logger.warning("retrieval failed provider=%s error_type=%s", provider, type(exc).__name__)
            warnings.append(f"{provider} search unavailable; no evidence from this attempt")
            return []

    research, web = await asyncio.gather(
        retrieve("research", search_research_docs, top_k),
        retrieve("web", web_search, web_top_k),
    )
    return SearchResponse(results=research + web, warnings=warnings)


def _web_key(url: str) -> str:
    """ ignore page anchors and tracking parameters while preserving resource identifiers """
    try:
        parts = urlsplit(url)
    except ValueError:
        return url
    params = [(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True)
        if not k.casefold().startswith("utm_") and k.casefold() not in ("gclid", "fbclid")]
    return parts._replace(netloc=parts.netloc.casefold(), path=parts.path.rstrip("/"),
        query=urlencode(params), fragment="").geturl()


def merge_sources(previous: Sequence[Source], incoming: Sequence[Source]) -> list[Source]:
    """ keep the first occurrence of each chunk, web page or normalized passage

    - **previous**: sources from earlier searches
    - **incoming**: sources from the latest search
    - **returns**: distinct passages in first-seen order """
    identities = set()
    passages = {}
    for source in chain(previous, incoming):
        identifier = _web_key(source.url) if source.url else source.chunk_id
        if identifier:
            key = (source.source_type, identifier)
            if key in identities:
                continue
            identities.add(key)
        passages.setdefault(" ".join(source.content.casefold().split()), source)
    return list(passages.values())


def format_sources_for_prompt(sources: Sequence[Source]) -> str:
    """ - **sources**: retrieved sources in the desired citation order
    - **returns**: numbered source excerpts with citation identifiers """
    return "\n\n".join(
        f"[{index}] {source.source_type}; {source.title or 'untitled'}; "
        f"{source.doi or source.url or source.document_id or source.chunk_id}\n{source.content}"
        for index, source in enumerate(sources, 1)
    ) or "no relevant evidence was retrieved"
