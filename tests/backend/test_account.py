import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

import httpx
from fastapi import HTTPException
from pydantic import SecretStr

from app.api.routers import account
from app.auth.supabase import delete_auth_user
from tests.backend.test_profile import USER, api_client


class AccountRouteTests(unittest.TestCase):
    def setUp(self):
        self.client = api_client(routers=[account.router])
        self.addCleanup(self.client.close)

    @patch("app.api.routers.account.delete_auth_user")
    def test_delete_removes_only_the_callers_own_account(self, delete):
        response = self.client.delete("/account")
        self.assertEqual(response.status_code, 204)
        self.assertEqual(response.content, b"")
        self.assertEqual(response.headers["cache-control"], "private, no-store")
        delete.assert_called_once_with(USER.id)

    @patch("app.api.routers.account.delete_auth_user",
           side_effect=HTTPException(503, "supabase auth is unavailable"))
    def test_failures_keep_their_status_so_the_app_can_retry(self, _delete):
        response = self.client.delete("/account")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json(), {"detail": "supabase auth is unavailable"})

    @patch("app.api.routers.account.delete_auth_user")
    def test_anonymous_callers_cannot_delete(self, delete):
        with api_client(False, routers=[account.router]) as anonymous:
            self.assertEqual(anonymous.delete("/account").status_code, 401)
        delete.assert_not_called()


class DeleteAuthUserTests(unittest.TestCase):
    def setUp(self):
        self.request = Mock(return_value=httpx.Response(200, json={}))
        client = self.enterContext(httpx.Client(transport=httpx.MockTransport(self.request), follow_redirects=False))
        self.enterContext(patch("app.auth.supabase.get_http_client", return_value=client))
        self.settings = SimpleNamespace(supabase_url="https://auth.test/", supabase_publishable_key="publishable-test",
                                        supabase_secret_key=SecretStr("sb_secret_test"))
        self.enterContext(patch("app.auth.supabase.get_settings", return_value=self.settings))

    def test_hard_deletes_with_the_secret_key_as_apikey_only(self):
        delete_auth_user(USER.id)
        request = self.request.call_args.args[0]
        self.assertEqual((request.method, str(request.url)),
                         ("DELETE", f"https://auth.test/auth/v1/admin/users/{USER.id}"))
        self.assertEqual(request.headers["apikey"], "sb_secret_test")
        self.assertNotIn("authorization", request.headers, "secret keys are not jwts")
        self.assertEqual(request.content, b"", "no soft-delete flag: the default is a hard delete")

    def test_an_already_deleted_user_counts_as_deleted(self):
        self.request.return_value = httpx.Response(404, json={"msg": "User not found"})
        delete_auth_user(USER.id)
        self.request.assert_called_once()

    def test_upstream_failures_are_502_without_leaking_details(self):
        for upstream in (400, 401, 403, 500):
            with self.subTest(status=upstream):
                self.request.return_value = httpx.Response(upstream, json={"msg": "private upstream detail"})
                with self.assertRaises(HTTPException) as caught:
                    delete_auth_user(USER.id)
                self.assertEqual(caught.exception.status_code, 502)
                self.assertNotIn("private", caught.exception.detail)

    def test_unreachable_auth_is_503_and_not_retried(self):
        self.request.side_effect = httpx.ConnectTimeout("timeout")
        with self.assertRaises(HTTPException) as caught:
            delete_auth_user(USER.id)
        self.assertEqual(caught.exception.status_code, 503)
        self.request.assert_called_once()

    def test_refuses_without_a_secret_key_or_a_valid_user_id(self):
        self.settings.supabase_secret_key = None
        with self.assertRaises(HTTPException) as caught:
            delete_auth_user(USER.id)
        self.assertEqual(caught.exception.status_code, 503)
        self.settings.supabase_secret_key = SecretStr("sb_secret_test")
        for user_id in ("", "not-a-uuid", "../../admin/users"):
            with self.subTest(user_id=user_id), self.assertRaises(HTTPException) as caught:
                delete_auth_user(user_id)
            self.assertEqual(caught.exception.status_code, 401)
        self.request.assert_not_called()


if __name__ == "__main__":
    unittest.main()
