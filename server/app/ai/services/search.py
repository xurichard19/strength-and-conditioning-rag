import asyncio
from collections.abc import Sequence
from functools import lru_cache
from hashlib import sha256
from itertools import chain
import logging
from typing import Literal

import cohere
import httpx
from langchain_tavily import TavilySearch
from langsmith import traceable
from pydantic import BaseModel, Field

from app.config import get_ai_settings
from app.contracts import RESEARCH_METADATA_FIELDS, Source, metadata_text
from app.db import SupabaseDataError, vector_store
from app.observability import capture_failure


logger = logging.getLogger(__name__)
SEARCH_PROVIDERS = {"none": (), "research": ("research",), "web": ("web",), "both": ("research", "web")}
SEARCH_TIMEOUT_SECONDS = 25


class SearchResponse(BaseModel):
    results: list[Source] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


def search_key(query: str) -> str:
    """ **query**: search text to normalize. **returns**: normalized key for comparing search queries """
    return " ".join("".join(char if char.isalnum() else " " for char in query.casefold()).split())


@lru_cache(maxsize=2)
def web_search_client(top_k: int):
    """ initialize tavily client, cache limit of two for quick chat and deep research

    - **top_k**: maximum search results
    - **returns**: cached tavily client configured for the requested result limit """
    return TavilySearch(tavily_api_key=get_ai_settings().tavily_api_key,
        max_results=top_k, search_depth="fast", include_answer=False,
        include_raw_content=False, include_images=False, auto_parameters=False)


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
async def _research_sources(query: str, top_k: int, *, dense_only: bool = False) -> list[Source]:
    """ keep embedding and database calls off the event loop. omit dense rank positions from scores """
    rows = await asyncio.to_thread(vector_store.search, query, top_k, dense_only=dense_only)
    return [_research_source(row["id"], row["content"], row["metadata"], None if dense_only else row["score"])
        for row in rows if row["content"] and row["content"].strip()]


async def search_research_docs(query: str, top_k: int) -> list[Source]:
    """ rank research excerpts by cosine distance

    - **query**: standalone retrieval question
    - **top_k**: bounded number of chunks
    - **returns**: original excerpts with citation metadata and chunk identifiers """
    return await _research_sources(query, top_k, dense_only=True)


async def hybrid_search_research_docs(query: str, top_k: int = 10) -> list[Source]:
    """ rank research excerpts with 2:1 dense-to-sparse reciprocal rank fusion. use dense
    ranking alone for queries without keyword tokens

    - **query**: research question
    - **top_k**: result count
    - **returns**: research sources in fused rank order, retaining chunk ids, available citation metadata
      and rrf scores """
    return await _research_sources(query, top_k)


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


async def web_search(query: str, top_k: int) -> list[Source]:
    """ return tavily titles, snippets and citation links without fetching raw page content

    - **query**: research question
    - **top_k**: configured maximum web results
    - **returns**: untrimmed provider snippets and titles with provider-supplied citation links; raw page
      content is disabled in the tavily client """
    result = await web_search_client(top_k).ainvoke({"query": query})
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


async def _retrieve(provider: str, query: str, top_k: int) -> SearchResponse:
    """ search wrapper, isolate provider failures """
    try:
        async with asyncio.timeout(SEARCH_TIMEOUT_SECONDS):
            if provider == "research":
                # sources = await hybrid_search_research_docs(query, top_k)
                sources = await search_research_docs(query, top_k)
            else:
                sources = await web_search(query, top_k)
        return SearchResponse(results=sources)
    except Exception as exc:
        cause = exc.__cause__ if isinstance(exc, SupabaseDataError) else exc
        if not isinstance(cause, (TimeoutError, httpx.TimeoutException)):
            await asyncio.to_thread(capture_failure, exc, f"retrieval.{provider}")
        logger.warning("retrieval failed provider=%s error_type=%s", provider, type(exc).__name__)
        return SearchResponse(warnings=[f"{provider} search unavailable; no evidence from this attempt"])


async def search_sources(
    query: str, *, providers: Literal["none", "research", "web", "both"] = "both", top_k: int = 5,
) -> SearchResponse:
    """ search the selected providers concurrently. workflows deduplicate when merging rounds

    - **query**: query
    - **providers**: allow-listed source selection
    - **top_k**: maximum results per provider; 5 for quick, 10 for deep
    - **returns**: results in provider order, including duplicates, and partial-failure warnings """
    if not query.strip() or top_k < 1:
        raise ValueError("invalid search query or result limit")

    selected = SEARCH_PROVIDERS[providers]
    responses = await asyncio.gather(*(_retrieve(provider, query, top_k) for provider in selected))

    return SearchResponse(results=[source for response in responses for source in response.results],
        warnings=[note for response in responses for note in response.warnings])


def merge_sources(previous: Sequence[Source], incoming: Sequence[Source]) -> list[Source]:
    """ keep the first occurrence of each passage, ignoring case and whitespace

    - **previous**: sources from earlier searches
    - **incoming**: sources from the latest search
    - **returns**: distinct passages in first-seen order """
    unique = {}
    for source in chain(previous, incoming):
        key = sha256(" ".join(source.content.casefold().split()).encode()).digest()
        unique.setdefault(key, source)
    return list(unique.values())


def format_sources_for_prompt(sources: Sequence[Source]) -> str:
    """ - **sources**: retrieved sources in the desired citation order
    - **returns**: numbered source excerpts with citation identifiers """
    return "\n\n".join(
        f"[{index}] {source.source_type}; {source.title or 'untitled'}; "
        f"{source.doi or source.url or source.document_id or source.chunk_id}\n{source.content}"
        for index, source in enumerate(sources, 1)
    ) or "no relevant evidence was retrieved"
