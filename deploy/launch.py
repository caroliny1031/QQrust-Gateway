import json
import os
from pathlib import Path
import sys
from urllib.parse import urlsplit


def main():
    port = int(sys.argv[1])
    if port not in (3001, 13011):
        raise ValueError
    cfg = json.loads((Path(os.environ['CREDENTIALS_DIRECTORY']) / 'onebot.json').read_text())
    upstream = urlsplit(cfg['url'])
    if (upstream.scheme != 'ws' or upstream.hostname != '127.0.0.1'
            or not upstream.port or upstream.path not in ('', '/') or upstream.query
            or upstream.fragment or upstream.username is not None):
        raise ValueError
    token = cfg['token']
    if not isinstance(token, str) or not token or any(not 33 <= ord(c) <= 126 for c in token):
        raise ValueError
    relay = '/opt/snowluma-onebot-rust/snowluma-onebot-relay'
    os.execve(relay, [relay, f'127.0.0.1:{port}', f'127.0.0.1:{upstream.port}'],
              {'SNOWLUMA_UPSTREAM_TOKEN': token})


try:
    main()
except (OSError, ValueError, KeyError, IndexError, TypeError):
    sys.exit('SnowLuma relay startup configuration is invalid')
