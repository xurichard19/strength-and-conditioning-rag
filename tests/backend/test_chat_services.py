import asyncio
from datetime import date
import json
from threading import get_ident
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, Mock, patch

import httpx
from langsmith import Client, trace, tracing_context

from app.ai.services import conversations, search, user_context
from app.ai.workflows.chat import models
from app.ai.workflows.chat.state import ChatRoute, EvidenceReview
from app.api.schemas import ChatSourcesEvent
from app.contracts import CalendarRecords, MessageRecord, Source
from app.db import SupabaseDataError, calendar, transport, vector_store
from tests.backend.test_chat_workflow import CONTEXT, ID, TODAY, route
from tests.backend.test_supabase_queries import workout_row


class ChatServiceTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.enterContext(patch.dict('os.environ', {'LANGSMITH_TRACING': 'false', 'LANGCHAIN_TRACING_V2': 'false'}))

    async def mock_web(self, *responses):
        handler = Mock(side_effect=responses)
        client = await self.enterAsyncContext(httpx.AsyncClient(transport=httpx.MockTransport(handler)))
        self.enterContext(patch.object(search, 'get_async_http_client', return_value=client))
        return handler

    async def test_history_preserves_owned_cursor_roles_full_contents_and_mode_limits(self):
        rows = [MessageRecord(conversation_id=ID, id=ID, user_id=ID,
            role='user' if index % 2 == 0 else 'assistant', content=f'message {index}: ' + 'x' * 10000,
            created_at=CONTEXT.message_created_at) for index in range(10)]
        for options in ({}, {'limit': 5}, {'limit': 10}):
            limit = options.get('limit', 10)
            with self.subTest(options=options), patch.object(conversations, 'get_recent_messages', return_value=rows[:limit]) as read:
                history = await conversations.load_history(CONTEXT, **options)
                read.assert_called_once_with(CONTEXT.user_id, None, limit, conversation_id=ID,
                    before_created_at=CONTEXT.message_created_at, before_id=ID)
                self.assertEqual(len(history), limit)
                self.assertEqual([message.content for message in history], [row.content for row in rows[:limit]])
                self.assertEqual([message.type for message in history],
                    ['human' if row.role == 'user' else 'ai' for row in rows[:limit]])
        self.assertNotIn(CONTEXT.access_token, repr(CONTEXT))

    async def test_concurrent_research_queries_run_off_the_event_loop_and_keep_their_results(self):
        loop_thread = get_ident()

        def read(query, top_k, *, dense_only):
            self.assertNotEqual(get_ident(), loop_thread)
            return [{'id': query, 'content': query, 'metadata': {}, 'score': 0 if dense_only else -.04}]

        with patch.object(vector_store, 'search', side_effect=read):
            hybrid, dense = await asyncio.gather(
                search.search_research_docs('boxing', 10, dense_only=False), search.search_research_docs('strength', 1))
        self.assertEqual(hybrid, [Source(source_type='research', chunk_id='boxing', content='boxing', score=-.04)])
        self.assertEqual(dense, [Source(source_type='research', chunk_id='strength', content='strength')])

    async def test_pgvector_and_tavily_are_sibling_runs_under_search(self):
        client = Mock(spec=Client)
        rows = [{'id': 'chunk', 'content': 'private passage', 'metadata': {}, 'score': 0}]
        await self.mock_web(httpx.Response(200, json={'results': []}))
        with tracing_context(enabled=True, client=client), trace('search') as parent, \
                patch.object(vector_store, 'search', return_value=rows):
            await search.search_sources('private query')
        children = {run['name']: run for _, run in client.create_run.call_args_list
            if run.get('parent_run_id') == parent.id}
        self.assertEqual(set(children), {'pgvector_search', 'tavily_search'})
        self.assertEqual(children['tavily_search']['inputs'], {'top_k': 5})
        run = children['pgvector_search']
        self.assertEqual(run['run_type'], 'retriever')
        self.assertEqual(run['inputs'], {'top_k': 5, 'dense_only': True})
        end = next(update for _, update in client.update_run.call_args_list if update['run_id'] == run['id'])
        self.assertEqual(end['outputs'], {'result_count': 1})

    async def test_hybrid_search_keeps_full_passage_and_chunk_id_without_fabricating_citations(self):
        passage = 'finding ' * 250
        rows = [
            {'id': 'chunk-1', 'content': passage, 'metadata': {'source': r'C:\private\paper.pdf'}, 'score': -.04},
            {'id': 'empty', 'content': '  ', 'metadata': None, 'score': 0},
        ]
        with patch.object(vector_store, 'search', return_value=rows) as read:
            sources = await search.search_research_docs('public question', 3, dense_only=False)
        read.assert_called_once_with('public question', 3, dense_only=False)
        self.assertEqual(sources, [Source(source_type='research', chunk_id='chunk-1',
            content=passage.strip(), score=-.04)])

    async def test_dense_search_keeps_citations_and_omits_rank_scores(self):
        metadata = {'document_id': '489cd9ad-7d53-4b34-8c56-6953edb2885c',
            'title': 'Training plans', 'author': 'A. Author', 'doi': 'none', 'page': 2}
        identifier = '50a3d460-c74b-4fe1-971c-dfa32567ddfd'
        rows = [
            {'id': identifier, 'content': ' full excerpt ', 'metadata': metadata, 'score': 0},
            {'id': 'empty', 'content': '', 'metadata': None, 'score': 1},
        ]
        with patch.object(vector_store, 'search', return_value=rows) as read:
            sources = await search.search_research_docs('training', 2)
        read.assert_called_once_with('training', 2, dense_only=True)
        self.assertEqual(sources, [Source(source_type='research', chunk_id=identifier,
            document_id=metadata['document_id'], title='Training plans', author='A. Author', page=2, content='full excerpt')])

    async def test_research_uses_only_explicit_citations_and_treats_none_as_missing(self):
        metadata = [
            {'source': 'papers/10.1234:journal.2026.001.pdf'},
            {'source': 'papers/489cd9ad-7d53-4b34-8c56-6953edb2885c.pdf', 'doi': 'none', 'title': ' none '},
            {'source': '10.1234:inferred.pdf', 'doi': '10.9999/explicit', 'title': 'Paper title'},
            {'source': 'notes:recovery.pdf'},
            None,
        ]
        rows = [{'id': str(i), 'content': 'full excerpt', 'metadata': meta, 'score': -.04}
            for i, meta in enumerate(metadata)]
        with patch.object(vector_store, 'search', return_value=rows):
            sources = await search.search_research_docs('recovery', 5, dense_only=False)
        self.assertEqual([source.doi for source in sources],
            [None, None, '10.9999/explicit', None, None])
        self.assertIsNone(sources[0].title)
        self.assertIsNone(sources[1].title)
        self.assertEqual(sources[2].title, 'Paper title')
        self.assertTrue(all(source.content == 'full excerpt' for source in sources))

    async def test_research_citations_keep_paper_uuid_separate_from_chunks_through_the_public_stream(self):
        metadata = {'document_id': '489cd9ad-7d53-4b34-8c56-6953edb2885c', 'title': 'Training plans',
            'doi': '10.1234/training', 'author': 'A. Author; B. Author', 'publication_year': '2024',
            'journal': 'Training', 'publisher': 'Publisher', 'license': 'CC BY 4.0',
            'license_url': 'https://creativecommons.org/licenses/by/4.0/', 'copyright_notice': 'Copyright the authors'}
        chunk_ids = ['50a3d460-c74b-4fe1-971c-dfa32567ddfd', 'c1965c92-1fe9-45ec-bdfc-41c69dd3d6e4']
        rows = [
            {'id': chunk_ids[0], 'content': 'first passage', 'metadata': {**metadata, 'page': 1}, 'score': 0},
            {'id': chunk_ids[1], 'content': 'second passage', 'metadata': {**metadata, 'page': 2}, 'score': 1},
        ]
        with patch.object(vector_store, 'search', return_value=rows) as read, patch.object(search, 'web_search', return_value=[]):
            response = await search.search_sources('training', top_k=2)
        read.assert_called_once_with('training', 2, dense_only=True)
        sources = response.results
        self.assertEqual(response.warnings, [])
        self.assertEqual([source.chunk_id for source in sources], chunk_ids)
        event = ChatSourcesEvent.model_validate({'sources': [source.model_dump() for source in sources]})
        payload = json.loads(event.model_dump_json())['sources']
        for index, source in enumerate(payload):
            self.assertEqual({field: source[field] for field in metadata}, metadata)
            self.assertEqual(source['chunk_id'], chunk_ids[index])
            self.assertEqual(source['page'], index + 1)
            self.assertIsNone(source['score'])
        self.assertIn('10.1234/training', search.format_sources_for_prompt(sources))

    async def test_web_preserves_provider_urls_and_text_without_clipping_results(self):
        title, passage = 'title' * 100, 'text' * 10000
        url = 'https://example.org/paper?edition=2#findings'
        await self.mock_web(httpx.Response(200, json={'results': [
            None, {'content': 'missing URL'}, {'url': ' ', 'content': 'blank URL'},
            {'url': url, 'content': ['wrong type']},
            {'url': 'https://example.org/empty', 'content': ' '},
            {'url': url, 'content': passage, 'title': title},
        ]}))
        sources = await search.web_search('public query', 1)
        self.assertEqual(len(sources), 1)
        self.assertEqual(sources[0].url, url)
        self.assertEqual(sources[0].content, passage)
        self.assertEqual(sources[0].title, title)
        self.assertIsNone(sources[0].doi)

    async def test_both_searches_run_concurrently_and_partial_failure_retains_evidence(self):
        research_started, web_started = asyncio.Event(), asyncio.Event()
        async def research(*args):
            research_started.set()
            await web_started.wait()
            raise TimeoutError('secret provider error')
        async def web(*args):
            web_started.set()
            await research_started.wait()
            return [Source(source_type='web', url='https://example.org', content='usable result')]
        with patch.object(search, 'search_research_docs', side_effect=research), patch.object(search, 'web_search', side_effect=web):
            response = await asyncio.wait_for(search.search_sources('test', top_k=3), 2)
        self.assertEqual(len(response.results), 1)
        self.assertIn('research search unavailable', response.warnings[0])
        self.assertNotIn('secret', str(response))

    async def test_retrieval_cancellation_is_not_swallowed_as_an_empty_result(self):
        with patch.object(search, 'web_search', side_effect=asyncio.CancelledError), \
                patch.object(search, 'search_research_docs', return_value=[]):
            with self.assertRaises(asyncio.CancelledError):
                await search.search_sources('test')

    async def test_research_cancellation_propagates_through_the_vector_store(self):
        with patch.object(vector_store, 'search', side_effect=asyncio.CancelledError), \
                patch.object(search, 'web_search', return_value=[]):
            with self.assertRaises(asyncio.CancelledError):
                await search.search_sources('test')

    def test_dedup_normalizes_duplicates_but_preserves_distinct_passages_and_shared_prefixes(self):
        one = Source(source_type='research', doi='10.1/a', document_id='a', content='First finding')
        duplicate = Source(source_type='web', url='https://example.org', content='first   finding')
        two = Source(source_type='research', doi='10.1/a', document_id='b', content='Second finding')
        merged = search.merge_sources([one], [duplicate, two])
        self.assertEqual(merged, [one, two])
        many = [Source(source_type='research', document_id=str(i), content='x' * 4000 + str(i)) for i in range(50)]
        self.assertEqual(search.merge_sources([], many), many)

    def test_retries_keep_one_copy_per_chunk_and_web_page(self):
        chunk = Source(source_type='research', document_id='paper', chunk_id='one', content='First finding')
        page = Source(source_type='web', url='https://example.org/study?id=1', content='Original snippet')
        second = chunk.model_copy(update={'chunk_id': 'two', 'content': 'Second finding'})
        other = page.model_copy(update={'url': 'https://example.org/study?id=2', 'content': 'Another study'})
        incoming = [
            chunk.model_copy(update={'content': 'Changed excerpt'}),
            page.model_copy(update={'url': 'https://EXAMPLE.org/study/?utm_source=x&id=1#results',
                'content': 'Different snippet'}),
            second, other,
        ]
        self.assertEqual(search.merge_sources([chunk, page], incoming), [chunk, page, second, other])

    async def test_search_accepts_long_queries_and_forwards_provider_result_count(self):
        query = 'training ' * 100
        with patch.object(search, 'search_research_docs', return_value=[]) as read, \
                patch.object(search, 'web_search', return_value=[]) as web:
            await search.search_sources(query, top_k=10, web_top_k=5)
        read.assert_awaited_once_with(query, 10)
        web.assert_awaited_once_with(query, 5)

    async def test_hybrid_search_preserves_rpc_scores_with_and_without_keyword_tokens(self):
        embedding = [1.] + [0.] * 383
        for query, score in [('boxing', -.04), ('the and of', 0)]:
            rows = [{'id': 'chunk-1', 'content': 'full passage', 'metadata': {}, 'score': score}]
            with self.subTest(query=query), \
                    patch.object(vector_store, 'embed_research_queries', return_value=[embedding]) as embed, \
                    patch.object(transport, 'call_rpc', return_value=rows) as rpc:
                sources = await search.search_research_docs(query, 7, dense_only=False)
                embed.assert_called_once_with([query])
                rpc.assert_called_once()
                name, payload, token = rpc.call_args.args
                self.assertEqual(name, 'hybrid_search')
                self.assertIsNone(token)
                self.assertEqual(payload['p_limit'], 7)
                self.assertEqual(bool(payload['p_sparse']), query == 'boxing')
                self.assertEqual(sources, [Source(source_type='research', chunk_id='chunk-1',
                    content='full passage', score=score)])

    async def test_research_does_not_retry_empty_results_or_failures(self):
        for error in (None, RuntimeError('embedding failed'), SupabaseDataError('query failed')):
            with self.subTest(error=error), \
                    patch.object(vector_store, 'search', return_value=[], side_effect=error) as read, \
                    patch.object(search, 'web_search', return_value=[]), \
                    patch.object(search, 'capture_failure') as report:
                response = await search.search_sources('boxing')
                read.assert_called_once_with('boxing', 5, dense_only=True)
                self.assertEqual(response.results, [])
                if error is None:
                    self.assertEqual(response.warnings, [])
                    report.assert_not_called()
                else:
                    self.assertEqual(response.warnings, ['research search unavailable; no evidence from this attempt'])
                    report.assert_called_once_with(error, 'retrieval.research')

    async def test_database_timeout_keeps_web_evidence_without_reporting_an_issue(self):
        def timeout(*args, **kwargs):
            raise SupabaseDataError('database unavailable') from httpx.ReadTimeout('deadline')

        web = Source(source_type='web', url='https://example.org', content='usable result')
        with patch.object(vector_store, 'search', side_effect=timeout) as read, \
                patch.object(search, 'web_search', new=AsyncMock(return_value=[web])), \
                patch.object(search, 'capture_failure') as report:
            response = await search.search_sources('boxing')
        read.assert_called_once_with('boxing', 5, dense_only=True)
        report.assert_not_called()
        self.assertEqual(response.results, [web])
        self.assertEqual(response.warnings, ['research search unavailable; no evidence from this attempt'])

    async def test_optional_rerank_preserves_original_text_and_does_not_retry(self):
        client = SimpleNamespace(rerank=AsyncMock(return_value=SimpleNamespace(results=[SimpleNamespace(index=1), SimpleNamespace(index=0)])))
        documents = ['first original passage', 'second original passage']
        with patch.object(search, 'rerank_client', return_value=client) as factory:
            self.assertEqual(await search.rerank_research_results('boxing', []), [])
            factory.assert_not_called()
            result = await search.rerank_research_results('boxing', documents)
        self.assertEqual(result, documents[::-1])
        client.rerank.assert_awaited_once_with(model='rerank-v4.0-fast', query='boxing', documents=documents,
            top_n=2, request_options={'max_retries': 0})

    async def test_rerank_rejects_indexes_outside_the_original_documents(self):
        for index in (-1, 1):
            with self.subTest(index=index), patch.object(search, 'rerank_client') as factory:
                factory.return_value.rerank = AsyncMock(return_value=SimpleNamespace(results=[SimpleNamespace(index=index)]))
                with self.assertRaises(ValueError):
                    await search.rerank_research_results('boxing', ['only passage'])

    async def test_tavily_limits_are_per_request_and_empty_results_are_valid(self):
        handler = await self.mock_web(*(httpx.Response(200, json={'results': []}) for _ in range(2)))
        with patch.object(search, 'get_ai_settings', return_value=SimpleNamespace(tavily_api_key='test')):
            results = await asyncio.gather(search.web_search('quick', 5), search.web_search('deep', 10))
        self.assertEqual(results, [[], []])
        self.assertEqual(handler.call_count, 2)
        for request_call in handler.call_args_list:
            request = request_call.args[0]
            self.assertEqual(str(request.url), 'https://api.tavily.com/search')
            self.assertEqual(request.headers['Authorization'], 'Bearer test')
            payload = json.loads(request.content)
            self.assertEqual(payload['max_results'], {'quick': 5, 'deep': 10}[payload['query']])
            self.assertEqual(payload['search_depth'], 'fast')
            self.assertFalse(any(payload[key] for key in ('include_answer', 'include_raw_content', 'include_images', 'auto_parameters')))

    async def test_web_timeout_preserves_research_without_reporting_an_issue(self):
        await self.mock_web(httpx.ReadTimeout('deadline'))
        chunk = Source(source_type='research', chunk_id='one', content='study')
        with patch.object(search, 'search_research_docs', return_value=[chunk]), \
                patch.object(search, 'capture_failure') as report:
            response = await search.search_sources('boxing')
        report.assert_not_called()
        self.assertEqual(response.results, [chunk])
        self.assertEqual(response.warnings, ['web search unavailable; no evidence from this attempt'])

    async def test_profile_context_excludes_identity_and_skips_training_read(self):
        onboarding = SimpleNamespace(answers={'goal': 'strength'})
        with patch.object(user_context, 'get_onboarding_response', return_value=onboarding) as profile, \
             patch.object(user_context, 'get_calendar') as read:
            data = await user_context.load_user_context(CONTEXT, route(None, 'profile'), TODAY)
        read.assert_not_called()
        profile.assert_called_once_with(CONTEXT.user_id, CONTEXT.access_token)
        self.assertEqual(data['onboarding'], {'goal': 'strength'})
        self.assertNotIn(CONTEXT.access_token, str(data))

    async def test_none_context_skips_profile_and_training_reads(self):
        with patch.object(user_context, 'get_onboarding_response') as profile, \
             patch.object(user_context, 'get_calendar') as training:
            data = await user_context.load_user_context(CONTEXT, route(None), TODAY)
        profile.assert_not_called()
        training.assert_not_called()
        self.assertEqual(data, {'local_today': str(TODAY)})

    async def test_training_loader_can_run_without_profile_retrieval(self):
        with patch.object(user_context, 'get_onboarding_response') as profile, \
             patch.object(user_context, 'get_calendar', return_value=CalendarRecords(workouts=[], sports_workouts=[])) as training:
            data = await user_context.load_training_context(CONTEXT, TODAY, TODAY)
        profile.assert_not_called()
        training.assert_called_once_with(CONTEXT.user_id, date(2026, 9, 11), date(2026, 9, 21), None)
        self.assertEqual(data['training'], {'workouts': [], 'sports_workouts': []})

    async def test_training_route_loads_profile_and_calendar_concurrently(self):
        training_started = asyncio.Event()
        async def profile_read(context):
            await asyncio.wait_for(training_started.wait(), 1)
            return {'onboarding': {'goal': 'strength'}}
        async def training_read(context, start, end):
            training_started.set()
            return {'training': {'workouts': [], 'sports_workouts': []}}
        with patch.object(user_context, 'load_profile_context', side_effect=profile_read) as profile, \
             patch.object(user_context, 'load_training_context', side_effect=training_read) as training:
            data = await user_context.load_user_context(CONTEXT, route(None, 'training'), TODAY)
        profile.assert_awaited_once_with(CONTEXT)
        training.assert_awaited_once_with(CONTEXT, TODAY, TODAY)
        self.assertEqual(data['onboarding'], {'goal': 'strength'})
        self.assertEqual(data['training'], {'workouts': [], 'sports_workouts': []})

    async def test_calendar_context_expands_requested_dates_and_defaults_to_local_today(self):
        windows = [
            (None, None, date(2026, 9, 11), date(2026, 9, 21)),
            (date(2026, 10, 2), date(2026, 10, 2), date(2026, 9, 27), date(2026, 10, 7)),
            (date(2026, 9, 1), date(2026, 9, 30), date(2026, 8, 27), date(2026, 10, 5)),
            (None, date(2027, 1, 1), date(2026, 12, 27), date(2027, 1, 6)),
            (date(2026, 9, 7), date(2026, 9, 13), date(2026, 9, 2), date(2026, 9, 18)),
            (date(2026, 1, 1), date(2026, 12, 31), date(2025, 12, 31), date(2027, 1, 1)),
            (date.min, date.min, date.min, date.min),
        ]
        for start, end, expected_start, expected_end in windows:
            with self.subTest(start=start, end=end), \
                 patch.object(user_context, 'get_onboarding_response', return_value=None), \
                 patch.object(user_context, 'get_calendar', return_value=CalendarRecords(workouts=[], sports_workouts=[])) as read:
                decision = route(None, 'training').model_copy(update={'start_date': start, 'end_date': end})
                data = await user_context.load_user_context(CONTEXT, decision, TODAY)
                read.assert_called_once_with(CONTEXT.user_id, expected_start, expected_end, None)
                self.assertEqual(data['range'], {'start': str(expected_start), 'end': str(expected_end)})

    async def test_context_preserves_workouts_nested_details_and_onboarding_without_text_clipping(self):
        row = workout_row()
        row['exercises'] = [dict(id=str(ID), workout_id=row['id'], order_index=i, name='squat',
            created_at=row['created_at'], updated_at=row['updated_at'], notes='x' * 600,
            sets=[dict(id=str(ID), exercise_id=str(ID), order_index=j, planned_reps=5,
                created_at=row['created_at'], updated_at=row['updated_at']) for j in range(9)]) for i in range(13)]
        sport = dict(id=str(ID), user_id=CONTEXT.user_id, sport='boxing', scheduled_date=str(TODAY),
            created_at=row['created_at'], updated_at=row['updated_at'])
        records = CalendarRecords.model_validate({'workouts': [row] * 21, 'sports_workouts': [sport] * 21})
        with patch.object(user_context, 'get_onboarding_response', return_value=SimpleNamespace(answers={'notes': 'x' * 20000})), \
             patch.object(user_context, 'get_calendar', return_value=records):
            data = await user_context.load_user_context(CONTEXT, route(None, 'training'), TODAY)
        self.assertEqual(len(data['training']['workouts']), 21)
        self.assertEqual(len(data['training']['sports_workouts']), 21)
        exercises = data['training']['workouts'][0]['exercises']
        self.assertEqual(len(exercises), 13)
        self.assertEqual(len(exercises[0]['sets']), 9)
        self.assertEqual(exercises[0]['notes'], 'x' * 600)
        self.assertEqual(data['onboarding']['notes'], 'x' * 20000)

    async def test_invalid_date_order_is_not_hidden_by_padding(self):
        decision = route(None, 'training').model_copy(update={'start_date': date(2026, 9, 17), 'end_date': date(2026, 9, 16)})
        with patch.object(user_context, 'get_onboarding_response', return_value=None), \
             patch.object(user_context, 'get_calendar') as read:
            with self.assertRaises(ValueError):
                await user_context.load_user_context(CONTEXT, decision, TODAY)
        read.assert_not_called()

    async def test_chat_reuses_both_calendar_handlers_with_the_same_window_and_owner(self):
        with patch.object(user_context, 'get_onboarding_response', return_value=None), \
             patch.object(calendar, 'get_workouts_in_range', return_value=[]) as app, \
             patch.object(calendar, 'get_sports_workouts_in_range', return_value=[]) as sports:
            await user_context.load_user_context(CONTEXT, route(None, 'training'), TODAY)
        for read in [app, sports]:
            read.assert_called_once_with(CONTEXT.user_id, date(2026, 9, 11), date(2026, 9, 21), None)

    def test_training_compaction_preserves_prescriptions_without_storage_metadata(self):
        data = user_context.compact_training({'workouts': [{'id': 'hidden', 'user_id': 'hidden',
            'name': 'squats', 'exercises': [{'created_at': 'hidden', 'name': 'squat',
                'sets': [{'exercise_id': 'hidden', 'planned_reps': 5, 'actual_weight': 100, 'planned_notes': 'x' * 600}]}]}]})
        self.assertNotIn('hidden', str(data))
        self.assertIn('planned_reps', str(data))
        self.assertIn('x' * 600, str(data))

    def test_chat_decisions_use_structured_output_and_task_specific_reasoning(self):
        models.decision_model.cache_clear()
        self.addCleanup(models.decision_model.cache_clear)
        with patch.object(models, 'get_ai_settings', return_value=SimpleNamespace(openai_api_key='test')), \
             patch.object(models, 'ChatOpenAI') as factory:
            for schema, effort in [(ChatRoute, 'none'), (EvidenceReview, 'low')]:
                models.decision_model(schema)
                options = factory.call_args.kwargs
                self.assertEqual(options['model'], 'gpt-6-luna')
                self.assertEqual(options['reasoning_effort'], effort)
                self.assertEqual(options['max_retries'], 0)
                self.assertTrue(options['disable_streaming'])
                factory.return_value.with_structured_output.assert_called_with(schema, method='json_schema', strict=True)
                self.assertEqual(set(schema.model_json_schema()['required']), set(schema.model_fields))
