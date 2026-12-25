""" load, index and search shared research documents """

from __future__ import annotations

import io
import json
import os
import re
import tempfile
import unicodedata
from collections import Counter
from collections.abc import Iterator
from functools import lru_cache
from itertools import batched
from pathlib import Path
from threading import Lock
from typing import TYPE_CHECKING
from uuid import NAMESPACE_URL, uuid5

from tqdm import tqdm

from app.config import get_research_settings
from app.contracts import RESEARCH_METADATA_FIELDS, metadata_text
from app.db import transport
from app.db._queries import identifier

if TYPE_CHECKING:
    from langchain_community.document_loaders import PyMuPDFLoader
    from langchain_core.documents import Document
    from tokenizers import Tokenizer


MODEL_NAME = "BAAI/bge-small-en-v1.5"
MODEL_REVISION = "5c38ec7c405ec4b44b94cc5a9bb96e735b38267a"
MAX_INPUT_TOKENS = 512
QUERY_PROMPT = "Represent this sentence for searching relevant passages: "
ALLOWED_EXTENSIONS = {".pdf", ".txt"}
MAX_CHUNK_TOKENS = MAX_INPUT_TOKENS - 2

_model = None
_model_lock = Lock()


# embeddings

def research_model():
    """ load one shared bge model into memory per process, including concurrent first requests

    - **inputs**: none
    - **returns**: shared embedding model for indexing and queries """
    global _model
    if _model is None:
        with _model_lock:
            if _model is None:
                from sentence_transformers import SentenceTransformer

                _model = SentenceTransformer(MODEL_NAME, revision=MODEL_REVISION, device="cpu")
    return _model


def embed_research_documents(texts: list[str]) -> list[list[float]]:
    """ embed normalized passages with the cached model and unit-length vectors

    - **texts**: texts to embed in input order
    - **returns**: one normalized embedding per passage in input order """
    return research_model().encode([" ".join(text.split()) for text in texts], batch_size=32,
        normalize_embeddings=True, show_progress_bar=False).tolist()


def embed_research_queries(texts: list[str]) -> list[list[float]]:
    """ apply bge's retrieval instruction to queries using the same cached model

    - **texts**: texts to embed in input order
    - **returns**: one normalized query embedding per input in order """
    return embed_research_documents([QUERY_PROMPT + text for text in texts])


@lru_cache(maxsize=1)
def _bm25_model():
    from chromadb.utils.embedding_functions import ChromaBm25EmbeddingFunction

    return ChromaBm25EmbeddingFunction()


def sparse_weights(texts: list[str]) -> list[dict[str, float]]:
    """ **texts**: passages or queries. **returns**: ordered bm25 feature weights for jsonb """
    vectors = _bm25_model()(texts)
    return [{str(i): weight for i, weight in zip(v.indices, v.values, strict=True)} for v in vectors]


def preload_research_models() -> None:
    """ warm the dense query encoder before accepting requests """
    embed_research_queries(["training"])
    # sparse_weights(["training"])


# document loading

def load_documents(data_dir: str | None = None) -> list[Document]:
    """ - **data_dir**: local document directory when the configured source is local
    - **returns**: parsed documents from the configured local or cloud source """
    settings = get_research_settings()
    if settings.doc_source.lower() == "local":
        return load_from_local(data_dir)
    bucket = (settings.gcs_bucket or "").strip()
    if settings.doc_source.lower() != "gcs" or not bucket:
        raise ValueError("set DOC_SOURCE=gcs and GCS_BUCKET or use DOC_SOURCE=local")
    return load_from_gcs(bucket, settings.gcs_prefix_raw)


def load_from_local(data_dir: str | None = None) -> list[Document]:
    """ **data_dir**: source directory, defaulting to data/raw. **returns**: parsed documents """
    if not data_dir: data_dir = os.path.join('data', 'raw')
    if not os.path.isdir(data_dir): raise Exception("invalid data directory")

    docs = []

    for name in tqdm(os.listdir(data_dir), desc="loading documents"):
        path = os.path.join(data_dir, name)
        if not os.path.isfile(path) or name.startswith('.'): continue

        docs += load_single_doc(path)

    return docs


def load_from_gcs(bucket: str, prefix: str) -> list[Document]:
    """ download each research file to a temporary path and parse it

    - **bucket**: source storage bucket
    - **prefix**: object prefix to scan within the bucket
    - **returns**: parsed documents with source metadata """
    from google.cloud import storage

    prefix = prefix.strip("/")

    docs: list[Document] = []

    try:
        client = storage.Client()
        blobs = list(client.list_blobs(bucket, prefix=f'{prefix}/' if prefix else None))
    except Exception as exc:
        raise RuntimeError(
            f'Failed to list gs://{bucket}/{prefix}/. '
            f'Check ADC, IAM (storage.objectViewer), bucket name, and prefix.'
        ) from exc

    for blob in tqdm(blobs, desc='loading documents from gcs'):
        if blob.name.endswith("/"):
            continue # for folders

        suffix = Path(blob.name).suffix.lower()
        if suffix not in ALLOWED_EXTENSIONS:
            continue

        gcs_source = f"gs://{bucket}/{blob.name}"

        try:
            with tempfile.NamedTemporaryFile(suffix=suffix, delete_on_close=False) as tmp:
                blob.download_to_filename(tmp.name)
                file_docs = load_single_doc(tmp.name)
            if not any(doc.page_content.strip() for doc in file_docs):
                raise ValueError("document contains no readable text")

            metadata = {field: metadata_text((blob.metadata or {}).get(field)) or "none"
                for field in RESEARCH_METADATA_FIELDS}
            for doc in file_docs:
                # bucket fields are authoritative; retain only parser page information
                doc.metadata = {**metadata, "source": gcs_source, "page": doc.metadata.get("page", 1)}

            docs.extend(file_docs)
        except Exception as exc:
            raise RuntimeError(f"failed to load {gcs_source}: {exc}") from exc

    if not docs:
        raise Exception(
            f'no documents loaded from gs://{bucket}/{prefix}/ '
            f'(check prefix, IAM, and that objects exist)'
        )

    return docs


def load_single_doc(path: str) -> list[Document]:
    """ load single file as langchain document, raise exception if not valid file type

    - **path**: path of the document to load
    - **returns**: parsed documents for the file, using ocr for scanned pdfs """
    import fitz
    from langchain_community.document_loaders import PyMuPDFLoader, TextLoader

    if path.lower().endswith('.pdf'):
        loader = PyMuPDFLoader(path)

        # check if native or scanned pdf
        with fitz.open(path) as doc:
            chars = 0
            for page in doc[:5]:
                chars += len(page.get_text().strip())
            if chars < 100:
                return read_scanned_pdf(path, loader)

    elif path.lower().endswith('.txt'):
        loader = TextLoader(path)

    else:
        raise Exception(f"invalid document type at {path}")

    docs = loader.load()
    if path.lower().endswith('.pdf'):
        for doc in docs:
            doc.metadata["page"] += 1
    return docs


def read_scanned_pdf(path: str, loader: PyMuPDFLoader) -> list[Document]:
    """ read scanned pdf using ocr """
    import fitz
    import pytesseract
    from langchain_core.documents import Document
    from PIL import Image

    base = loader.load()
    sample_metadata = base[0].metadata if base else {}
    docs = []

    with fitz.open(path) as spdf:
        for n in range(spdf.page_count):
            page = spdf.load_page(n)
            img = page.get_pixmap(dpi=300)
            img = Image.open(io.BytesIO(img.tobytes("png")))
            text = pytesseract.image_to_string(img)
            # important: requires ps command when operating in venv on windows >> $env:Path += ";C:\Program Files\Tesseract-OCR"

            doc = Document(
                page_content=text,
                metadata={
                    **sample_metadata,
                    "page": n + 1
                }
            )

            docs.append(doc)

    return docs


# chunking

@lru_cache(maxsize=1)
def _chunk_tokenizer() -> Tokenizer:
    """ copy the shared model's tokenizer without truncation or padding for exact chunk counts

    - **inputs**: none
    - **returns**: cached tokenizer used to count complete chunks without truncation """
    from tokenizers import Tokenizer

    tokenizer = Tokenizer.from_str(research_model().tokenizer.backend_tokenizer.to_str())
    tokenizer.no_truncation()
    tokenizer.no_padding()
    return tokenizer


def split_docs(docs: list[Document], size: int = MAX_CHUNK_TOKENS, overlap: int = 80, min_len: int = 60) -> list[Document]:
    """ split and merge by model tokens, reserving two of the 512 positions for special tokens

    - **docs**: source documents with their page metadata
    - **size**: maximum tokens per chunk
    - **overlap**: shared tokens between adjacent chunks
    - **min_len**: threshold for merging short chunks from the same page
    - **returns**: filtered document chunks with their original source metadata """
    from langchain_text_splitters import RecursiveCharacterTextSplitter

    if not 0 <= overlap < size <= MAX_CHUNK_TOKENS or not 0 <= min_len <= size:
        raise ValueError("chunk size must be 1 to 510 tokens with smaller overlap and bounded minimum")

    tokenizer = _chunk_tokenizer()

    @lru_cache(maxsize=4096)
    def token_count(text: str) -> int:
        # measure the same whitespace normalization applied before embedding
        text = re.sub(r'\s+', ' ', text)
        return len(tokenizer.encode(text, add_special_tokens=False).ids)

    text_splitter = RecursiveCharacterTextSplitter(
        separators=["\n\n", "\n", " ", ""],
        chunk_size=size,
        chunk_overlap=overlap,
        length_function=token_count,
    )

    chunks = text_splitter.split_documents(docs)
    premerge = len(chunks)

    merged = []
    previous_short = False
    previous_skipped = False

    for chunk in tqdm(chunks, desc="merging documents"):
        clean_doc(chunk)
        text = chunk.page_content.strip()
        tokens = token_count(text)
        if tokens > size:
            raise ValueError("research chunk exceeds the embedding token budget")

        # skip bibliography chunks due to limited value
        # use regex to match repeated author initials and years with dois, page ranges, or numbered entries
        citation_text = unicodedata.normalize("NFKC", text)
        authors = list(re.finditer(r"\b[A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ'’\-][A-Za-zÀ-ÿ'’\-]*(?:,\s*|\s+)(?:[A-Z]\.?){1,3}(?=[\s,;:(])", citation_text))
        references = re.search(r"\b(?:references|bibliography)\b", citation_text, re.I)
        if (len(authors) >= 3 and authors[0].start() <= len(citation_text) * 0.1
            and len(re.findall(r"\b(?:19|20)\d{2}[a-z]?\b", citation_text)) >= 3
            and (len(set(re.findall(r"10\.\d{4,9}/\S+", citation_text))) >= 2
                or len(re.findall(r"\b\d{1,4}\s*(?:\(\d{1,3}\))?\s*[,;:]\s*[a-z]?\d{1,6}\s*[-–−]\s*\d{1,6}\b", citation_text)) >= 2
                or len(re.findall(r"(?<![\d.])(?:\[\d{1,3}\]|\d{1,3}\.)\s+"
                    r"[A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ'’\-]+(?:,\s*|\s+)(?:[A-Z]\.?){1,3}(?=[\s,;:(])", citation_text)) >= 3)
            and (references is None or references.start() <= len(citation_text) * 0.05)
            and not re.search(r"\b(?:conclusions?|conflicts? of interest|publisher[’']?s note|copyright|creative commons|"
                r"author contributions|funding|acknowledg(?:e)?ments|appendi(?:x|ces)|supplementary (?:material|information)|"
                r"supporting information|ethics statement|data availability)\b", citation_text, re.I)):
            previous_skipped = True
            continue

        same_page = (not previous_skipped and bool(merged)
            and (chunk.metadata.get("source") or chunk.metadata.get("document_id"))
            and all(merged[-1].metadata.get(field) == chunk.metadata.get(field)
                for field in ("source", "document_id", "page")))
        previous_skipped = False

        if same_page and (previous_short or tokens < min_len):
            combined = merged[-1].page_content + " " + text
            combined_tokens = token_count(combined)
            if combined_tokens <= size:
                merged[-1].page_content = combined
                previous_short = combined_tokens < min_len
                continue

        merged.append(chunk)
        previous_short = tokens < min_len

    print(f"compressed {premerge} chunks into {len(merged)} chunks")
    return merged


def clean_doc(doc: Document) -> None:
    """ clean document in place """
    doc.page_content = re.sub(r'\s+', ' ', doc.page_content)


# pgvector

def _chunk_rows(collection: str, chunks: list[Document]) -> Iterator[dict]:
    """ yield stable ids for retries, including repeated passages on the same page """
    occurrences = Counter()
    for chunk in chunks:
        metadata = {key: value.replace("\x00", " ") if isinstance(value, str) else value
            for key, value in chunk.metadata.items()}
        passage = (metadata.get("source") or metadata.get("document_id"), metadata.get("page"), chunk.page_content)
        occurrences[passage] += 1
        identity = json.dumps([collection, *passage, occurrences[passage]])
        yield {"collection": collection, "id": str(uuid5(NAMESPACE_URL, identity)),
            "content": chunk.page_content, "metadata": metadata}


def _write_batch(rows: list[dict]) -> int:
    """ embed changed chunks and confirm the write without fetching vectors """
    texts = [row["content"] for row in rows]
    dense = embed_research_documents(texts)
    sparse = sparse_weights(texts)
    for row, vector, weights in zip(rows, dense, sparse, strict=True):
        # postgres rejects nul bytes. encode the original passage before sanitizing it.
        row.update(content=row["content"].replace("\x00", " "), embedding=vector, sparse=weights)

    saved = transport.upsert_rows("research_chunks", rows, None, "collection,id", select="id")
    if {row.get("id") for row in saved} != {row["id"] for row in rows}:
        raise transport.SupabaseDataError("incomplete research batch")
    return len(rows)


def add_documents(documents: list[Document]) -> int:
    """ add research without deleting existing passages. each batch commits independently.
    retrying the same documents skips chunks already stored with matching metadata.

    - **documents**: parsed pages with source and citation metadata
    - **returns**: number of new or updated chunks written """
    if not documents:
        return 0
    chunks = split_docs(documents)
    if not chunks or any(not chunk.page_content.replace("\x00", " ").strip() for chunk in chunks):
        raise ValueError("expected nonempty research chunks")

    settings = get_research_settings()
    collection = settings.research_collection
    model = {"embedding_model": MODEL_NAME, "embedding_revision": MODEL_REVISION}
    existing = transport.select_rows("research_collections",
        [("select", "embedding_model,embedding_revision"), ("name", f"eq.{collection}")], None)
    if not existing:
        transport.insert_rows("research_collections", {"name": collection, **model}, None)
    elif existing[0] != model:
        raise ValueError("the research collection uses a different embedding model or revision")

    written = 0
    # bound both the id filter in the url and the request body containing vectors
    for batch in batched(_chunk_rows(collection, chunks), min(settings.index_batch_size, 100)):
        rows = list(batch)
        if existing:
            ids = ",".join(row["id"] for row in rows)
            stored = transport.select_rows("research_chunks", [("select", "id,metadata"),
                ("collection", f"eq.{collection}"), ("id", f"in.({ids})")], None)
            metadata = {row["id"]: row["metadata"] for row in stored}
            rows = [row for row in rows if metadata.get(row["id"]) != row["metadata"]]
        if rows:
            written += _write_batch(rows)
    return written


def chunk_count() -> int:
    """ **inputs**: none. **returns**: indexed chunk count, zero for a missing or empty collection """
    count = transport.call_rpc("research_chunk_count",
        {"p_collection": get_research_settings().research_collection}, None)
    if type(count) is not int or count < 0:
        raise transport.SupabaseDataError("invalid research chunk count")
    return count


def get_chunk(chunk_id: str) -> dict | None:
    """ **chunk_id**: chunk uuid. **returns**: id, text and metadata, or none if missing """
    rows = transport.select_rows("research_chunks", [
        ("select", "id,content,metadata"),
        ("collection", f"eq.{get_research_settings().research_collection}"),
        ("id", f"eq.{identifier(chunk_id)}"),
    ], None)
    return rows[0] if rows else None


def search(query: str, top_k: int = 10, *, dense_only: bool = False) -> list[dict]:
    """ retrieve research passages in rank order

    - **query**: research question
    - **top_k**: maximum results within the data api row limit
    - **dense_only**: skip keyword encoding and rank by cosine distance alone
    - **returns**: chunk ids, content, metadata and scores in rank order """
    if not query.strip() or type(top_k) is not int or not 1 <= top_k <= 1000:
        raise ValueError("expected a nonempty query and a result limit between 1 and 1000")
    rows = transport.call_rpc("hybrid_search", {
        "p_collection": get_research_settings().research_collection,
        "p_embedding": embed_research_queries([query])[0],
        "p_sparse": {} if dense_only else sparse_weights([query])[0],
        "p_limit": top_k,
    }, None)
    if not isinstance(rows, list) or any(not isinstance(row, dict)
            or not {"id", "content", "metadata", "score"} <= row.keys() for row in rows):
        raise transport.SupabaseDataError("invalid hybrid search response")
    return rows
