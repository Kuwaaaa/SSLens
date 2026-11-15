import contextlib
import hashlib
import io
import importlib.util
import json
import os
from pathlib import Path
import sqlite3
import tarfile
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('lumen_backup', Path(__file__).with_name('lumen-backup.py'))
backup_module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(backup_module)
create_backup = backup_module.create_backup


class BackupTests(unittest.TestCase):
    def setUp(self):
        self.scratch = tempfile.TemporaryDirectory()
        self.addCleanup(self.scratch.cleanup)
        self.root = Path(self.scratch.name)
        (self.root / 'data').mkdir()
        (self.root / 'keys').mkdir()
        (self.root / 'compose').mkdir()
        (self.root / 'keys/keys.json').write_text(json.dumps({'privateJwk': {'kty': 'OKP'}, 'publicJwk': {'kty': 'OKP'}}))
        self.database = sqlite3.connect(self.root / 'data/lumen.db')
        self.addCleanup(self.database.close)
        self.database.execute('PRAGMA journal_mode=WAL')
        self.database.execute('CREATE TABLE lenses(id TEXT)')
        self.database.execute("INSERT INTO lenses VALUES ('uncheckpointed')")
        self.database.commit()

    def backup(self):
        with contextlib.redirect_stdout(io.StringIO()):
            create_backup(self.root, self.root / 'compose')
        return self.root / 'backups/scheduled/latest.tar.gz'

    def test_snapshot_contains_live_wal_rows_and_verified_keys(self):
        archive = self.backup()
        with tarfile.open(archive) as bundle:
            manifest = json.load(bundle.extractfile('manifest.json'))
            for name, digest in manifest['sha256'].items():
                self.assertEqual(hashlib.sha256(bundle.extractfile(name).read()).hexdigest(), digest)
            restored = self.root / 'restored.db'
            restored.write_bytes(bundle.extractfile('data/lumen.db').read())
        with contextlib.closing(sqlite3.connect(restored)) as database:
            self.assertEqual(database.execute('SELECT id FROM lenses').fetchall(), [('uncheckpointed',)])
        if os.name == 'posix':
            self.assertEqual(archive.resolve().stat().st_mode & 0o077, 0)

    def test_failed_backup_keeps_previous_recovery_point(self):
        archive = self.backup()
        previous = archive.resolve()
        (self.root / 'keys/keys.json').write_text('{}')
        with self.assertRaises(RuntimeError):
            self.backup()
        self.assertEqual(archive.resolve(), previous)
        self.assertEqual(len(list(archive.parent.glob('lumen-*.tar.gz'))), 1)

    def test_retention_only_removes_owned_completed_archives(self):
        self.backup()
        directory = self.root / 'backups/scheduled'
        for i in range(170):
            (directory / f'lumen-20000101T{i:012d}Z.tar.gz').touch()
        unrelated = directory / 'manual-recovery.tar.gz'
        unrelated.touch()
        self.database.execute("INSERT INTO lenses VALUES ('changed')")
        self.database.commit()
        self.backup()
        self.assertTrue(unrelated.exists())
        self.assertEqual(len(list(directory.glob('lumen-*.tar.gz'))), 168)

    def test_unchanged_content_and_checkpoint_do_not_create_archives(self):
        archive = self.backup()
        previous = archive.resolve()
        self.database.execute('PRAGMA wal_checkpoint(TRUNCATE)')
        self.backup()
        self.assertEqual(archive.resolve(), previous)
        self.assertEqual(json.loads((archive.parent / 'last-check.json').read_text())['result'], 'unchanged')
        self.assertEqual(len(list(archive.parent.glob('lumen-*.tar.gz'))), 1)

    def test_operational_probe_writes_are_ignored_but_business_changes_are_backed_up(self):
        archive = self.backup()
        previous = archive.resolve()
        self.database.execute('CREATE TABLE lumen_healthcheck (id INTEGER PRIMARY KEY, revision INTEGER)')
        self.database.execute('INSERT INTO lumen_healthcheck VALUES (1, 1)')
        self.database.commit()
        self.backup()
        self.assertEqual(archive.resolve(), previous)
        self.database.execute('UPDATE lumen_healthcheck SET revision = 2')
        self.database.commit()
        self.backup()
        self.assertEqual(archive.resolve(), previous)
        self.database.execute("INSERT INTO lenses VALUES ('delta')")
        self.database.commit()
        self.backup()
        self.assertNotEqual(archive.resolve(), previous)
        self.assertEqual(len(list(archive.parent.glob('lumen-*.tar.gz'))), 2)

    def test_configuration_keys_and_release_changes_create_archives(self):
        archive = self.backup()
        previous = archive.resolve()
        (self.root / 'compose/docker-compose.yml').write_text('services: {}')
        self.backup()
        self.assertNotEqual(archive.resolve(), previous)
        previous = archive.resolve()
        (self.root / 'keys/keys.json').write_text(json.dumps({'privateJwk': {'kty': 'changed'}, 'publicJwk': {'kty': 'changed'}}))
        self.backup()
        self.assertNotEqual(archive.resolve(), previous)
        previous = archive.resolve()
        (self.root / 'current').symlink_to(self.root / 'next-release', target_is_directory=True)
        self.backup()
        self.assertNotEqual(archive.resolve(), previous)


if __name__ == '__main__':
    unittest.main()
