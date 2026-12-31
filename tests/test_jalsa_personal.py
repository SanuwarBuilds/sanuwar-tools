"""Only disposable local SQLite accounts and financial entries."""

import os
import tempfile
import unittest
from unittest.mock import patch

from sqlalchemy.exc import DBAPIError
from werkzeug.security import generate_password_hash

from app import app
from jalsa import personal_sync as ps
from jalsa import store as db

ROOT = "/jalsa-management/"


class AccessTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        url = "sqlite:///" + temp.name + "/dummy.db"
        self.engine = db.engine(url)
        self.addCleanup(self.engine.dispose)
        db.migrate(self.engine)
        db.initialize(self.engine, "dummy@example.test", "111112")
        for target, values in [
            (app.config, {"TESTING": True, "JALSA_DATABASE_URL": url}),
            (
                os.environ,
                {
                    "KAWADANGA_ACTIVITY_HASH": generate_password_hash("dummy secret"),
                    "KAWADANGA_PIN_HASH": generate_password_hash("111113"),
                },
            ),
        ]:
            mock = patch.dict(target, values)
            mock.start()
            self.addCleanup(mock.stop)
        self.old = self.login("111113")
        with db.transaction(self.engine, True) as c:
            ps.activate(c, "Test owner", "123455")
        self.owner = self.login("123455")
        grant = self.send(
            self.owner, "activity-authorize", {"password": "dummy secret"}
        )
        self.owner[1]["X-Jalsa-Activity"] = grant["token"]
        self.manage("Add user", name="Moderator", rights=["add"], code="345677")
        self.uid = self.review()["users"][1]["id"]

    def login(self, code, status=200, client=None, **extra):
        client = client or app.test_client()
        with client.session_transaction() as session:
            session["csrf_token"] = "dummy"
        ctx = (client, {"X-CSRF-Token": "dummy"})
        ctx[1]["X-Jalsa-Sync"] = self.send(
            ctx, "report-authorize", dict(code=code, **extra), status
        ).get("token", "")
        return ctx

    def send(self, ctx, path, body=None, status=200):
        client, headers = ctx
        r = client.open(
            ROOT + path,
            method="GET" if body is None else "POST",
            json=body,
            headers=headers,
        )
        self.assertEqual(r.status_code, status, r.json)
        return r.json

    def review(self):
        return self.send(self.owner, "cashbook-access")

    def manage(self, action, status=200, **kw):
        self.send(
            self.owner,
            "cashbook-access",
            dict(action=action, id=getattr(self, "uid", ""), **kw),
            status,
        )

    def write(self, ctx, item, version=0, status=200, op="save", **extra):
        change = {"requestId": db.ident(), "item": item, "version": version, "op": op}
        change.update(extra)
        return self.send(ctx, "report-sync", {"change": change}, status)

    def test_owner_reset_requires_fresh_password_and_is_reversible(self):
        item = {"id": db.ident(), "kind": "Member", "label": "Test"}
        original = self.write(self.owner, item)
        payload = dict(confirmation="RESET", revision=original["revision"], password="dummy secret")
        path = "cashbook-reset"
        self.send(self.login("345677"), path, payload, 403)
        self.send(self.login("123455"), path, payload, 403)
        self.send(self.owner, path, dict(payload, password="wrong"), 403)
        self.send(self.owner, path, dict(payload, confirmation=""), 400)
        self.send(self.owner, path, dict(payload, revision=0), 409)
        self.assertEqual(self.send(self.owner, "report-feed")["entries"], original["entries"])
        empty = self.send(self.owner, path, payload)
        self.assertEqual(empty["entries"], [])
        self.assertTrue(self.review()["canUndoReset"])
        self.send(self.owner, path, payload, 409)
        self.write(self.owner, item, original["revision"], 409)
        undo = dict(payload, confirmation="RESTORE", revision=empty["revision"])
        restored = self.send(self.owner, path, undo)
        self.assertEqual(restored["entries"], original["entries"])
        self.assertFalse(self.review()["canUndoReset"])
        self.send(self.owner, path, dict(payload, revision=restored["revision"]))
        new = self.write(self.owner, dict(item, id=db.ident(), label="New"))
        self.send(self.owner, path, dict(undo, revision=new["revision"]), 409)
        self.assertEqual(self.send(self.owner, "report-feed")["entries"], new["entries"])

    def test_site_switch_blocks_dashboard_and_writes_without_changing_records(self):
        admin = app.test_client()
        url = "/api/admin/jalsa-availability"
        headers = {"X-CSRF-Token": "dummy"}
        with admin.session_transaction() as session:
            session["csrf_token"] = "dummy"
        def switch(value):
            return admin.post(url, json={"enabled": value}, headers=headers)
        self.assertEqual(switch(False).status_code, 401)
        with admin.session_transaction() as session:
            session["admin_logged_in"] = True
        self.assertEqual(admin.post(url, json={"enabled": False}).status_code, 403)
        self.assertEqual(switch("false").status_code, 400)
        item = {"id": db.ident(), "kind": "Member", "label": "Test"}
        original = self.write(self.owner, item)
        self.assertTrue(admin.get("/api/jalsa-availability").json["enabled"])
        self.assertFalse(switch(False).json["enabled"])
        self.assertEqual(admin.get(ROOT.rstrip("/")).status_code, 404)
        self.send(self.owner, "report-feed", status=403)
        self.write(self.owner, item, 1, 403)
        self.login("123455", 403)
        self.assertTrue(switch(True).json["enabled"])
        self.assertEqual(admin.get(ROOT.rstrip("/")).status_code, 200)
        self.assertEqual(self.send(self.owner, "report-feed")["entries"], original["entries"])

    def test_revoke_reset_permissions(self):
        self.assertFalse(self.send(self.old, "report-feed")["role"])
        self.assertNotEqual(self.send(self.owner, "report-feed")["role"], "Super Admin")
        self.login("111113", 403)
        self.manage("Reset code", 400, code="123455")
        m = self.login("345677")
        self.send(m, "activity-authorize", {"password": "dummy secret"}, 403)
        for path in ["cashbook-access", "cashbook-activity"]:
            self.send(m, path, status=403)
        self.send(m, "cashbook-activity/delete", {}, 403)
        item = {"id": db.ident(), "kind": "Member", "label": "A"}
        self.write(m, item)
        self.write(m, {**item, "label": "B"}, 1, 403)
        self.write(m, item, 1, 403, "delete")
        self.manage("Permissions", rights=["edit"])
        self.write(m, item, 1, 403)
        m = self.login("345677")
        self.write(m, {**item, "label": "B"}, 1)
        self.manage("Force logout")
        self.assertFalse(self.send(m, "report-feed")["role"])
        m = self.login("345677")
        self.manage("Reset code", code="444445")
        self.write(m, item, 2, 403)
        self.login("345677", 403)
        m = self.login("444445")
        self.manage("Disable")
        self.write(m, item, 2, 403)
        self.login("444445", 403)
        self.manage("Enable")
        self.assertFalse(self.send(m, "report-feed")["role"])
        self.assertEqual(sum(s["changes"] for s in self.review()["sessions"]), 2)
        self.assertNotIn("Moderator", str(self.send(self.old, "report-feed")))

    def test_alerts_immutable_and_restore(self):
        for _ in range(3):
            self.login("000001", 403)
        for i in range(2):
            row = {
                "id": db.ident(),
                "date": "2026-12-20",
                "label": "Test",
                "kind": "Donation",
                "amount": 10000,
                "method": "Cash",
            }
            v = self.write(self.owner, row)["revision"]
            row["amount"] = 15000
            self.write(self.owner, row, v)
            self.write(self.owner, row, v + 1, op="delete")
        event = next(e for e in self.review()["events"] if e.get("version") == 6)
        self.send(self.owner, "cashbook-activity/delete", {"activityId": event["id"]})
        self.write(self.owner, {"id": row["id"]}, 6, op="restore", backup=event["id"])
        audit = self.review()
        self.assertTrue(
            {
                "Repeated failed codes",
                "Multiple deletions",
                "New device",
                "Activity hidden",
                "Amount changed",
            }
            <= {e.get("alert") for e in audit["events"]}
        )
        self.assertIn(event, audit["events"])
        self.assertEqual(audit["sessions"][0]["changes"], 7)
        for value in [
            "scrypt:",
            "dummy secret",
            "000001",
            self.owner[1]["X-Jalsa-Sync"],
        ]:
            self.assertNotIn(value, str(audit))
        with self.assertRaises(DBAPIError), db.transaction(self.engine, True) as c:
            c.execute(db.audit.delete().filter_by(event=ps.EVENT))

    def test_personal_sync_expires_after_one_hour(self):
        start = int(ps.time.time())
        with patch("jalsa.web.time.time", return_value=start):
            moderator = self.login("345677")
            session = next(s for s in self.review()["sessions"] if s["uid"] == self.uid)
            self.assertEqual(session["expires"], start + 3600)
        with patch("jalsa.web.time.time", return_value=start + 3599):
            self.assertTrue(self.send(moderator, "report-feed")["personal"])
            self.send(self.owner, "cashbook-access", status=403)
        with patch("jalsa.web.time.time", return_value=start + 3600):
            self.assertFalse(self.send(moderator, "report-feed")["role"])
            self.write(
                moderator,
                {"id": db.ident(), "kind": "Member", "label": "A"},
                status=403,
            )

    def test_logout_expiry_single(self):
        client = self.login("345677")
        self.send(client, "report-authorize", {})
        rid = db.ident()
        m = self.login("345677", publishId=rid)
        item = {"id": db.ident(), "kind": "Member", "label": "B"}
        self.write(m, item, status=403)
        self.write(m, item, requestId=rid)
        self.write(m, item, status=403, requestId=rid)
        m = self.login("345677")
        with (
            patch("jalsa.personal_sync.time.time", return_value=20000000000),
            db.transaction(self.engine) as c,
        ):
            states = {s["status"] for s in ps.review(c)["sessions"]}
            self.assertTrue({"Expired", "Signed out", "Published once"} <= states)

    def test_waiver_and_refund_are_separate(self):
        from jalsa import sync

        with db.transaction(self.engine, True) as c:
            sync.guard(c, "committee", "111112", "111114")
        self.manage("Permissions", rights=["waive", "refund"])
        m = self.login("345677")
        member = db.ident()
        payment = {
            "id": db.ident(),
            "kind": "Membership",
            "newMember": member,
            "label": "Demo",
            "amount": 90000,
            "date": "2026-12-20",
            "method": "Cash",
        }
        rev = self.write(self.owner, payment)["revision"]
        change = {
            "op": "waive",
            "item": {"id": member},
            "version": 1,
            "revision": rev,
            "pending": 10000,
            "requestId": db.ident(),
        }
        self.send(m, "report-sync", {"change": change, "password": "wrong"}, 403)
        self.send(m, "report-sync", {"change": change, "password": "dummy secret"})
        self.send(m, "cashbook-access", status=403)
        donation = {
            "id": db.ident(),
            "kind": "Donation",
            "amount": 40000,
            "date": "2026-12-20",
            "method": "Cash",
            "label": "Demo",
        }
        v = self.write(self.owner, donation)["revision"]
        donation["amount"] = 35000
        self.write(m, {**donation, "label": "Changed"}, v, 400, reason="Refund")
        self.write(m, donation, v, reason="Refund")
        events = [e for e in self.review()["events"] if e["uid"] == self.uid]
        self.assertTrue(
            {"Fee waived", "Failed password", "Amount changed"}
            <= {e.get("alert") for e in events}
        )
        self.assertTrue(
            any(e.get("memberLabel") == "Demo" for e in self.review()["events"])
        )

    def test_pending_shortcuts_allow_partial_payment_but_reject_stale_balance(self):
        base = {"date": "2026-12-20", "method": "Cash", "label": "Same name"}
        member, pledge = db.ident(), db.ident()
        self.write(
            self.owner,
            {
                **base,
                "kind": "Membership",
                "id": db.ident(),
                "newMember": member,
                "amount": 60000,
            },
        )
        self.write(
            self.owner,
            {
                **base,
                "kind": "Donation",
                "id": pledge,
                "pledge": 50000,
                "amount": 10000,
            },
        )
        for target in [
            {"kind": "Membership", "member": member},
            {"kind": "Donation", "pledgeId": pledge},
        ]:

            def pay(amount, pending, status=200, target=target):
                return self.write(
                    self.owner,
                    {**base, **target, "id": db.ident(), "amount": amount},
                    expectedPending=pending,
                    status=status,
                )

            pay(10000, 40000)
            pay(5000, 40000, 409)
            pay(30001, 30000, 409)
            pay(30000, 30000)
            pay(1, 1, 409)
        self.assertEqual(self.send(self.owner, "report-feed")["revision"], 7)
