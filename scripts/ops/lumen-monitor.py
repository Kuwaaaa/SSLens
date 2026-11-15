#!/usr/bin/env python3
"""Host-local checks, with bounded state and journal warnings. No outbound notifications."""
import datetime as dt
import json
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import time
import urllib.request


def run():
    findings = []
    metrics = {}

    def check(name, action):
        try:
            action()
        except Exception as error:
            findings.append(f'{name}: {type(error).__name__}')

    usage = shutil.disk_usage('/')
    # Match df: ext4 reserved blocks are unavailable to the application.
    metrics['diskUsedPercent'] = round(100 * usage.used / (usage.used + usage.free), 1)
    metrics['diskFreeGiB'] = round(usage.free / 2**30, 2)
    if metrics['diskUsedPercent'] >= 85:
        findings.append('Root disk >=85% used')
    memory = {k: int(v.split()[0]) for k, v in (line.split(':', 1) for line in Path('/proc/meminfo').read_text().splitlines())}
    metrics['memoryAvailableMiB'] = memory['MemAvailable'] // 1024
    metrics['swapUsedMiB'] = (memory['SwapTotal'] - memory['SwapFree']) // 1024
    if metrics['memoryAvailableMiB'] < 256:
        findings.append('Available memory <256 MiB')
    metrics['load5'] = os.getloadavg()[1]
    if metrics['load5'] > (os.cpu_count() or 1):
        findings.append('5-minute load exceeds CPU count')

    def health():
        with urllib.request.urlopen('http://127.0.0.1:3000/api/health', timeout=5) as response:
            if json.load(response).get('ok') is not True:
                raise RuntimeError('Unhealthy application')
    check('HTTP health', health)

    def database():
        with sqlite3.connect('file:/opt/lumen/data/lumen.db?mode=ro', uri=True, timeout=2) as connection:
            if connection.execute('PRAGMA quick_check').fetchall() != [('ok',)]:
                raise RuntimeError('Database integrity failed')
    check('SQLite quick_check', database)

    def backup():
        latest = Path('/opt/lumen/backups/scheduled/latest.tar.gz')
        metrics['backupAgeMinutes'] = round((time.time() - latest.stat().st_mtime) / 60, 1)
        status = json.loads(latest.with_name('last-check.json').read_text())
        checked = dt.datetime.strptime(status['checkedAt'], '%Y%m%dT%H%M%S%fZ').replace(tzinfo=dt.timezone.utc)
        metrics['backupCheckAgeMinutes'] = round((time.time() - checked.timestamp()) / 60, 1)
        metrics['backupCheckResult'] = status['result']
        if status['result'] not in ('created', 'unchanged') or status['archive'] != latest.readlink().name:
            raise RuntimeError('Backup check does not match current archive')
        if metrics['backupCheckAgeMinutes'] > 120:
            raise RuntimeError('Backup change check older than two hours')
    check('Scheduled backup', backup)

    def containers():
        result = subprocess.run(['docker', 'inspect', 'lumen-server', 'napcat', 'astrbot'], capture_output=True, text=True, check=True, timeout=10)
        metrics['containers'] = {}
        for container in json.loads(result.stdout):
            state = container['State']
            name = container['Name'].lstrip('/')
            metrics['containers'][name] = {'status': state['Status'], 'health': state.get('Health', {}).get('Status'), 'oomKilled': state['OOMKilled'], 'restarts': container['RestartCount']}
            if not state['Running'] or state['OOMKilled'] or state.get('Health', {}).get('Status', 'healthy') != 'healthy':
                findings.append(f'{name}: not healthy')
    check('Containers', containers)

    def certificate():
        result = subprocess.run(['openssl', 'x509', '-checkend', str(30 * 86400), '-noout', '-in', '/etc/letsencrypt/live/kuwaaa3984.cloud/fullchain.pem'], capture_output=True, timeout=5)
        if result.returncode:
            raise RuntimeError('Certificate expires within 30 days')
    check('Certificate expiry', certificate)

    def oom():
        result = subprocess.run(['journalctl', '-k', '--since', '10 minutes ago', '--no-pager', '-q'], capture_output=True, text=True, check=True, timeout=10)
        if 'Out of memory: Killed process' in result.stdout:
            findings.append('Kernel OOM within last 10 minutes')
    check('Kernel OOM', oom)

    state = {'checkedAt': dt.datetime.now(dt.timezone.utc).isoformat(), 'ok': not findings, 'findings': findings, 'metrics': metrics}
    directory = Path('/var/lib/lumen-ops')
    directory.mkdir(mode=0o700, exist_ok=True)
    temporary = directory / '.health.json.tmp'
    temporary.write_text(json.dumps(state, indent=2) + '\n')
    os.replace(temporary, directory / 'health.json')
    print(json.dumps(state))
    return 1 if findings else 0


if __name__ == '__main__':
    raise SystemExit(run())
