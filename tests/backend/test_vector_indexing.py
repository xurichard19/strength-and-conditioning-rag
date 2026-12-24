import json
import shutil
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch
from uuid import UUID, uuid4

import fitz
import google.cloud
import httpx
from chromadb.utils.embedding_functions import ChromaBm25EmbeddingFunction
from langchain_core.documents import Document
from tokenizers import Tokenizer, models, normalizers, pre_tokenizers, processors

from app.config import ResearchSettings
from app.db import transport, vector_store


def chunk_tokenizer():
    """small offline wordpiece tokenizer with the same special-token budget"""
    tokenizer = Tokenizer(models.WordPiece(
        vocab={"[UNK]": 0, "[CLS]": 1, "[SEP]": 2, "training": 3,
            "resistance": 4, "a": 5, "##a": 6, "tailmarker": 7},
        unk_token="[UNK]", max_input_chars_per_word=1000))
    tokenizer.normalizer = normalizers.BertNormalizer(lowercase=True)
    tokenizer.pre_tokenizer = pre_tokenizers.BertPreTokenizer()
    tokenizer.post_processor = processors.TemplateProcessing(
        single="[CLS] $A [SEP]", special_tokens=[("[CLS]", 1), ("[SEP]", 2)])
    return tokenizer


class ChunkTokenizerTests(unittest.TestCase):
    def test_counter_is_cached_and_does_not_inherit_embedding_truncation_or_padding(self):
        tokenizer = chunk_tokenizer()
        tokenizer.enable_truncation(max_length=512)
        tokenizer.enable_padding(pad_id=0, pad_token="[UNK]", length=512)
        embeddings = SimpleNamespace(tokenizer=SimpleNamespace(backend_tokenizer=tokenizer))
        vector_store._chunk_tokenizer.cache_clear()
        self.addCleanup(vector_store._chunk_tokenizer.cache_clear)

        with patch.object(vector_store, "research_model", return_value=embeddings) as model:
            counter = vector_store._chunk_tokenizer()
            self.assertIs(vector_store._chunk_tokenizer(), counter)

        model.assert_called_once_with()
        self.assertEqual(len(counter.encode("training " * 600, add_special_tokens=False).ids), 600)
        self.assertEqual(len(counter.encode("training").ids), 3)
        self.assertEqual(len(tokenizer.encode("training").ids), 512)
        self.assertIsNotNone(tokenizer.truncation)


class VectorStoreTests(unittest.TestCase):
    def setUp(self):
        settings = SimpleNamespace(research_collection="research", index_batch_size=2)
        self.enterContext(patch.object(vector_store, "get_research_settings", return_value=settings))
        self.split = self.enterContext(patch.object(vector_store, "split_docs", side_effect=lambda docs: docs))
        self.embed = self.enterContext(patch.object(vector_store, "embed_research_documents",
            side_effect=lambda texts: [[1.] + [0.] * 383 for _ in texts]))
        self.rows = {}
        self.collection = None
        self.batches = []
        self.http = Mock(side_effect=self.respond)
        client = self.enterContext(httpx.Client(transport=httpx.MockTransport(self.http)))
        self.enterContext(patch.object(transport, "get_http_client", return_value=client))
        self.settings = self.enterContext(patch.object(transport, "get_database_settings")).return_value
        self.settings.supabase_url = "https://test.invalid"
        self.settings.supabase_secret_key.get_secret_value.return_value = "service-key"

    def respond(self, request):
        self.assertEqual(request.headers["apikey"], "service-key")
        self.assertNotIn("Authorization", request.headers)
        self.assertIn(request.method, ("GET", "POST"))
        if request.url.path == "/rest/v1/research_collections":
            if request.method == "GET":
                self.assertEqual(request.url.params["name"], "eq.research")
                return httpx.Response(200, json=[self.collection] if self.collection else [])
            self.assertIsNone(self.collection)
            self.collection = json.loads(request.content)
            self.assertEqual(self.collection.pop("name"), "research")
            return httpx.Response(201, json=[self.collection])

        self.assertEqual(request.url.path, "/rest/v1/research_chunks")
        if request.method == "GET":
            self.assertEqual(request.url.params["select"], "id,metadata")
            self.assertEqual(request.url.params["collection"], "eq.research")
            ids = request.url.params["id"].removeprefix("in.(").removesuffix(")").split(",")
            return httpx.Response(200, json=[{"id": i, "metadata": self.rows[i]["metadata"]}
                for i in ids if i in self.rows])

        self.assertEqual(request.url.params["on_conflict"], "collection,id")
        self.assertEqual(request.url.params["select"], "id")
        self.assertIn("resolution=merge-duplicates", request.headers["Prefer"])
        batch = json.loads(request.content)
        self.batches.append(batch)
        self.rows.update({row["id"]: row for row in batch})
        return httpx.Response(201, json=[{"id": row["id"]} for row in batch])

    def test_add_batches_preserves_repeated_passages_and_skips_unchanged_chunks(self):
        metadata = {"source": "gs://research/a.pdf", "page": 1, "title": "Training", "document_id": str(uuid4())}
        docs = [Document(page_content=text, metadata=metadata)
            for text in ("squat strength", "squat strength", "endurance\x00training")]
        self.assertEqual(vector_store.add_documents(docs), 3)
        self.split.assert_called_once_with(docs)
        self.assertEqual(self.collection, {"embedding_model": vector_store.MODEL_NAME,
            "embedding_revision": vector_store.MODEL_REVISION})
        self.assertEqual([len(batch) for batch in self.batches], [2, 1])
        self.assertEqual(len(self.rows), 3)
        for key, row in self.rows.items():
            self.assertEqual(UUID(key).version, 5)
            self.assertEqual(row["collection"], "research")
            self.assertEqual(row["metadata"], metadata)
            self.assertEqual(len(row["embedding"]), 384)
            self.assertNotIn("\x00", row["content"])
            self.assertTrue(row["sparse"])
        self.assertEqual(self.embed.call_args.args[0], ["endurance\x00training"])
        self.embed.reset_mock()
        self.assertEqual(vector_store.add_documents(docs), 0)
        self.assertEqual(vector_store.add_documents([docs[-1]]), 0)
        self.embed.assert_not_called()
        self.assertEqual(len(self.batches), 2)

        other = Document(page_content="squat strength", metadata={"source": "gs://research/b.pdf"})
        self.assertEqual(vector_store.add_documents([other]), 1)
        self.assertEqual(len(self.rows), 4)
        other.metadata["title"] = "Revised\x00title"
        self.assertEqual(vector_store.add_documents([other]), 1)
        self.assertEqual(len(self.rows), 4)
        self.assertEqual(self.batches[-1][0]["metadata"]["title"], "Revised title")

    def test_interrupted_batch_reports_failure_and_retry_skips_completed_batches(self):
        docs = [Document(page_content=str(i), metadata={"source": "a"}) for i in range(3)]
        self.http.side_effect = lambda req: httpx.Response(201, json=[]) if len(self.batches) == 1 else self.respond(req)
        with self.assertRaisesRegex(transport.SupabaseDataError, "incomplete research batch"):
            vector_store.add_documents(docs)
        self.http.side_effect = self.respond
        self.embed.reset_mock()
        self.assertEqual(vector_store.add_documents(docs), 1)
        self.embed.assert_called_once_with(["2"])
        self.assertEqual(len(self.rows), 3)

    def test_empty_or_invalid_inputs_and_incompatible_collection_do_not_write(self):
        self.assertEqual(vector_store.add_documents([]), 0)
        with self.assertRaisesRegex(ValueError, "nonempty"):
            vector_store.add_documents([Document(page_content=" \x00 ")])
        self.http.assert_not_called()
        self.collection = {"embedding_model": vector_store.MODEL_NAME, "embedding_revision": "old"}
        with self.assertRaisesRegex(ValueError, "revision"):
            vector_store.add_documents([Document(page_content="training")])
        self.assertEqual(self.batches, [])
        self.embed.assert_not_called()

    def test_search_preserves_rpc_order_and_uses_original_bm25_query_weights(self):
        rows = [{"id": str(uuid4()), "content": text, "metadata": {"page": 1}, "score": score}
            for text, score in (("strength", -.04), ("endurance", -.02))]
        self.http.side_effect = None
        self.http.return_value = httpx.Response(200, json=rows)
        for query in ("squat strength", "the and"):
            with self.subTest(query=query):
                self.assertEqual(vector_store.search(query, top_k=2), rows)
                request = self.http.call_args.args[0]
                self.assertEqual(request.url.path, "/rest/v1/rpc/hybrid_search")
                self.assertEqual(request.headers["apikey"], "service-key")
                self.embed.assert_called_with([vector_store.QUERY_PROMPT + query])
                vector = ChromaBm25EmbeddingFunction().embed_query([query])[0]
                weights = {str(i): w for i, w in zip(vector.indices, vector.values, strict=True)}
                self.assertEqual(json.loads(request.content), {"p_collection": "research", "p_limit": 2,
                    "p_embedding": [1.] + [0.] * 383, "p_sparse": weights})
        self.assertEqual(weights, {})
        self.assertEqual(self.http.call_count, 2)

    def test_invalid_search_skips_model_and_database(self):
        for query, limit in [(" ", 10), ("strength", 0), ("strength", 1001), ("strength", 1.5)]:
            with self.assertRaises(ValueError):
                vector_store.search(query, limit)
        self.embed.assert_not_called()
        self.http.assert_not_called()

    def test_dense_search_skips_keyword_encoding_and_uses_one_rpc(self):
        self.http.side_effect = None
        self.http.return_value = httpx.Response(200, json=[])
        with patch.object(vector_store, "sparse_weights") as sparse:
            self.assertEqual(vector_store.search("strength", dense_only=True), [])
        sparse.assert_not_called()
        self.http.assert_called_once()
        request = self.http.call_args.args[0]
        self.assertEqual(request.url.path, "/rest/v1/rpc/hybrid_search")
        self.assertEqual(json.loads(request.content)["p_sparse"], {})

    def test_missing_search_fields_cannot_be_silently_returned_as_evidence(self):
        self.http.side_effect = None
        self.http.return_value = httpx.Response(200, json=[{"id": str(uuid4())}])
        with self.assertRaises(transport.SupabaseDataError):
            vector_store.search("strength")

    def test_chunk_lookup_is_scoped_and_never_downloads_vectors(self):
        chunk = {"id": str(uuid4()), "content": "strength", "metadata": {"page": 2}}
        self.http.side_effect = [httpx.Response(200, json=[chunk]), httpx.Response(200, json=[])]
        self.assertEqual(vector_store.get_chunk(chunk["id"]), chunk)
        request = self.http.call_args.args[0]
        self.assertEqual(request.method, "GET")
        self.assertEqual(request.url.path, "/rest/v1/research_chunks")
        self.assertEqual(dict(request.url.params), {"select": "id,content,metadata",
            "collection": "eq.research", "id": f"eq.{chunk['id']}"})
        self.assertIsNone(vector_store.get_chunk(str(uuid4())))
        with self.assertRaises(ValueError):
            vector_store.get_chunk("invalid")
        self.assertEqual(self.http.call_count, 2)
        self.embed.assert_not_called()

    def test_chunk_count_is_exact_above_the_page_limit_and_handles_missing_collections(self):
        self.http.side_effect = [httpx.Response(200, json=n) for n in (12345, 0, False)]
        self.assertEqual(vector_store.chunk_count(), 12345)
        request = self.http.call_args.args[0]
        self.assertEqual(request.url.path, "/rest/v1/rpc/research_chunk_count")
        self.assertEqual(json.loads(request.content), {"p_collection": "research"})
        self.assertEqual(vector_store.chunk_count(), 0)
        with self.assertRaises(transport.SupabaseDataError):
            vector_store.chunk_count()


class VectorIngestionTests(unittest.TestCase):
    def setUp(self):
        self.storage = self.enterContext(patch.object(google.cloud, "storage", create=True))
        self.tokenizer = chunk_tokenizer()
        self.tokenizer_factory = self.enterContext(patch.object(vector_store, "_chunk_tokenizer", return_value=self.tokenizer))
        self.enterContext(patch.object(vector_store, "tqdm", side_effect=lambda values, **kwargs: values))

    def test_source_selection_does_not_need_chat_credentials(self):
        with patch.dict("os.environ", {"GCS_BUCKET": "research"}, clear=True):
            settings = ResearchSettings(_env_file=None)
        with patch.object(vector_store, "get_research_settings", return_value=settings), \
                patch.object(vector_store, "load_from_gcs") as cloud, patch.object(vector_store, "load_from_local") as local:
            self.assertIs(vector_store.load_documents(), cloud.return_value)
            cloud.assert_called_once_with("research", "raw/system")
            settings.doc_source = "local"
            self.assertIs(vector_store.load_documents("papers"), local.return_value)
            local.assert_called_once_with("papers")
            settings.doc_source = "unknown"
            with self.assertRaisesRegex(ValueError, "DOC_SOURCE"):
                vector_store.load_documents()

    def test_short_documents_without_source_paths_are_not_merged_across_papers(self):
        docs = [Document(page_content="short passage", metadata={"document_id": key}) for key in ("a", "b")]
        chunks = vector_store.split_docs(docs)
        self.assertEqual([chunk.metadata for chunk in chunks], [doc.metadata for doc in docs])

    def test_default_chunks_fit_complete_embedding_input_and_retain_the_tail(self):
        text = "training resistance " * 450 + "tailmarker"
        metadata = {"source": "paper.pdf", "page": 4, "document_id": str(uuid4()), "title": "training"}
        chunks = vector_store.split_docs([Document(page_content=text, metadata=metadata)])

        self.assertGreater(len(chunks), 1)
        self.assertTrue(chunks[-1].page_content.endswith("tailmarker"))
        for chunk in chunks:
            self.assertLessEqual(len(self.tokenizer.encode(chunk.page_content).ids), 512)
            self.assertEqual(chunk.metadata, metadata)
            self.assertIn(chunk.page_content, text)

    def test_short_chunk_merging_never_exceeds_the_token_budget(self):
        cases = ((95, 10, [95, 10]), (5, 100, [5, 100]), (5, 95, [100]))
        for first, second, expected in cases:
            with self.subTest(first=first, second=second):
                text = ("training " * first).strip() + "\n\n" + ("resistance " * second).strip()
                chunks = vector_store.split_docs([Document(page_content=text, metadata={"source": "paper.pdf", "page": 1})],
                    size=100, overlap=0, min_len=30)
                self.assertEqual([len(self.tokenizer.encode(chunk.page_content, add_special_tokens=False).ids)
                    for chunk in chunks], expected)
                self.assertEqual(" ".join(chunk.page_content for chunk in chunks), " ".join(text.split()))

    def test_skipped_bibliography_does_not_join_passages_across_the_gap(self):
        metadata = {"source": "paper.pdf", "page": 1}
        bibliography = ("1. Smith J. Strength. 2020; 2. Jones K. Recovery. 2021; "
            "3. Brown L. Endurance. 2022.")
        docs = [Document(page_content=text, metadata=metadata)
            for text in ("training resistance", bibliography, "resistance training")]

        chunks = vector_store.split_docs(docs)

        self.assertEqual([chunk.page_content for chunk in chunks], ["training resistance", "resistance training"])
        self.assertTrue(all(chunk.metadata == metadata for chunk in chunks))

    def test_bibliography_filter_keeps_mixed_sections_and_citation_heavy_prose(self):
        texts = [
            "1. Smith J. Strength. 2020; 2. Jones K. Recovery. 2021; 3. Brown L. Endurance. 2022. "
                "Conﬂict of Interest: the authors report none.",
            "Training studies (2020, 2021, 2022) support recovery between sessions. "
                "See doi:10.1234/a and doi:10.1234/b for methods.",
            "Smith J, Jones K, Brown L. Training review. doi:10.1234/a Published 2022. "
                "Received 2021. Accepted 2022. Citation doi:10.1234/a",
            "Amrullah, R., et al. 2022. Outcomes: 1. Core strength. 2. Dynamic balance. "
                "Sato, K., Mokha, M. 2009. Outcomes: 1. Running. 2. Stability. "
                "Liu Q. 2023. Outcomes: 1. Endurance.",
            "BW DB, RT DB, BB BW, training studies 2018 2015 2011; "
                "3(4):10–12; 4(5):8–10. Two weekly sessions used squats and rows with dumbbells.",
        ]
        for text in texts:
            with self.subTest(text=text):
                chunks = vector_store.split_docs([Document(page_content=text)])
                self.assertEqual([chunk.page_content for chunk in chunks], [text])

    def test_pdf_control_character_cleanup_is_counted_before_splitting(self):
        text = "training\x1fresistance " * 400
        chunks = vector_store.split_docs([Document(page_content=text)])

        self.assertGreater(len(chunks), 1)
        self.assertTrue(all("\x1f" not in chunk.page_content for chunk in chunks))
        self.assertTrue(all(len(self.tokenizer.encode(chunk.page_content).ids) <= 512 for chunk in chunks))
        self.assertTrue(chunks[-1].page_content.endswith("training resistance"))

    def test_wordpiece_splits_preserve_text_without_decoding_tokens(self):
        text = "a" * 600
        chunks = vector_store.split_docs([Document(page_content=text, metadata={"source": "paper.pdf", "page": 1})],
            overlap=0)
        self.assertGreater(len(chunks), 1)
        self.assertEqual("".join(chunk.page_content for chunk in chunks), text)
        self.assertTrue(all(len(self.tokenizer.encode(chunk.page_content).ids) <= 512 for chunk in chunks))

    def test_invalid_token_budgets_fail_before_loading_the_model(self):
        for values in ({"size": 511}, {"size": 0}, {"overlap": 510}, {"overlap": -1},
                {"min_len": -1}, {"min_len": 511}):
            with self.subTest(values=values), self.assertRaisesRegex(ValueError, "chunk size"):
                vector_store.split_docs([], **values)
        self.tokenizer_factory.assert_not_called()

    def test_gcs_fields_override_embedded_pdf_metadata_and_survive_every_chunk(self):
        identifier = "489cd9ad-7d53-4b34-8c56-6953edb2885c"
        metadata = {"document_id": identifier, "title": "Training plans", "author": "Bucket author",
            "publication_year": "2024", "journal": "Training", "publisher": "Publisher",
            "license": "CC BY 4.0", "license_url": "https://creativecommons.org/licenses/by/4.0/",
            "copyright_notice": "Copyright the authors"}
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "paper.pdf"
            with fitz.open() as pdf:
                pdf.set_metadata({"title": "Embedded title", "author": "Embedded author", "subject": "10.1234/embedded"})
                for number in range(2):
                    page = pdf.new_page()
                    page.insert_textbox(fitz.Rect(40, 40, 550, 800),
                        (f"page {number + 1} training guidance for recreational athletes. " * 40), fontsize=10)
                pdf.save(path)
            blob = SimpleNamespace(name=f"raw/system/{identifier}.pdf", metadata={**metadata, "extra": "ignored"},
                download_to_filename=lambda target: shutil.copyfile(path, target))
            client = SimpleNamespace(list_blobs=Mock(return_value=[blob]))
            with patch.object(self.storage, "Client", return_value=client):
                pages = vector_store.load_from_gcs("research", "/raw/system/")
                chunks = vector_store.split_docs(pages, size=100, overlap=10, min_len=30)
        expected = {**metadata, "doi": "none", "source": f"gs://research/{blob.name}"}
        self.assertEqual([page.metadata for page in pages], [{**expected, "page": 1}, {**expected, "page": 2}])
        self.assertGreater(len(chunks), len(pages))
        for chunk in chunks:
            self.assertEqual({key: value for key, value in chunk.metadata.items() if key not in ("page", "start_index")}, expected)
            self.assertIn(chunk.metadata["page"], (1, 2))
        client.list_blobs.assert_called_once_with("research", prefix="raw/system/")

    def test_failed_or_unreadable_gcs_document_does_not_return_a_partial_corpus(self):
        blobs = [SimpleNamespace(name=name, metadata=None, download_to_filename=Mock())
            for name in ("good.pdf", "bad.pdf")]
        client = SimpleNamespace(list_blobs=Mock(return_value=blobs))
        for failure in (ValueError("parse failed"), [], [Document(page_content=" ")]):
            with self.subTest(failure=failure), \
                    patch.object(self.storage, "Client", return_value=client), \
                    patch.object(vector_store, "load_single_doc", side_effect=[[Document(page_content="good text")], failure]):
                with self.assertRaisesRegex(RuntimeError, "failed to load gs://research/bad.pdf"):
                    vector_store.load_from_gcs("research", "")

    def test_short_chunks_from_different_pages_keep_their_page_numbers(self):
        pages = [Document(page_content=text, metadata={"source": "paper.pdf", "page": page})
            for page, text in enumerate(("short first page", "long second page " * 20, "short third page"), 1)]
        chunks = vector_store.split_docs(pages)
        self.assertEqual([chunk.metadata["page"] for chunk in chunks], [1, 2, 3])
        self.assertEqual([chunk.page_content for chunk in chunks], [page.page_content.strip() for page in pages])

    def test_same_filename_in_different_gcs_folders_cannot_merge_studies(self):
        names = ["a/review.pdf", "b/review.pdf"]
        texts = ["first study conclusion", "second study conclusion"]
        blobs = [SimpleNamespace(name=name, metadata=None, download_to_filename=Mock()) for name in names]
        client = SimpleNamespace(list_blobs=Mock(return_value=blobs))
        with patch.object(self.storage, "Client", return_value=client), \
                patch.object(vector_store, "load_single_doc", side_effect=[
                    [Document(page_content=text)] for text in texts]):
            chunks = vector_store.split_docs(vector_store.load_from_gcs("research", ""))
        self.assertEqual([chunk.page_content for chunk in chunks], texts)
        self.assertEqual([chunk.metadata["source"] for chunk in chunks],
            [f"gs://research/{name}" for name in names])
        client.list_blobs.assert_called_once_with("research", prefix=None)
