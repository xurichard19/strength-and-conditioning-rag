import datetime as dt
import json
import re
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
from uuid import UUID

import httpx
from pydantic import SecretStr, ValidationError

from app.contracts import (
    ClaimedReplanJob, ExerciseSetResult, PlannedExercise, PlannedExerciseSet,
    PlannedWorkout, PlanningChangeRecord, PlanningChangeWorkoutRecord,
    ProfileUpdate, SportsWorkoutInput, SportsWorkoutUpdate, WorkoutRecord,
)
from app.db import calendar, messages, onboarding_responses, planning_changes
from app.db import planning_schedules, profiles, replan_jobs, sports_workouts, workouts
from app.db.transport import SupabaseDataError


USER = UUID('11111111-1111-4111-8111-111111111111')
JOB = UUID('22222222-2222-4222-8222-222222222222')
WORKOUT = UUID('33333333-3333-4333-8333-333333333333')
TOKEN = UUID('44444444-4444-4444-8444-444444444444')
NOW = dt.datetime(2026, 9, 14, tzinfo=dt.UTC)
DAY = NOW.date()


def job_row():
    return dict(id=str(JOB), user_id=str(USER), kind='adjustment', reason='sleep',
        effective_from=str(DAY), effective_through=str(DAY), deduplication_key='request-1',
        available_at=NOW.isoformat(), created_at=NOW.isoformat(), updated_at=NOW.isoformat())


def workout_row():
    return dict(id=str(WORKOUT), user_id=str(USER), created_by_change_id=str(JOB),
        scheduled_date=str(DAY), name='strength', exercises=[],
        created_at=NOW.isoformat(), updated_at=NOW.isoformat())


def schedule_row(revision=1):
    return dict(user_id=str(USER), horizon_end=str(DAY + dt.timedelta(days=6)),
        revision=revision, next_refresh_at=NOW.isoformat(), created_at=NOW.isoformat(), updated_at=NOW.isoformat())


def sports_row():
    return dict(id=str(WORKOUT), user_id=str(USER), sport='running', scheduled_date=str(DAY),
        start_time='12:30:00', planned_duration_minutes=45, intensity='easy', notes='recovery',
        created_at=NOW.isoformat(), updated_at=NOW.isoformat())


def duplicate_sport_error():
    return httpx.Response(409, json={'message': 'private duplicate details', 'code': '23505'})


class HandlerTests(unittest.TestCase):
    def test_planning_contracts_reject_unknown_fields(self):
        for model, payload in (
            (PlannedExerciseSet, {'reps': 5}),
            (PlannedExercise, {'name': 'squat', 'rationale': 'old field'}),
            (PlannedWorkout, {'name': 'strength', 'scheduled_date': DAY, 'exercises': [], 'intent': 'old field'}),
        ):
            with self.subTest(model=model):
                with self.assertRaises(ValidationError):
                    model.model_validate(payload)
        self.assertEqual(PlannedExerciseSet(planned_reps=5).planned_reps, 5)

    def setUp(self):
        self.http = Mock()
        client = self.enterContext(httpx.Client(transport=httpx.MockTransport(self.http)))
        self.enterContext(patch('app.db.transport.get_http_client', return_value=client))
        self.settings = self.enterContext(patch('app.db.transport.get_database_settings')).return_value
        self.settings.supabase_url = 'https://test.invalid'
        self.settings.supabase_publishable_key = 'public-key'
        self.settings.supabase_secret_key = SecretStr('sb_secret_test-key')

    def response(self, payload):
        self.http.return_value = httpx.Response(200, json=payload)

    def test_planning_rpcs_match_current_migration_signatures_and_backend_auth(self):
        receipt = dict(change_id=str(JOB), workout_ids=[str(WORKOUT)], revision=2)
        claim = dict(job={**job_row(), 'status': 'running', 'expected_revision': 1,
            'lease_token': str(TOKEN), 'lease_expires_at': NOW.isoformat()},
            effective_from=str(DAY), effective_through=str(DAY), horizon_end=str(DAY))
        calls = [
            (lambda: planning_schedules.configure_planning_schedule(USER, NOW), schedule_row()),
            (lambda: planning_schedules.invalidate_planning_inputs(USER), 2),
            (lambda: replan_jobs.enqueue_adjustment(USER, 'request-1', 'sleep', DAY, DAY), job_row()),
            (lambda: replan_jobs.enqueue_due_replans(include_paused=True), 1),
            (lambda: replan_jobs.list_replan_deliveries(include_paused=True), [job_row()]),
            (lambda: planning_schedules.list_billing_work(), [{'user_id': str(USER), 'wake_token': None}]),
            (lambda: replan_jobs.claim_replan_job(), claim),
            (lambda: replan_jobs.renew_replan_lease(JOB, TOKEN), NOW.isoformat()),
            (lambda: replan_jobs.fail_replan_job(JOB, TOKEN, 'temporary'), job_row()),
            (lambda: replan_jobs.cancel_replan_job(USER, JOB), job_row()),
            (lambda: replan_jobs.retry_replan_job(USER, JOB), job_row()),
            (lambda: replan_jobs.purge_replan_jobs(NOW), 3),
            (lambda: replan_jobs.complete_replan_job(JOB, TOKEN, [], []), receipt),
            (lambda: planning_changes.undo_planning_change(USER, JOB, 1), receipt),
            (lambda: planning_changes.redo_planning_change(USER, JOB, 1), receipt),
            (lambda: workouts.record_workout_results(USER, WORKOUT, 1, 'in_progress'), 2),
        ]
        migrations = Path(__file__).resolve().parents[2] / 'supabase/migrations'
        signatures = {}
        for path in sorted(migrations.glob('*.sql')):
            for name, args, result in re.findall(
                    r'create (?:or replace )?function public\.(\w+)\((.*?)\)\s*returns\s+([\w.]+)',
                    path.read_text(encoding='utf-8'), re.I | re.S):
                signatures[name] = (set(re.findall(r'\bp_\w+', args)), result.lower())
        for operation, response in calls:
            with self.subTest(operation=operation):
                self.response(response)
                operation()
                request = self.http.call_args.args[0]
                name = str(request.url).rsplit('/', 1)[1]
                parameters, result = signatures[name]
                self.assertEqual(set(json.loads(request.content)), parameters)
                if result.startswith('public.'):
                    self.assertIsInstance(response, dict, name)
                elif result in ('table', 'setof'):
                    self.assertIsInstance(response, list, name)
                self.assertIsNone(request.headers.get('Authorization'))
                self.assertEqual(request.headers.get('Apikey'), 'sb_secret_test-key')

    def test_user_read_keeps_caller_jwt_and_explicit_owner(self):
        self.response([workout_row()])
        result = workouts.get_workout(USER, WORKOUT, 'user-jwt')
        request = self.http.call_args.args[0]
        self.assertEqual(result.id, WORKOUT)
        self.assertEqual(request.headers.get('Authorization'), 'Bearer user-jwt')
        self.assertEqual(request.headers.get('Apikey'), 'public-key')
        self.assertIn('user_id=eq.' + str(USER), str(request.url))
        self.assertIn('superseded_at=is.null', str(request.url))
        self.assertNotIn('superseded_by_change_id', str(request.url))

    def test_assistant_message_write_uses_explicit_backend_credentials(self):
        self.response([dict(conversation_id=str(WORKOUT), id=str(JOB), user_id=str(USER), role='assistant', content='reply', created_at=NOW.isoformat())])
        message = messages.append_message(USER, 'assistant', 'reply', None, conversation_id=WORKOUT)
        request = self.http.call_args.args[0]
        self.assertEqual(message.role, 'assistant')
        self.assertEqual(json.loads(request.content)['conversation_id'], str(WORKOUT))
        self.assertIsNone(request.headers.get('Authorization'))
        self.assertEqual(json.loads(request.content)['user_id'], str(USER))

    def test_conversation_mutations_filter_owner_and_only_write_title(self):
        self.response([dict(id=str(JOB), user_id=str(USER), title='New title', created_at=NOW.isoformat())])
        saved = messages.rename_conversation(USER, JOB, ' New title ', 'user-jwt')
        request = self.http.call_args.args[0]
        self.assertEqual(saved.title, 'New title')
        self.assertEqual(json.loads(request.content), {'title': 'New title'})
        self.assertIn('user_id=eq.' + str(USER), str(request.url))
        self.assertIn('id=eq.' + str(JOB), str(request.url))
        self.assertEqual(request.method, 'PATCH')
        messages.delete_conversation(USER, JOB, 'user-jwt')
        request = self.http.call_args.args[0]
        self.assertEqual(request.method, 'DELETE')
        self.assertIn('user_id=eq.' + str(USER), str(request.url))

    def test_backend_key_missing_fails_before_network(self):
        self.settings.supabase_secret_key = None
        with self.assertRaisesRegex(SupabaseDataError, 'secret key'):
            replan_jobs.claim_replan_job()
        self.http.assert_not_called()

    def test_no_available_job_and_no_change_receipt(self):
        self.response(None)
        self.assertIsNone(replan_jobs.claim_replan_job())
        self.response(dict(change_id=None, workout_ids=[], revision=7))
        receipt = replan_jobs.complete_replan_job(JOB, TOKEN, [], [])
        self.assertIsNone(receipt.change_id)
        self.assertEqual(receipt.revision, 7)

    def test_nested_plan_fields_are_json_serializable(self):
        self.response(dict(change_id=str(JOB), workout_ids=[str(WORKOUT)], revision=2))
        replan_jobs.complete_replan_job(JOB, TOKEN, [WORKOUT], [PlannedWorkout(name='strength',
            scheduled_date=DAY, exercises=[PlannedExercise(name='squat',
                sets=[PlannedExerciseSet(planned_reps=5, planned_weight=40)])])])
        payload = json.loads(self.http.call_args.args[0].content)
        self.assertEqual(payload['p_before_ids'], [str(WORKOUT)])
        self.assertEqual(payload['p_workouts'][0]['scheduled_date'], str(DAY))
        self.assertEqual(payload['p_workouts'][0]['exercises'][0]['sets'][0]['planned_weight'], 40)

    def test_result_update_sends_nulls_to_clear_previous_values(self):
        self.response(3)
        workouts.record_workout_results(USER, WORKOUT, 2, 'in_progress', [ExerciseSetResult(id=TOKEN, actual_reps=5)])
        payload = json.loads(self.http.call_args.args[0].content)['p_sets'][0]
        self.assertEqual(payload['actual_reps'], 5)
        self.assertIn('actual_weight', payload)
        self.assertIsNone(payload['actual_weight'])

    def test_partial_sports_update_preserves_omissions_and_sends_null(self):
        self.response([])
        sports_workouts.update_sports_workout(USER, WORKOUT, SportsWorkoutUpdate(notes=None), 'user-jwt')
        self.assertEqual(json.loads(self.http.call_args.args[0].content), {'notes': None})
        with self.assertRaises(ValidationError):
            SportsWorkoutUpdate(sport=None)

    def test_sports_creation_sends_client_id_in_one_insert(self):
        values = SportsWorkoutInput(id=WORKOUT, sport='running', scheduled_date=DAY)
        self.response([{**values.model_dump(mode='json'), 'user_id': str(USER),
            'created_at': NOW.isoformat(), 'updated_at': NOW.isoformat()}])
        result = sports_workouts.create_sports_workout(USER, values, 'user-jwt')
        request = self.http.call_args.args[0]
        self.assertEqual(request.method, 'POST')
        self.assertEqual(json.loads(request.content), {'user_id': str(USER), **values.model_dump(mode='json')})
        self.assertEqual(request.headers.get('Authorization'), 'Bearer user-jwt')
        self.assertEqual(request.headers.get('Prefer'), 'return=representation')
        self.assertEqual(result.id, WORKOUT)
        self.http.assert_called_once()

    def test_sports_creation_reuses_id_after_lost_response_and_preserves_current_status(self):
        row = sports_row()
        values = SportsWorkoutInput.model_validate({key: row[key] for key in SportsWorkoutInput.model_fields})
        values.start_time = dt.time(12, 30)
        self.http.side_effect = [httpx.ReadTimeout('response lost'), duplicate_sport_error(),
            httpx.Response(200, json=[{**row, 'status': 'completed', 'completed_at': NOW.isoformat()}])]
        with self.assertRaises(SupabaseDataError):
            sports_workouts.create_sports_workout(USER, values, 'user-jwt')
        saved = sports_workouts.create_sports_workout(USER, values, 'user-jwt')
        requests = [call.args[0] for call in self.http.call_args_list]
        self.assertEqual([request.method for request in requests], ['POST', 'POST', 'GET'])
        self.assertEqual(requests[0].content, requests[1].content)
        self.assertEqual(saved.id, WORKOUT)
        self.assertEqual(saved.status, 'completed')
        self.assertEqual(saved.completed_at, NOW)
        self.assertIn('id=eq.' + str(WORKOUT), str(requests[-1].url))
        self.assertIn('user_id=eq.' + str(USER), str(requests[-1].url))
        self.assertEqual(requests[-1].headers.get('Authorization'), 'Bearer user-jwt')

    def test_sports_creation_conflicts_when_any_creation_field_changed(self):
        row = sports_row()
        original = {key: row[key] for key in SportsWorkoutInput.model_fields}
        changed = {'sport': 'soccer', 'scheduled_date': str(DAY + dt.timedelta(days=1)),
            'start_time': None, 'planned_duration_minutes': 30, 'intensity': 'hard', 'notes': None}
        for key, value in changed.items():
            with self.subTest(field=key):
                self.http.reset_mock()
                self.http.side_effect = [duplicate_sport_error(), httpx.Response(200, json=[row])]
                with self.assertRaises(SupabaseDataError) as caught:
                    sports_workouts.create_sports_workout(USER,
                        SportsWorkoutInput.model_validate({**original, key: value}), 'user-jwt')
                self.assertEqual(caught.exception.status_code, 409)
                self.assertEqual([call.args[0].method for call in self.http.call_args_list], ['POST', 'GET'])

    def test_sports_creation_collision_with_inaccessible_owner_does_not_overwrite(self):
        self.http.side_effect = [duplicate_sport_error(), httpx.Response(200, json=[])]
        with self.assertRaises(SupabaseDataError) as caught:
            sports_workouts.create_sports_workout(USER,
                SportsWorkoutInput(id=WORKOUT, sport='running', scheduled_date=DAY), 'user-jwt')
        self.assertEqual(caught.exception.status_code, 409)
        requests = [call.args[0] for call in self.http.call_args_list]
        self.assertEqual([request.method for request in requests], ['POST', 'GET'])
        self.assertIn('user_id=eq.' + str(USER), str(requests[-1].url))
        self.assertIn('id=eq.' + str(WORKOUT), str(requests[-1].url))

    def test_sports_creation_only_recovers_postgres_unique_violations(self):
        self.http.return_value = httpx.Response(409, json={'message': 'other conflict', 'code': 'PT409'})
        with self.assertRaises(SupabaseDataError) as caught:
            sports_workouts.create_sports_workout(USER,
                SportsWorkoutInput(id=WORKOUT, sport='running', scheduled_date=DAY), 'user-jwt')
        self.assertEqual(caught.exception.code, 'PT409')
        self.http.assert_called_once()

    def test_profile_update_cannot_change_owner_and_validates_timezone(self):
        with self.assertRaises(ValidationError):
            ProfileUpdate(user_id=str(USER))
        with self.assertRaisesRegex(ValueError, 'timezone'):
            profiles.update_profile(USER, ProfileUpdate(timezone='not/a/zone'), 'user-jwt')
        self.http.assert_not_called()

    def test_pagination_continues_after_server_short_pages(self):
        self.http.side_effect = [httpx.Response(200, json=rows) for rows in ([workout_row()], [workout_row()], [])]
        result = workouts.get_workouts_in_range(USER, DAY, DAY, 'user-jwt', planned_only=True)
        self.assertEqual(len(result), 2)
        urls = [str(call.args[0].url) for call in self.http.call_args_list]
        self.assertIn('offset=1', urls[1])
        self.assertTrue(all('status=eq.planned' in url and 'superseded_at=is.null' in url for url in urls))

    def test_workout_id_reads_stop_when_complete_and_keep_short_or_missing_pages(self):
        first, second = workout_row(), {**workout_row(), 'id': str(TOKEN)}
        for pages, expected in (([[first, second]], 2), ([[first], [second]], 2), ([[first], []], 1)):
            with self.subTest(pages=len(pages), expected=expected):
                self.http.reset_mock()
                self.http.side_effect = [httpx.Response(200, json=rows) for rows in pages]
                result = workouts.get_workouts_by_ids(USER, [WORKOUT, TOKEN, WORKOUT], 'user-jwt')
                self.assertEqual(len(result), expected)
                self.assertEqual(self.http.call_count, len(pages))
                self.assertTrue(all(call.args[0].url.params['user_id'] == f'eq.{USER}' for call in self.http.call_args_list))

    def test_invalid_id_and_date_range_do_not_reach_network(self):
        with self.assertRaises(ValueError):
            workouts.get_workout('bad-id', WORKOUT, 'user-jwt')
        with self.assertRaises(ValueError):
            workouts.get_workouts_in_range(USER, DAY, DAY - dt.timedelta(days=1), 'user-jwt')
        self.http.assert_not_called()

    def test_history_cursor_and_message_timestamp_tie(self):
        self.response([])
        planning_changes.get_recent_planning_changes(USER, 'user-jwt', before_revision=12)
        self.assertIn('revision=lt.12', str(self.http.call_args.args[0].url))
        messages.get_recent_messages(USER, 'user-jwt', conversation_id=WORKOUT, before_created_at=NOW, before_id=WORKOUT)
        self.assertIn('id.lt.' + str(WORKOUT), str(self.http.call_args.args[0].url))
        self.assertIn('conversation_id=eq.' + str(WORKOUT), str(self.http.call_args.args[0].url))
        self.assertIn('user_id=eq.' + str(USER), str(self.http.call_args.args[0].url))

    def test_context_rejects_revision_change_during_reads(self):
        claim = ClaimedReplanJob(job={**job_row(), 'expected_revision': 1, 'claimed_on': DAY}, effective_from=DAY,
            effective_through=DAY, horizon_end=DAY)
        profile = dict(id=str(USER), timezone='UTC', created_at=NOW.isoformat(), updated_at=NOW.isoformat())
        self.http.side_effect = [httpx.Response(200, json=rows)
            for rows in ([schedule_row(1)], [profile], [], [], [], [], [schedule_row(2)])]
        with self.assertRaisesRegex(SupabaseDataError, 'changed during context'):
            calendar.get_replan_context(claim)

    def test_worker_context_keeps_entire_horizon_beyond_edit_window(self):
        end = DAY + dt.timedelta(days=20)
        profile = dict(id=str(USER), timezone='UTC', created_at=NOW.isoformat(), updated_at=NOW.isoformat())
        future = {**workout_row(), 'id': str(TOKEN), 'scheduled_date': str(end)}
        for kind, start, through in (
            ('refresh', DAY + dt.timedelta(days=14), end),
            ('adjustment', DAY + dt.timedelta(days=3), DAY + dt.timedelta(days=6)),
        ):
            with self.subTest(kind=kind):
                claim = ClaimedReplanJob(job={**job_row(), 'kind': kind,
                    'effective_from': start if kind == 'adjustment' else None,
                    'effective_through': through if kind == 'adjustment' else None,
                    'claimed_on': DAY, 'expected_revision': 1},
                    effective_from=start, effective_through=through, horizon_end=end)
                schedule = {**schedule_row(), 'horizon_end': str(end if kind == 'adjustment'
                    else start - dt.timedelta(days=1))}
                self.http.reset_mock()
                self.http.side_effect = [httpx.Response(200, json=rows)
                    for rows in ([schedule], [profile], [], [], [workout_row(), future], [], [], [schedule])]
                context = calendar.get_replan_context(claim)
                self.assertEqual([row.scheduled_date for row in context.calendar.workouts], [DAY, end])
                urls = [str(call.args[0].url) for call in self.http.call_args_list]
                self.assertIn('scheduled_date=lte.' + str(DAY - dt.timedelta(days=1)), urls[3])
                self.assertIn('scheduled_date=gte.' + str(DAY), urls[4])
                self.assertIn('scheduled_date=lte.' + str(end), urls[4])
                self.assertIn('scheduled_date=gte.' + str(DAY - dt.timedelta(days=3)), urls[6])
                self.assertIn('scheduled_date=lte.' + str(end + dt.timedelta(days=3)), urls[6])

    def test_single_row_rpc_rejects_non_objects(self):
        for payload in (None, 1, [], [job_row()], [job_row(), job_row()]):
            with self.subTest(payload=payload):
                self.response(payload)
                with self.assertRaisesRegex(SupabaseDataError, 'exactly one row'):
                    replan_jobs.cancel_replan_job(USER, JOB)

    def test_missing_or_invalid_pagination_fields_are_database_errors(self):
        for row in ({}, {'created_at': 'invalid', 'revision': -1}):
            self.response([row])
            with self.assertRaises(SupabaseDataError):
                messages.get_conversations(USER, None, before=JOB)
            self.http.side_effect = [httpx.Response(200, json=rows) for rows in ([row], [], [row])]
            with self.assertRaises(SupabaseDataError):
                planning_changes.get_history_page(USER, None)
            self.http.side_effect = None

    def test_nullable_rpcs_only_treat_null_as_missing(self):
        for read, missing in ((lambda: replan_jobs.recover_replan_delivery(JOB, TOKEN), None),
                              (lambda: profiles.record_activity(USER), False)):
            self.response(None)
            self.assertIs(read(), missing)
            for payload in ([], {}, False, 0, [job_row()]):
                with self.subTest(read=read, payload=payload):
                    self.response(payload)
                    with self.assertRaises((SupabaseDataError, ValidationError)):
                        read()

    def test_worker_can_read_a_full_year_without_exceeding_the_sports_window(self):
        end = DAY + dt.timedelta(days=365)
        claim = ClaimedReplanJob(job={**job_row(), 'kind': 'refresh', 'effective_from': None,
            'effective_through': None, 'claimed_on': DAY, 'expected_revision': 1},
            effective_from=DAY, effective_through=end, horizon_end=end)
        schedule = {**schedule_row(), 'horizon_days': 366, 'horizon_end': None}
        profile = dict(id=str(USER), timezone='UTC', created_at=NOW.isoformat(), updated_at=NOW.isoformat())
        self.http.side_effect = [httpx.Response(200, json=rows)
            for rows in ([schedule], [profile], [], [], [], [], [schedule])]
        calendar.get_replan_context(claim)
        sports = self.http.call_args_list[-2].args[0].url
        self.assertEqual(sports.path, '/rest/v1/sports_workouts')
        self.assertEqual(sports.params.get_list('scheduled_date'), [f'gte.{DAY}', f'lte.{end}'])

    def test_onboarding_replaces_answers_without_resetting_completion(self):
        self.response([dict(user_id=str(USER), answers={'goal': 'hybrid'},
            created_at=NOW.isoformat(), updated_at=NOW.isoformat())])
        result = onboarding_responses.save_onboarding_response(USER, {'goal': 'hybrid'}, 'user-jwt')
        payload = json.loads(self.http.call_args.args[0].content)
        self.assertEqual(result.answers, {'goal': 'hybrid'})
        self.assertEqual(payload, {'user_id': str(USER), 'answers': {'goal': 'hybrid'}})

    def test_completion_uses_one_backend_rpc_with_only_verified_owner(self):
        row = dict(user_id=str(USER), answers={'goal': 'hybrid'}, completed_at=NOW.isoformat(),
            created_at=NOW.isoformat(), updated_at=NOW.isoformat())
        self.response(row)
        result = onboarding_responses.complete_onboarding_response(USER)
        request = self.http.call_args.args[0]
        self.assertEqual(request.method, 'POST')
        self.assertEqual(str(request.url), 'https://test.invalid/rest/v1/rpc/complete_onboarding')
        self.assertEqual(json.loads(request.content), {'p_user_id': str(USER)})
        self.assertIsNone(request.headers.get('Authorization'))
        self.assertEqual(request.headers.get('Apikey'), 'sb_secret_test-key')
        self.assertEqual(result.answers, {'goal': 'hybrid'})
        self.assertEqual(result.completed_at, NOW)
        self.http.assert_called_once()

    def test_completion_rejects_nonobject_or_malformed_rpc_responses(self):
        for payload in ([], [{}], 'invalid', False, 0, {}):
            with self.subTest(payload=payload):
                self.response(payload)
                with self.assertRaises((SupabaseDataError, ValidationError)):
                    onboarding_responses.complete_onboarding_response(USER)

    def test_completion_missing_response_returns_none(self):
        self.response(None)
        self.assertIsNone(onboarding_responses.complete_onboarding_response(USER))
        self.http.assert_called_once()

    def test_completion_without_backend_key_fails_before_network(self):
        self.settings.supabase_secret_key = None
        with self.assertRaisesRegex(SupabaseDataError, 'secret key'):
            onboarding_responses.complete_onboarding_response(USER)
        self.http.assert_not_called()

    def test_completion_transport_failure_is_not_retried(self):
        self.http.side_effect = httpx.ReadTimeout('private transport error')
        with self.assertRaises(SupabaseDataError):
            onboarding_responses.complete_onboarding_response(USER)
        self.http.assert_called_once()

    def test_calendar_combines_current_workouts_and_sports(self):
        sport = dict(id=str(TOKEN), user_id=str(USER), sport='basketball', scheduled_date=str(DAY),
            created_at=NOW.isoformat(), updated_at=NOW.isoformat())
        self.http.side_effect = [httpx.Response(200, json=rows) for rows in ([workout_row()], [], [sport], [])]
        result = calendar.get_calendar(USER, DAY, DAY, 'user-jwt')
        self.assertEqual(result.workouts[0].id, WORKOUT)
        self.assertEqual(result.sports_workouts[0].sport, 'basketball')
        self.assertIn('status=neq.cancelled', str(self.http.call_args.args[0].url))

    def test_calendar_snapshot_uses_one_caller_scoped_rpc(self):
        for revision, rows in ((3, [workout_row()]), (None, [])):
            with self.subTest(revision=revision):
                self.http.reset_mock()
                self.response(dict(revision=revision, workouts=rows, sports_workouts=[sports_row()]))
                result = calendar.get_calendar_snapshot(USER, DAY, DAY + dt.timedelta(days=30), 'user-jwt')
                self.assertEqual(result.revision, revision)
                self.assertEqual([row.id for row in result.workouts], [WORKOUT] if rows else [])
                self.assertEqual(result.sports_workouts[0].sport, 'running')
                self.http.assert_called_once()
                request = self.http.call_args.args[0]
                self.assertEqual(request.method, 'POST')
                self.assertEqual(request.url.path, '/rest/v1/rpc/get_calendar_snapshot')
                self.assertEqual(request.headers.get('Authorization'), 'Bearer user-jwt')
                self.assertEqual(request.headers.get('Apikey'), 'public-key')
                self.assertEqual(json.loads(request.content), dict(p_user_id=str(USER),
                    p_start_date=str(DAY), p_end_date=str(DAY + dt.timedelta(days=30))))

    def test_calendar_snapshot_rejects_invalid_inputs_before_network(self):
        for user, days in ((USER, -1), (USER, 31), ('not-a-uuid', 0)):
            with self.subTest(user=user, days=days), self.assertRaises(ValueError):
                calendar.get_calendar_snapshot(user, DAY, DAY + dt.timedelta(days=days), 'user-jwt')
        self.http.assert_not_called()

    def test_workout_snapshot_rejects_a_concurrent_revision_change(self):
        self.http.side_effect = [httpx.Response(200, json=rows)
            for rows in ([{'revision': 3}], [workout_row()], [{'revision': 4}])]
        with self.assertRaises(SupabaseDataError) as error:
            workouts.get_workout_snapshot(USER, WORKOUT, 'user-jwt')
        self.assertEqual(error.exception.status_code, 409)

    def test_change_preview_keeps_original_before_and_after_versions(self):
        change = PlanningChangeRecord(id=JOB, user_id=USER, revision=2, kind='adjustment', reason='sleep',
            effective_from=DAY, effective_through=DAY, horizon_end_before=DAY, horizon_end_after=DAY, created_at=NOW)
        old = WorkoutRecord.model_validate({**workout_row(), 'superseded_at': NOW})
        new = old.model_copy(update={'id': TOKEN, 'superseded_at': None})
        links = [PlanningChangeWorkoutRecord(change_id=JOB, workout_id=row.id, user_id=USER, side=side)
            for row, side in ((old, 'before'), (new, 'after'))]
        self.response([{'revision': 5}])
        with patch.object(planning_changes, 'get_planning_change', return_value=change), \
             patch.object(planning_changes, 'get_change_workouts', return_value=links), \
             patch.object(planning_changes, 'get_workouts_by_ids', return_value=[new, old]) as read:
            preview = planning_changes.get_change_preview(USER, JOB, 'user-jwt')
        self.assertEqual(preview.before, [old])
        self.assertEqual(preview.after, [new])
        self.assertEqual(preview.revision, 5)
        read.assert_called_once_with(USER, [WORKOUT, TOKEN], 'user-jwt')

    def test_history_page_keeps_change_cursor_separate_from_current_revision(self):
        self.http.side_effect = [httpx.Response(200, json=rows) for rows in ([{'revision': 9}], [], [{'revision': 9}])]
        page = planning_changes.get_history_page(USER, 'user-jwt', before_revision=5)
        self.assertEqual(page.revision, 9)
        self.assertEqual(page.changes, [])
        self.assertIn('revision=lt.5', str(self.http.call_args_list[1].args[0].url))


if __name__ == '__main__':
    unittest.main()
