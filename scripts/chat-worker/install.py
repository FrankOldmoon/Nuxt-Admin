"""Install the SMS per-turn worker from this release on the school systemd host."""
from pathlib import Path
import os
import shutil
import subprocess

source = Path(__file__).resolve().parents[2]
jail = Path('/var/lib/sms-chat-root')
jail.mkdir(mode=0o755, exist_ok=True)
for directory in ('usr/bin', 'usr/lib', 'lib64', 'app/scripts/chat-worker', 'app/server/core'):
    (jail / directory).mkdir(parents=True, exist_ok=True)
(jail / 'usr/bin/node').touch(exist_ok=True)
if not (jail / 'lib').exists() and not (jail / 'lib').is_symlink():
    (jail / 'lib').symlink_to('usr/lib')
for relative in ('scripts/chat-worker/worker.ts', 'server/core/agent.ts', 'server/core/capability.ts', 'server/core/chatWire.ts'):
    dest = jail / 'app' / relative
    temporary = dest.with_suffix('.tmp')
    shutil.copyfile(source / relative, temporary)
    os.chmod(temporary, 0o644)
    os.replace(temporary, dest)
(jail / 'app/package.json').write_text('{"type":"module"}\n')
for unit in ('sms-chat-worker.socket', 'sms-chat-worker@.service'):
    shutil.copyfile(source / 'scripts/chat-worker' / unit, Path('/etc/systemd/system') / unit)
subprocess.run(['systemctl', 'daemon-reload'], check=True)
subprocess.run(['systemctl', 'enable', '--now', 'sms-chat-worker.socket'], check=True)

