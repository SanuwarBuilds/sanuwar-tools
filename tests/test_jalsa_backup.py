import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from cryptography.fernet import Fernet, InvalidToken

from jalsa.backup import backup, restore
from jalsa.public_backup import URL, capture, verify, validate


class RecoveryTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.directory = Path(folder.name)
        self.key = Fernet.generate_key()

    @patch("jalsa.public_backup.requests.Session.get")
    def test_public_snapshot_is_read_only_and_never_overwrites(self, get):
        report = dict(role="", revision=7, entries=[
            dict(id="a", kind="Member"),
            dict(id="b", kind="Membership", amount=120000),
            dict(id="c", kind="Donation", amount=2000, pledge=3000),
            dict(id="d", kind="Expense", amount=10000),
            dict(id="e", kind="Income", amount=7000),
        ])
        get.return_value.status_code = 200
        get.return_value.json.return_value = report
        first = capture(self.directory, self.key)
        get.assert_called_once_with(URL, timeout=(10, 45), allow_redirects=False)
        self.assertEqual(verify(first, self.key), report)
        self.assertEqual(validate(report), (5, 122000, 10000, 112000))
        self.assertEqual(first.stat().st_mode & 0o777, 0o600)
        self.assertNotIn(b"Membership", first.read_bytes())
        second = capture(self.directory, self.key)
        self.assertNotEqual(first, second)
        with self.assertRaises(InvalidToken):
            verify(first, Fernet.generate_key())
        second.write_bytes(second.read_bytes()[:50])
        with self.assertRaises(InvalidToken):
            verify(second, self.key)
        get.return_value.json.return_value = dict(report, entries=[])
        with self.assertRaises(ValueError):
            capture(self.directory, self.key)
        self.assertEqual(verify(first, self.key), report)
        self.assertEqual(len(list(self.directory.iterdir())), 2)

    def test_missing_source_and_corrupt_backup_cannot_create_db(self):
        db = self.directory / "missing.sqlite"
        url = "sqlite:///" + str(db)
        with self.assertRaises(FileNotFoundError):
            backup(url, self.directory, self.key)
        corrupt = self.directory / "corrupt.enc"
        corrupt.write_bytes(b"truncated")
        with self.assertRaises(InvalidToken):
            restore(corrupt, url, self.key)
        self.assertFalse(db.exists())

    @patch("jalsa.backup.subprocess.run")
    @patch("jalsa.backup.subprocess.check_output")
    def test_postgres_must_be_isolated_and_empty(self, check, run):
        path = self.directory / "test.enc"
        path.write_bytes(Fernet(self.key).encrypt(b"Pfixture"))
        url = "postgresql://drill@localhost/"
        with self.assertRaises(ValueError):
            restore(path, url + "production", self.key)
        check.assert_not_called()
        for output in (b"jalsa_restore_test|t", b"other|f", b""):
            check.return_value = output
            with self.assertRaises(ValueError):
                restore(path, url + "jalsa_restore_test", self.key)
        run.assert_not_called()
