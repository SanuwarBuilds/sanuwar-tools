import base64
import io
import os
import secrets
import tempfile
import time
import unittest
import zipfile
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import MagicMock, patch

from sqlalchemy.exc import DBAPIError

from app import app
from jalsa import kawadanga, store
from jalsa.ledger import COLLECTOR, TREASURER

ROOT = "/jalsa-management"
DATE = "2026-12-20"


class BroadcastTest(unittest.TestCase):
    def test_restricted_role_skips_realtime_lookup(self):
        connection = MagicMock()
        connection.scalar.return_value = False
        kawadanga.notify_report(connection, 1)
        connection.scalar.assert_called_once()
        connection.execute.assert_not_called()

    def test_broadcast_error_rolls_back_only_savepoint(self):
        connection = MagicMock()
        connection.execute.side_effect = DBAPIError(None, None, Exception())
        with self.assertLogs("jalsa.kawadanga", level="WARNING"):
            kawadanga.notify_report(connection, 1)
        savepoint = connection.begin_nested.return_value
        self.assertIs(savepoint.__exit__.call_args.args[0], DBAPIError)
        connection.rollback.assert_not_called()


class JalsaTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        url = os.getenv("JALSA_TEST_URL") or "sqlite:///" + tmp.name + "/db.sqlite"
        self.db = store.engine(url)
        if os.getenv("JALSA_TEST_URL") and not (
            os.environ.get("GITHUB_ACTIONS") == "true"
            and self.db.url.database == "jalsa_ci"
            and self.db.url.host == "127.0.0.1"
        ):
            raise RuntimeError("Use only disposable CI databases")
        self.addCleanup(self.db.dispose)
        store.migrate(self.db)
        self.code = str(secrets.randbelow(1000000)).zfill(6)
        with self.db.begin() as c:
            if store.one(c, store.security, id="global"):
                from werkzeug.security import generate_password_hash

                assert (
                    os.environ.get("GITHUB_ACTIONS") == "true"
                    and self.db.url.database == "jalsa_ci"
                )
                c.execute(
                    store.security.update().values(
                        digest=generate_password_hash(self.code)
                    )
                )
        with self.db.begin() as c:
            exists = store.one(c, store.security, id="global")
        self.email = store.ident() + "@gmail.com"
        if exists:
            with self.db.begin() as c:
                self.e = store.create_event(
                    c,
                    {"name": "Test", "fee": 100000},
                    {"id": self.email, "email": self.email, "name": "A"},
                )
        else:
            self.e = store.initialize(self.db, self.email, self.code)
        mock = patch.dict(app.config, {"JALSA_DATABASE_URL": url, "TESTING": True})
        mock.start()
        self.addCleanup(mock.stop)
        with self.db.begin() as c:
            c.execute(
                store.users.update()
                .filter_by(event=self.e, email=self.email)
                .values(uid=self.email)
            )
        self.a = self.login(self.email)
        self.url = ROOT + "/" + self.e + "/"
        self.b = self.invite(TREASURER)

    def login(self, email):
        client = app.test_client()
        with client.session_transaction() as s:
            s.update(
                jalsa_user={"id": email, "email": email, "name": email[0]},
                jalsa_authoritative=True,
                jalsa_signed_at=int(time.time()),
                csrf_token="csrf",
            )
        with self.db.begin() as c:
            c.execute(
                store.users.update()
                .filter_by(event=self.e, email=email)
                .values(uid=email)
            )
        self.assertEqual(client.get(ROOT + "/committee").status_code, 200)
        return client

    def invite(self, role, sync=True):
        email = store.ident() + "@gmail.com"
        self.post(self.a, "invite", {"email": email, "role": role, "sync": sync})
        return self.login(email)

    def post(self, client, op, body, expected=200):
        response = client.post(
            self.url + op, json=body, headers={"X-CSRF-Token": "csrf"}
        )
        self.assertEqual(response.status_code, expected, response.get_json())
        return response

    def state(self, client):
        return client.get(self.url + "state").get_json()

    def batch(self, client):
        return {
            "code": self.code,
            "batch": {r["id"]: r["tag"] for r in self.state(client)["drafts"]},
        }

    def publish(self, client, expected=200):
        return self.post(client, "sync", self.batch(client), expected)

    def draft(self, client, module, expected=200, **data):
        rid = store.ident()
        if module not in ("member", "budget"):
            data.setdefault("date", DATE)
        self.post(
            client,
            "draft",
            {
                "id": rid,
                "payload": {
                    "module": module,
                    "action": "create",
                    "version": 0,
                    "data": data,
                },
            },
            expected,
        )
        return rid

    def review(self, rid, action="verify", client=None, expected=200):
        client = client or self.b
        row = next(r for r in self.state(client)["records"] if r["id"] == rid)
        self.post(
            client,
            "draft",
            {
                "id": store.ident(),
                "payload": {
                    "action": action,
                    "module": row["module"],
                    "target": rid,
                    "version": row["version"],
                },
            },
            expected,
        )
        if expected == 200:
            self.publish(client)

    def totals(self):
        return self.state(self.a)["summary"]["totals"]

    def test_auth_lockout_and_private(self):
        self.draft(self.a, "member", name="A", amount=1000)
        self.assertFalse(self.state(self.b)["drafts"])
        self.assertEqual(app.test_client().get(self.url + "state").status_code, 401)
        self.assertEqual(
            self.a.get(ROOT + "/" + store.ident() + "/state").status_code, 403
        )
        self.assertEqual(self.a.post(self.url + "sync", json={}).status_code, 403)
        b = self.batch(self.a)
        wrong = self.code[::-1] if self.code[::-1] != self.code else "invalid"
        for _ in range(5):
            self.post(self.a, "sync", {**b, "code": wrong}, 403)
        self.post(self.a, "sync", b, 429)
        self.assertEqual(self.totals()["members"], 0)
        self.assertEqual(len(self.state(self.a)["drafts"]), 1)
        self.assertNotIn('"code"', self.a.get(self.url + "history").text)
        self.assertEqual(self.b.get(self.url + "history").status_code, 403)

    def test_permissions_rotation(self):
        user = self.invite(COLLECTOR, False)
        self.draft(user, "expense", 403, name="X", amount=1)
        self.draft(user, "donation", name="A", amount=500, method="Cash")
        self.publish(user, 403)
        new = str((int(self.code) + 1) % 1000000).zfill(6)
        self.post(self.b, "rotate", {"code": self.code, "new": new}, 403)
        self.post(self.a, "rotate", {"code": self.code, "new": new})
        self.draft(self.a, "member", name="A", amount=100)
        self.publish(self.a, 403)
        self.code = new
        self.publish(self.a)
        self.assertEqual(self.totals()["members"], 1)

    def test_ledger(self):
        member = self.draft(self.a, "member", name="Member", amount=10000)
        self.publish(self.a)
        for n, due in [(3500, 6500), (6500, 0)]:
            fee = self.draft(self.a, "fee", member=member, amount=n, method="Cash")
            self.publish(self.a)
            self.review(fee, client=self.a, expected=403)
            self.review(fee)
            self.assertEqual(self.totals()["due"], due)
        donation = self.draft(
            self.a, "donation", name="Test", amount=4000, method="Cash"
        )
        self.publish(self.a)
        self.assertEqual(self.totals()["donations"], 0)
        self.review(donation)
        handover = self.draft(self.a, "handover", amount=2000)
        self.publish(self.a)
        self.review(handover)
        self.assertEqual(self.totals()["income"], 14000)
        expense = self.draft(
            self.a, "expense", name="Bill", category="Food", amount=7000
        )
        self.publish(self.a)
        president = self.invite("President")
        self.review(expense, "approve", president)
        self.assertEqual(self.totals()["expenses"], 0)
        payment = self.draft(
            self.a, "payment", source=expense, amount=3000, method="Cash"
        )
        self.publish(self.a)
        self.review(payment)
        self.assertEqual(self.totals()["vendor_due"], 4000)
        refund = self.draft(
            self.a, "refund", source=fee, amount=1000, notes="Correction"
        )
        self.publish(self.a)
        self.review(refund, "approve", president)
        self.review(refund)
        self.assertEqual(self.totals()["balance"], 10000)
        self.assertEqual(self.totals()["due"], 1000)

    def test_conflict_and_atomic_rollback(self):
        rid = self.draft(self.a, "budget", amount=500, category="Stage")
        self.publish(self.a)
        for user, amount in [(self.a, 100), (self.b, 200)]:
            self.post(
                user,
                "draft",
                {
                    "id": store.ident(),
                    "payload": {
                        "action": "edit",
                        "module": "budget",
                        "version": 1,
                        "target": rid,
                        "data": {"category": "Stage", "amount": amount},
                        "reason": "Changed",
                    },
                },
            )
        self.draft(self.b, "donation", name="Donor", amount=700, method="Cash")
        self.publish(self.a)
        self.publish(self.b, 409)
        self.assertEqual(len(self.state(self.b)["drafts"]), 2)
        self.assertEqual(len(self.state(self.b)["records"]), 1)
        self.assertEqual(self.totals()["budget"], 100)

    def test_concurrent_retry_duplicates_public_and_exports(self):
        rid = self.draft(
            self.a,
            "donation",
            name="Private",
            mobile="secret",
            amount=150,
            method="UPI",
            reference="TX-1",
        )
        self.publish(self.a)
        self.post(
            self.b,
            "draft",
            {
                "id": store.ident(),
                "payload": {
                    "module": "donation",
                    "action": "verify",
                    "version": 1,
                    "target": rid,
                },
            },
        )
        second = self.login(self.state(self.b)["user"]["email"])
        batch = self.batch(self.b)
        with ThreadPoolExecutor(2) as pool:
            results = list(
                pool.map(
                    lambda user: self.post(user, "sync", batch).json["id"],
                    [self.b, second],
                )
            )
        self.assertEqual(results[0], results[1])
        r = self.state(self.a)["records"][0]
        self.assertEqual(self.totals()["balance"], 150)
        self.assertNotIn("Private", self.a.get(ROOT + "/verify/" + r["token"]).text)
        url = ROOT + "/public?event=" + self.e
        self.assertEqual(self.a.get(url).status_code, 404)
        event = self.state(self.a)["event"]
        self.post(
            self.a,
            "draft",
            {
                "id": store.ident(),
                "payload": {
                    "module": "settings",
                    "action": "edit",
                    "version": event["revision"],
                    "target": self.e,
                    "reason": "Publish",
                    "data": {**event["data"], "sections": ["donations", "donors"]},
                },
            },
        )
        self.publish(self.a)
        public = app.test_client().get(url)
        self.assertIn("1.50", public.text)
        self.assertNotIn("Private", public.text)
        self.assertNotIn("secret", public.text)
        self.draft(
            self.a,
            "donation",
            name="Another",
            amount=150,
            method="UPI",
            reference="tx-1",
        )
        self.publish(self.a, 409)
        out = self.post(self.a, "report/xlsx", {"ids": [rid]})
        self.assertTrue(zipfile.is_zipfile(io.BytesIO(out.data)))
        self.assertIn("1.50", self.post(self.a, "report/csv", {"ids": [rid]}).text)
        with self.assertRaises(DBAPIError), self.db.begin() as c:
            c.execute(store.audit.delete().filter_by(event=self.e))

    def test_backup_recovery(self):
        if self.db.dialect.name != "sqlite":
            self.skipTest("Postgres dump tested separately in CI")
        from pathlib import Path

        from cryptography.fernet import Fernet

        from jalsa.backup import backup, restore

        key = Fernet.generate_key()
        self.draft(self.a, "member", name="Recovery Test", amount=12000)
        self.publish(self.a)
        with tempfile.TemporaryDirectory() as folder:
            path = backup(str(self.db.url), Path(folder), key)
            self.assertNotIn(b"Recovery Test", path.read_bytes())
            target = "sqlite:///" + folder + "/restored.sqlite"
            restore(path, target, key)
            restored = store.engine(target)
            with restored.connect() as c:
                self.assertEqual(
                    store.rows(c, store.records, event=self.e)[0]["data"]["amount"],
                    12000,
                )
                self.assertTrue(store.rows(c, store.audit, event=self.e))
            restored.dispose()
            with self.assertRaises(FileExistsError):
                restore(path, target, key)

    def test_stale_batch_and_event_stream(self):
        before = self.state(self.b)["version"]
        self.draft(self.a, "member", name="A", amount=500)
        batch = self.batch(self.a)
        self.assertEqual(self.state(self.b)["version"], before)
        self.draft(self.a, "member", name="B", amount=500)
        self.post(self.a, "sync", batch, 409)
        self.assertEqual(self.totals()["members"], 0)
        self.publish(self.a)
        self.assertIn(
            "data: refresh",
            self.b.get(self.url + "updates", query_string={"version": before}).text,
        )
        self.assertEqual(self.state(self.b)["summary"]["totals"]["members"], 2)

    def test_sync_only_paths_and_input_bounds(self):
        self.post(self.a, "records", {"module": "fee"}, 404)
        self.draft(self.a, "donation", 400, name="Invalid", amount=5.5, method="Cash")
        self.draft(
            self.a,
            "donation",
            400,
            name="Invalid",
            amount=1,
            method="Cash",
            status="Verified",
        )
        self.post(
            self.a,
            "new-event",
            {"data": {"name": "Bad", "fee": 50, "sections": ["income"]}},
            400,
        )
        self.post(
            self.a, "import", {"text": "name,designation\nA,Secretary\nB,Advisor"}
        )
        self.assertEqual(self.totals()["members"], 0)
        self.publish(self.a)
        self.assertEqual(self.totals()["members"], 2)

    def unlock_history(self, client, headers):
        from werkzeug.security import generate_password_hash

        password = secrets.token_urlsafe(15)
        endpoint = ROOT + "/activity-authorize"
        with patch.dict(os.environ, KAWADANGA_ACTIVITY_HASH=generate_password_hash(password)):
            bad = client.post(endpoint, json={"password": "wrong"}, headers=headers)
            self.assertEqual(bad.status_code, 403)
            result = client.post(endpoint, json={"password": password}, headers=headers)
            self.assertEqual(result.status_code, 200)
            return result.json["token"]

    def test_member_hardship_waiver(self):
        from werkzeug.security import generate_password_hash

        client = app.test_client()
        client.get(ROOT)
        with client.session_transaction() as session:
            headers = {"X-CSRF-Token": session["csrf_token"]}
        password = secrets.token_urlsafe(16)
        member = {"id": store.ident(), "kind": "Member", "label": "Waiver test"}

        def send(change, secret="", status=200):
            result = client.post(
                ROOT + "/report-sync",
                headers=headers,
                json={"change": change, "password": secret},
            )
            self.assertEqual(result.status_code, status, result.json)
            return result.json

        def save(item, version=0, status=200):
            return send(
                {
                    "requestId": store.ident(),
                    "op": "save",
                    "item": item,
                    "version": version,
                },
                status=status,
            )

        def approve(data, pending=10000):
            row = next(x for x in data["entries"] if x["id"] == member["id"])
            return {
                "requestId": store.ident(),
                "op": "waive",
                "pending": pending,
                "item": {"id": member["id"]},
                "revision": data["revision"],
                "version": row["version"],
            }

        with patch.dict(
            os.environ,
            KAWADANGA_PIN_HASH=generate_password_hash(self.code),
            KAWADANGA_ACTIVITY_HASH=generate_password_hash(password),
        ):
            send({"op": "waive"}, password, 403)
            auth = client.post(
                ROOT + "/report-authorize", json={"code": self.code}, headers=headers
            )
            headers["X-Jalsa-Sync"] = auth.json["token"]
            original = save(member)
            version = original["revision"]
            save(dict(member, waived=50000), version, 400)
            send(approve(original, 100000), password, 409)
            payment = {
                "kind": "Membership",
                "member": member["id"],
                "method": "Cash",
                "date": DATE,
            }
            partial = save(dict(payment, id=store.ident(), amount=20000))
            send(approve(partial, 50000), password, 409)
            data = save(dict(payment, id=store.ident(), amount=70000))
            change = approve(data)
            send(dict(change, pending=50000), password, 409)
            send(change, "incorrect", 403)
            send(change, "", 403)
            send(dict(change, revision=partial["revision"]), password, 409)
            self.assertEqual(
                client.get(ROOT + "/report-feed").json["revision"], data["revision"]
            )
            approved = send(change, password)
            self.assertEqual(send(change, password)["revision"], approved["revision"])
            send(approve(approved), password, 409)
            self.assertEqual(
                client.get(ROOT + "/cashbook-activity", headers=headers).status_code,
                403,
            )
            self.assertEqual(len(approved["entries"]), len(data["entries"]))
            renamed = save(dict(member, label="Updated"), approved["revision"])
            row = next(x for x in renamed["entries"] if x["id"] == member["id"])
            self.assertEqual(row["waived"], 10000)
            self.assertNotIn(password, str(renamed))
            headers["X-Jalsa-Activity"] = self.unlock_history(client, headers)
            history = client.get(ROOT + "/cashbook-activity", headers=headers).json[
                "items"
            ]
            event = next(
                x
                for x in history
                if x["id"] == member["id"] and x["action"] == "Fee waived"
            )
            self.assertEqual(event["after"], 10000)

    def test_cashbook_recovery_and_activity(self):
        from werkzeug.security import generate_password_hash

        client = app.test_client()
        client.get(ROOT)
        with client.session_transaction() as session:
            headers = {"X-CSRF-Token": session["csrf_token"]}
        activity = ROOT + "/cashbook-activity"
        self.assertEqual(client.get(activity).status_code, 403)
        with patch.dict(os.environ, KAWADANGA_PIN_HASH=generate_password_hash(self.code)):
            auth = client.post(ROOT + "/report-authorize", json={"code": self.code}, headers=headers)
        headers["X-Jalsa-Sync"] = auth.json["token"]

        def write(item, version=0, op="save", status=200, **kwargs):
            change = dict(requestId=store.ident(), item=item, version=version, op=op, **kwargs)
            response = client.post(ROOT + "/report-sync", json={"change": change}, headers=headers)
            self.assertEqual(response.status_code, status, response.json)
            return response.json

        item = dict(id=store.ident(), kind="Donation", amount=5000, label="Demo",
                    date=DATE, method="Cash", pledge=10000)
        first = write(item)
        edited = write(dict(item, amount=6000), first["revision"])
        key = {"id": item["id"]}
        deleted = write(dict(key, kind="Donation"), edited["revision"], "delete")
        self.assertEqual(client.get(activity, headers=headers).status_code, 403)
        write(key, deleted["revision"], "restore", 403, backup=store.ident())
        headers["X-Jalsa-Activity"] = self.unlock_history(client, headers)
        history = client.get(activity, headers=headers).json["items"]
        self.assertEqual([r["action"] for r in history[:3]], ["Deleted", "Edited", "Added"])
        self.assertEqual(history[1]["before"], 5000)
        backup = history[0]["backup"]
        self.assertTrue(backup)
        delete_url = activity + "/delete"
        payload = {"activityId": history[0]["activityId"]}
        denied = client.post(delete_url, json=payload, headers=headers | {"X-Jalsa-Activity": ""})
        self.assertEqual(denied.status_code, 403)
        self.assertEqual(client.post(delete_url, json=payload, headers=headers).status_code, 200)
        visible = client.get(activity, headers=headers).json["items"]
        self.assertEqual(visible[0]["action"], "Edited")
        corrections = client.get(ROOT + "/cashbook-history/" + item["id"], headers=headers)
        self.assertNotIn("delete", [event["action"] for event in corrections.json["items"]])
        self.assertEqual(client.get(ROOT + "/report-feed").json["revision"], deleted["revision"])
        archived = client.get(activity + "?deleted=1", headers=headers).json["items"]
        self.assertEqual(archived[0]["backup"], backup)
        older = client.get(activity + "?before=" + str(deleted["revision"]), headers=headers)
        self.assertEqual(older.json["items"][0]["action"], "Edited")
        write(dict(key, amount=1), deleted["revision"], "restore", 400, backup=backup)
        write(key, deleted["revision"], "restore", 409, backup=store.ident())
        result = write(key, deleted["revision"], "restore", backup=backup)
        restored = next(r for r in result["entries"] if r["id"] == item["id"])
        self.assertEqual(restored["amount"], 6000)
        self.assertEqual(restored["pledge"], 10000)
        write(key, deleted["revision"], "restore", 409, backup=backup)
        self.assertEqual(client.get(activity, headers=headers).json["items"][0]["action"], "Restored")
        archived = client.get(activity + "?deleted=1", headers=headers).json["items"]
        self.assertFalse(any(row["id"] == item["id"] for row in archived))
        self.assertEqual(client.get(activity, headers=headers | {"X-Jalsa-Sync": ""}).status_code, 403)
        with client.session_transaction() as session:
            session["activity_access"] = session["activity_access"][:2] + [0]
        self.assertEqual(client.get(activity, headers=headers).status_code, 403)

    def test_expense_preview_requires_sync_and_never_writes(self):
        client = app.test_client()
        client.get(ROOT)
        with client.session_transaction() as sess:
            headers = {"X-CSRF-Token": sess["csrf_token"]}
        path = ROOT + "/expense-description"
        body = {"amount": 20000, "category": "Transport"}
        with patch("jalsa.expense_ai.generate", return_value={
            "descriptionEn": "Travel", "descriptionAs": "যাতায়াত"
        }) as generate:
            self.assertEqual(client.post(path, json=body, headers=headers).status_code, 403)
            generate.assert_not_called()
            with client.session_transaction() as sess:
                sess["kawadanga_access"] = ["test", time.time() + 60, "pin:dummy", None]
            headers["X-Jalsa-Sync"] = "test"
            before = client.get(ROOT + "/report-feed").json
            response = client.post(path, json=body, headers=headers)
            self.assertEqual(response.status_code, 200)
            generate.assert_called_once_with(body)
            after = client.get(ROOT + "/report-feed").json
            self.assertEqual(before["entries"], after["entries"])
            self.assertEqual(before["revision"], after["revision"])

    def test_public_report_pin_without_committee_login(self):
        from werkzeug.security import generate_password_hash

        client = app.test_client()
        self.assertIn("Kawadanga Purabosti Jalsa", client.get(ROOT).text)
        with client.session_transaction() as sess:
            headers = {"X-CSRF-Token": sess["csrf_token"]}
        auth = ROOT + "/report-authorize"
        sync = ROOT + "/report-sync"
        code = str(secrets.randbelow(1000000)).zfill(6)

        def submit(client, body, expected=200):
            response = client.post(auth, json=body, headers={"X-CSRF-Token": "csrf"})
            self.assertEqual(response.status_code, expected, response.json)
            return response.json.get("token")

        def write(change, token, expected=200):
            res = self.a.post(
                sync,
                json={"change": change},
                headers={"X-CSRF-Token": "csrf", "X-Jalsa-Sync": token},
            )
            self.assertEqual(res.status_code, expected, res.json)
            return res.json

        def change(item, version=0, op="save"):
            return {
                "requestId": store.ident(),
                "item": item,
                "version": version,
                "op": op,
            }

        def row(kind, amount):
            return {
                "id": store.ident(),
                "date": DATE,
                "label": "Public",
                "kind": kind,
                "amount": amount,
                "method": "Cash",
            }

        with patch.dict(
            os.environ,
            {
                "KAWADANGA_PIN_HASH": generate_password_hash(code),
                "KAWADANGA_EVENT_ID": self.e,
            },
        ):
            result = client.post(auth, json={"code": code}, headers=headers)
            self.assertEqual(result.status_code, 200)
            pin_headers = {**headers, "X-Jalsa-Sync": result.json["token"]}
            self.assertEqual(
                client.get(ROOT + "/report-feed", headers=pin_headers).json["role"],
                TREASURER,
            )
            self.assertEqual(
                client.get(self.url + "state", headers=pin_headers).status_code, 401
            )
            self.assertEqual(
                client.post(auth, json={}, headers=headers).status_code, 200
            )
            self.assertEqual(
                client.post(sync, json={}, headers=pin_headers).status_code, 403
            )
            self.assertEqual(self.a.post(auth, json={"code": code}).status_code, 403)
            submit(self.a, {"code": "bad"}, 403)
            self.assertEqual(client.get(self.url + "state").status_code, 401)
            token = submit(self.a, {"code": code})
            write(change(row("Income", 500)), token, 400)
            write(change(row("Expense", 300)), token, 400)
            item = row("Membership", 60000)
            item["phone"] = "private"
            item["village"] = "private village"
            first = change(item)
            report = write(first, token)
            original = client.get(ROOT + "/report-feed").json["entries"]
            legacy = row("Income", 800000)
            with self.db.begin() as c:
                c.execute(
                    store.records.insert().values(
                        id="kj-" + legacy["id"],
                        event=kawadanga.EVENT,
                        module="public_entry",
                        version=1,
                        status="Published",
                        data=legacy,
                    )
                )
            deletion = change(legacy, 1, "delete")
            self.assertEqual(
                client.post(
                    sync, json={"change": deletion}, headers=headers
                ).status_code,
                403,
            )
            access = client.post(
                auth,
                json={"code": code, "publishId": deletion["requestId"]},
                headers=headers,
            )
            removed = client.post(
                sync,
                json={"change": deletion},
                headers={**headers, "X-Jalsa-Sync": access.json["token"]},
            )
            self.assertEqual(removed.status_code, 200)
            self.assertEqual(removed.json["entries"], original)
            self.assertNotIn(legacy["id"], [r["id"] for r in removed.json["entries"]])
            with self.db.begin() as c:
                stored = store.one(c, store.records, id="kj-" + legacy["id"])
                self.assertEqual(stored["status"], "Reversed")
                self.assertEqual(stored["data"]["amount"], legacy["amount"])
            self.assertEqual(write(first, token)["entries"], report["entries"])
            self.assertEqual(
                write(dict(first, failed=True), token)["entries"], report["entries"]
            )
            mid = next(r["member"] for r in report["entries"] if r["id"] == item["id"])
            self.assertNotIn("private", client.get(ROOT + "/report-feed").text)
            person = next(r for r in report["entries"] if r["id"] == mid)
            self.assertEqual(person["village"], "private village")
            installment = next(r for r in report["entries"] if r["id"] == item["id"])
            self.assertNotIn("village", installment)
            second = dict(row("Membership", 70000), member=mid)
            result = write(change(second), token)
            self.assertEqual(
                len([r for r in result["entries"] if r.get("member") == mid]), 2
            )

            def version(result, item):
                return next(
                    r["version"] for r in result["entries"] if r["id"] == item["id"]
                )

            linked = {"id": mid, "kind": "Member"}
            write(change(linked, version(result, linked), "delete"), token, 409)
            standalone = {"id": store.ident(), "kind": "Member", "label": "Test"}
            standalone["village"] = "private address"
            registered = write(change(standalone), token)
            self.assertNotIn("private address", client.get(ROOT + "/report-feed").text)
            expense = dict(
                row("Expense", 20000), category="Travel",
                paidBy=person["label"] + ", Test", payerIds=[mid, standalone["id"]],
            )
            write(change(dict(expense, payerIds=[mid, mid])), token, 400)
            write(change(dict(expense, kind="Donation")), token, 400)
            saved = write(change(expense), token)
            public = client.get(ROOT + "/report-feed").json
            for report in (saved, public):
                rows = [r for r in report["entries"] if r["id"] == expense["id"]]
                self.assertEqual(len(rows), 1)
                self.assertEqual(rows[0]["amount"], 20000)
                self.assertEqual(rows[0]["paidBy"], expense["paidBy"])
                if report is saved:
                    self.assertEqual(rows[0]["payerIds"], expense["payerIds"])
                else:
                    self.assertNotIn("payerIds", rows[0])
            write(change(expense, version(saved, expense), "delete"), token)
            deletion = change(standalone, version(registered, standalone), "delete")
            removed = write(deletion, token)
            self.assertEqual(removed["entries"], result["entries"])

            pledge = dict(row("Donation", 0), pledge=45675)
            write(change(dict(pledge, anonymous=True)), token, 400)
            write(change(dict(pledge, label=" ")), token, 400)
            write(change(dict(pledge, pledge=-1)), token, 400)
            write(change(row("Donation", 0)), token, 400)
            write(change(dict(row("Membership", 10), pledge=100)), token, 400)
            result = write(change(pledge), token)
            pledged_version = version(result, pledge)
            part = dict(row("Donation", 5675), pledgeId=pledge["id"])
            result = write(change(part), token)
            write(change(pledge, pledged_version, "delete"), token, 409)
            write(change(dict(pledge, pledge=5000), pledged_version), token, 409)
            final = dict(row("Donation", 40000), pledgeId=pledge["id"])
            result = write(change(final), token)
            write(change(dict(row("Donation", 1), pledgeId=pledge["id"])), token, 409)
            for payment in [final, part, pledge]:
                result = write(
                    change(payment, version(result, payment), "delete"), token
                )
            write(change(dict(row("Donation", 1), pledgeId=pledge["id"])), token, 409)

            from PIL import Image

            image = io.BytesIO()
            Image.new("RGB", (32, 32), "white").save(image, "PNG")
            receipt = base64.b64encode(image.getvalue()).decode()
            for entry in [
                second,
                row("Donation", 30000),
                dict(row("Expense", 30000), category="Lighting"),
                dict(
                    row("Expense", 30000), category="Transport", location="Mangaldai",
                    titleAs="মঙলদৈ ভ্ৰমণ", titleEn="Travel to Mangaldai",
                    descriptionAs="মঙলদৈলৈ", descriptionEn="Travel", paidBy="Payer",
                    paidTo="Driver", remarks="Round trip", reference="ABC",
                    reason="Permission", receipt=receipt,
                ),
                dict(
                    row("Expense", 30000), reason="Lighting hire", category="Lighting"
                ),
            ]:
                if entry != second:
                    result = write(change(entry), token)
                if "descriptionAs" in entry:
                    saved = next(r for r in result["entries"] if r["id"] == entry["id"])
                    public = client.get(ROOT + "/report-feed").json
                    shared = next(r for r in public["entries"] if r["id"] == entry["id"])
                    for key in entry.keys() - {"receipt"}:
                        self.assertEqual(shared[key], entry[key])
                    for key in ("createdBy", "modifiedBy", "receipt", "phone", "village"):
                        self.assertNotIn(key, shared)
                    self.assertEqual(shared["bill"], saved["bill"])
                    url = ROOT + "/receipt/" + saved["bill"]
                    public_url = url + "?expense=" + entry["id"]
                    self.assertEqual(client.get(public_url).mimetype, "image/jpeg")
                    self.assertEqual(client.get(url).status_code, 403)
                    self.assertEqual(client.get(url + "?expense=" + mid).status_code, 404)
                    entry.pop("receipt")
                rev = version(result, entry)
                edited = dict(entry, amount=20000)
                result = write(change(edited, rev), token)
                write(change(entry, rev), token, 409)
                result = write(change(edited, version(result, entry), "delete"), token)
                self.assertFalse(any(r["id"] == entry["id"] for r in result["entries"]))
                if "descriptionAs" in entry:
                    self.assertEqual(client.get(public_url).status_code, 404)
                with self.db.begin() as c:
                    self.assertEqual(
                        store.one(c, store.records, id="kj-" + entry["id"])["status"],
                        "Reversed",
                    )
            refund = change(dict(item, member=mid, amount=25000), version(result, item))
            refund["reason"] = "Refund"
            write(refund, token)
            history_url = ROOT + "/cashbook-history/" + item["id"]
            sync_headers = {"X-Jalsa-Sync": token, "X-CSRF-Token": "csrf"}
            self.assertEqual(self.a.get(history_url, headers=sync_headers).status_code, 403)
            sync_headers["X-Jalsa-Activity"] = self.unlock_history(self.a, sync_headers)
            history = self.a.get(history_url, headers=sync_headers)
            self.assertEqual(history.status_code, 200)
            self.assertTrue(
                any(row["action"] == "Refund" for row in history.json["items"])
            )
            self.assertEqual(
                client.get(ROOT + "/cashbook-history/" + item["id"]).status_code, 403
            )
            with self.a.session_transaction() as sess:
                access = sess["kawadanga_access"]
                access[1] = int(time.time()) - 1
                sess["kawadanga_access"] = access
            write(change(row("Donation", 100)), token, 403)
            submit(self.a, {})
            write(change(row("Donation", 100)), token, 403)
            one = change(row("Donation", 50000))
            token = submit(self.a, {"code": code, "publishId": one["requestId"]})
            published = write(one, token)
            write(change(row("Donation", 50000)), token, 403)
            entry = one["item"]
            deletion = change(entry, version(published, entry), "delete")
            token = submit(self.a, {"code": code, "publishId": deletion["requestId"]})
            deleted = write(deletion, token)
            self.assertFalse(deleted["role"])
            self.assertNotIn(entry["id"], [r["id"] for r in deleted["entries"]])
            write(deletion, token, 403)
            for _ in range(5):
                submit(self.a, {"code": "bad"}, 403)
            submit(self.a, {"code": code}, 429)

    def test_independent_login(self):
        client = app.test_client()
        self.assertIn("First time?", client.get(ROOT + "/committee").text)
        with client.session_transaction() as sess:
            sess.update(visitor={"id": self.email}, csrf_token="csrf")
        self.assertEqual(client.get(self.url + "state").status_code, 401)
        email = store.ident() + "@example.org"
        saved = self.post(
            self.a, "invite", {"email": email, "role": TREASURER, "sync": True}
        ).json

        def send(path, body):
            with client.session_transaction() as sess:
                csrf = sess["csrf_token"]
            return client.post(
                ROOT + "/" + path, json=body, headers={"X-CSRF-Token": csrf}
            )

        creds = {"email": email, "password": secrets.token_urlsafe(20)}
        self.assertEqual(send("login", creds).status_code, 403)
        activation = dict(**creds, token=saved["activation"])
        self.assertEqual(send("login", activation).status_code, 200)
        self.assertEqual(self.state(client)["user"]["role"], TREASURER)
        self.assertEqual(send("logout", {}).status_code, 200)
        self.assertEqual(client.get(self.url + "state").status_code, 401)
        self.assertEqual(send("login", activation).status_code, 403)
        self.assertEqual(send("login", creds).status_code, 200)
