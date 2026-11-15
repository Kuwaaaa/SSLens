#!/usr/bin/env python3
"""Check hourly; archive only changed recovery content, retaining 168 versions."""
import datetime as dt
from contextlib import closing
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import tarfile
import tempfile


def database_digest(database):
    """Logical state ignores WAL/checkpoints and operational status probe writes."""
    digest = hashlib.sha256()
    for statement in database.iterdump():
        if statement.startswith(('CREATE TABLE lumen_healthcheck ', 'CREATE TABLE "lumen_healthcheck" ', 'INSERT INTO "lumen_healthcheck" ')):
            continue
        digest.update(statement.encode('utf-8'))
        digest.update(b'\n')
    return digest.hexdigest()


def content_fingerprint(stage, release):
    with closing(sqlite3.connect(stage / 'data/lumen.db')) as connection:
        database_hash = database_digest(connection)
    files = {p.relative_to(stage).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
             for folder in ('keys', 'config') for p in (stage / folder).rglob('*') if p.is_file()}
    return hashlib.sha256(json.dumps({'database': database_hash, 'files': files, 'release': release}, sort_keys=True).encode()).hexdigest()


def previous_fingerprint(destination, stage):
    latest = destination / 'latest.tar.gz'
    if not latest.exists():
        return None
    # Read the prior archive as the source of truth; never trust a stale sidecar.
    with tarfile.open(latest) as bundle:
        manifest = json.load(bundle.extractfile('manifest.json'))
        with tempfile.TemporaryDirectory(prefix='.previous-', dir=stage) as scratch:
            previous = Path(scratch)
            for name, expected in manifest['sha256'].items():
                relative = Path(name)
                if relative.is_absolute() or '..' in relative.parts or relative.parts[0] not in ('data', 'keys', 'config'):
                    raise RuntimeError('Invalid archive manifest path')
                data = bundle.extractfile(name).read()
                if hashlib.sha256(data).hexdigest() != expected:
                    raise RuntimeError('Previous archive checksum mismatch')
                target = previous / relative
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(data)
            return content_fingerprint(previous, manifest['release'])


def record_check(destination, stamp, archive, result):
    temporary = destination / '.last-check.tmp'
    temporary.write_text(json.dumps({'checkedAt': stamp, 'archive': archive, 'result': result}) + '\n')
    os.replace(temporary, destination / 'last-check.json')


def create_backup(root=Path('/opt/lumen'), compose=Path('/root/dockerServers/lumen-server')):
    os.umask(0o077)
    destination = root / 'backups/scheduled'
    destination.mkdir(parents=True, exist_ok=True, mode=0o700)
    stamp = dt.datetime.now(dt.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    name = f'lumen-{stamp}.tar.gz'
    with tempfile.TemporaryDirectory(prefix='.pending-', dir=destination) as scratch:
        stage = Path(scratch)
        database = stage / 'data/lumen.db'
        database.parent.mkdir()
        with closing(sqlite3.connect((root / 'data/lumen.db').resolve().as_uri() + '?mode=ro', uri=True)) as source:
            with closing(sqlite3.connect(database)) as snapshot:
                source.backup(snapshot, pages=128, sleep=0.05)
                if snapshot.execute('PRAGMA quick_check').fetchall() != [('ok',)]:
                    raise RuntimeError('Snapshot integrity check failed')
        keys = root / 'keys/keys.json'
        parsed = json.loads(keys.read_text())
        if not parsed.get('privateJwk') or not parsed.get('publicJwk'):
            raise RuntimeError('Signing keys are incomplete')
        (stage / 'keys').mkdir()
        shutil.copy2(keys, stage / 'keys/keys.json')
        (stage / 'config').mkdir()
        for filename in ('docker-compose.yml', 'compose.ops.yml', '.env'):
            if (compose / filename).is_file():
                shutil.copy2(compose / filename, stage / 'config' / filename)
        release = str((root / 'current').resolve())
        fingerprint = content_fingerprint(stage, release)
        if fingerprint == previous_fingerprint(destination, stage):
            previous_name = (destination / 'latest.tar.gz').readlink().name
            record_check(destination, stamp, previous_name, 'unchanged')
            print(json.dumps({'skipped': True, 'reason': 'unchanged', 'backup': previous_name}))
            return
        files = [p for p in stage.rglob('*') if p.is_file()]
        manifest = {
            'createdAt': stamp,
            'release': release,
            'contentFingerprint': fingerprint,
            'sqliteQuickCheck': 'ok',
            'sha256': {p.relative_to(stage).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest() for p in files},
        }
        (stage / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
        archive = destination / ('.' + name + '.partial')
        try:
            with tarfile.open(archive, 'w:gz') as bundle:
                for entry in sorted(stage.iterdir()):
                    bundle.add(entry, arcname=entry.name)
            os.replace(archive, destination / name)
        finally:
            archive.unlink(missing_ok=True)
    pointer = destination / '.latest.tmp'
    pointer.unlink(missing_ok=True)
    pointer.symlink_to(name)
    os.replace(pointer, destination / 'latest.tar.gz')
    record_check(destination, stamp, name, 'created')
    archives = sorted(p for p in destination.iterdir() if re.fullmatch(r'lumen-\d{8}T\d{12}Z\.tar\.gz', p.name))
    for expired in archives[:-168]:
        expired.unlink()
    print(json.dumps({'backup': name, 'sqliteQuickCheck': 'ok'}))


if __name__ == '__main__':
    create_backup()
