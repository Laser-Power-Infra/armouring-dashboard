r"""
Start the LPI document map LAN service (stdlib only, port 8742 by default).

  python -I serve.py [--config <folder with service_config.json>] [--host 127.0.0.1] [--port 8742]

Settings: config\service_config.json (db path, data folder, allowed networks, ai_enabled = false).
"""
import argparse
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from lpimap.web import serve  # noqa: E402

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", default=os.path.join(HERE, "config"))
    ap.add_argument("--host")
    ap.add_argument("--port", type=int)
    a = ap.parse_args()
    serve(a.config, a.host, a.port)
