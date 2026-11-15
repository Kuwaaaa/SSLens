#!/usr/bin/env bash
# Run on the VPS after reviewing changes. Upload this directory together.
set -euo pipefail
umask 077
source_dir=$(cd -- "$(dirname -- "$0")" && pwd)
install -d -m 700 /usr/local/lib/lumen-ops /var/lib/lumen-ops
install -m 700 "$source_dir/lumen-backup.py" "$source_dir/lumen-monitor.py" /usr/local/lib/lumen-ops/
cat > /etc/systemd/system/lumen-backup.service <<'EOF'
[Unit]
Description=WAL-safe lumen database and signing-key backup
[Service]
Type=oneshot
UMask=0077
ExecStart=/usr/bin/flock -n /run/lumen-backup.lock /usr/bin/python3 /usr/local/lib/lumen-ops/lumen-backup.py
TimeoutStartSec=5min
Nice=10
IOSchedulingClass=idle
MemoryMax=128M
EOF
cat > /etc/systemd/system/lumen-backup.timer <<'EOF'
[Unit]
Description=Hourly lumen change check (archive only on change)
[Timer]
OnCalendar=hourly
RandomizedDelaySec=60
Persistent=true
[Install]
WantedBy=timers.target
EOF
cat > /etc/systemd/system/lumen-monitor.service <<'EOF'
[Unit]
Description=lumen host health checks (journal and local JSON)
After=docker.service
[Service]
Type=oneshot
UMask=0077
ExecStart=/usr/bin/python3 /usr/local/lib/lumen-ops/lumen-monitor.py
TimeoutStartSec=60
MemoryMax=128M
EOF
cat > /etc/systemd/system/lumen-monitor.timer <<'EOF'
[Unit]
Description=Check lumen host health every five minutes
[Timer]
OnBootSec=2min
OnUnitActiveSec=5min
[Install]
WantedBy=timers.target
EOF
# Copy-truncate avoids changing proxy configuration or signaling unrelated workers.
cat > /etc/logrotate.d/lumen-openresty <<'EOF'
/usr/local/openresty/nginx/logs/*.log {
    daily
    maxsize 20M
    rotate 7
    missingok
    notifempty
    compress
    delaycompress
    copytruncate
}
EOF
systemd-analyze verify /etc/systemd/system/lumen-{backup,monitor}.{service,timer}
logrotate --debug /etc/logrotate.d/lumen-openresty
systemctl daemon-reload
systemctl start lumen-backup.service
systemctl enable --now lumen-backup.timer lumen-monitor.timer
systemctl start lumen-monitor.service
