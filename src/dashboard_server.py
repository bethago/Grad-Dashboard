import argparse
import sys
from pathlib import Path
from typing import List, Optional

from .dashboard_http import purge_workspace, serve_dashboard

DEFAULT_WORKSPACE = Path("private")
DEFAULT_PORT = 8787
DEFAULT_MAX_PORT_TRIES = 20
DEFAULT_HOST = "127.0.0.1"


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(prog="dashboard-server", add_help=True)
    parser.add_argument("--workspace", type=str, default=str(DEFAULT_WORKSPACE))
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("--max-port-tries", type=int, default=DEFAULT_MAX_PORT_TRIES)
    parser.add_argument("--host", type=str, default=DEFAULT_HOST)
    parser.add_argument("--no-browser", action="store_true", help="Disable browser auto-open")
    parser.add_argument("--purge", action="store_true", help="Delete generated runtime files and exit")
    args = parser.parse_args(argv)

    try:
        workspace = Path(args.workspace)
        if args.purge:
            purge_workspace(workspace)
            print("[INFO] Purge complete.")
            return 0

        serve_dashboard(
            workspace=workspace,
            port=int(args.port),
            max_port_tries=int(args.max_port_tries),
            host=str(args.host),
            open_browser=not bool(args.no_browser),
        )
        return 0
    except KeyboardInterrupt:
        print("[WARN] Interrupted by user (Ctrl+C).")
        return 130
    except Exception as exc:
        print(f"[ERROR] {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
