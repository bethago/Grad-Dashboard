import functools
import http.server
import json
import socketserver
import webbrowser
from pathlib import Path
from typing import Any, Dict, Optional
from urllib.parse import urlsplit

from .dashboard_state import DEFAULT_STATE_RELATIVE, StateStore, now_iso

DEFAULT_WEB_ROOT = Path("web")
DEFAULT_DASHBOARD_HTML = "dashboard.html"


class _ThreadingTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


class DashboardRequestHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args: Any, store: StateStore, **kwargs: Any) -> None:
        self.store = store
        super().__init__(*args, **kwargs)

    def log_message(self, format: str, *args: Any) -> None:
        del format, args
        return

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def _send_json(self, status_code: int, payload: Dict[str, Any]) -> None:
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _read_json(self, max_bytes: int = 3 * 1024 * 1024) -> Dict[str, Any]:
        length_text = self.headers.get("Content-Length")
        if not length_text:
            raise ValueError("Missing Content-Length")
        length = int(length_text)
        if length < 0 or length > max_bytes:
            raise ValueError("Invalid payload size")
        body = self.rfile.read(length)
        parsed = json.loads(body.decode("utf-8"))
        if not isinstance(parsed, dict):
            raise ValueError("JSON body must be an object")
        return parsed

    def do_GET(self) -> None:  # noqa: N802
        path = urlsplit(self.path).path
        if path == "/api/health":
            self._send_json(200, {"ok": True, "time": now_iso()})
            return
        if path == "/api/state":
            try:
                state = self.store.get()
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": f"Failed to load state: {exc}"})
                return
            self._send_json(200, state)
            return
        if path == "/":
            self.path = f"/{DEFAULT_DASHBOARD_HTML}"
        super().do_GET()

    def do_POST(self) -> None:  # noqa: N802
        path = urlsplit(self.path).path
        if path != "/api/state":
            self._send_json(404, {"ok": False, "error": "Not Found"})
            return
        try:
            raw = self._read_json()
            result = self.store.save(raw)
            state = result["state"]
            unchanged = bool(result["unchanged"])
        except ValueError as exc:
            self._send_json(400, {"ok": False, "error": str(exc)})
            return
        except Exception as exc:
            self._send_json(500, {"ok": False, "error": f"Failed to save state: {exc}"})
            return

        self._send_json(
            200,
            {
                "ok": True,
                "saved_at": now_iso(),
                "course_count": len(state.get("courses", [])),
                "unchanged": unchanged,
            },
        )


def _ensure_runtime_dirs(workspace: Path) -> Dict[str, Path]:
    dirs = {
        "workspace": workspace,
    }
    for p in dirs.values():
        p.mkdir(parents=True, exist_ok=True)
    return dirs


def _display_url_host(bind_host: str) -> str:
    host = bind_host.strip()
    if host in {"0.0.0.0", "::", ""}:
        return "127.0.0.1"
    return host


def serve_dashboard(
    workspace: Path,
    port: int,
    max_port_tries: int,
    host: str,
    open_browser: bool,
) -> None:
    web_root = DEFAULT_WEB_ROOT
    dashboard_file = web_root / DEFAULT_DASHBOARD_HTML
    if not dashboard_file.exists():
        raise RuntimeError(f"Dashboard file not found: {dashboard_file}")

    dirs = _ensure_runtime_dirs(workspace)
    state_path = dirs["workspace"] / DEFAULT_STATE_RELATIVE
    store = StateStore(state_path)
    store.load()

    print(f"[INFO] State file: {state_path}")

    handler = functools.partial(DashboardRequestHandler, directory=str(web_root), store=store)
    tries = max(1, int(max_port_tries))
    base_port = int(port)
    bind_host = host.strip() or "127.0.0.1"
    display_host = _display_url_host(bind_host)
    last_error: Optional[Exception] = None

    for candidate_port in range(base_port, base_port + tries):
        try:
            with _ThreadingTCPServer((bind_host, candidate_port), handler) as httpd:
                url = f"http://{display_host}:{candidate_port}/{DEFAULT_DASHBOARD_HTML}"
                if candidate_port != base_port:
                    print(f"[WARN] Port {base_port} is busy. Falling back to {candidate_port}.")
                print(f"[INFO] Serving: {url}")

                if open_browser:
                    try:
                        opened = webbrowser.open(url)
                        if not opened:
                            print(f"[WARN] Browser auto-open did not succeed. Open manually: {url}")
                    except Exception:
                        print(f"[WARN] Failed to auto-open browser. Open manually: {url}")

                try:
                    httpd.serve_forever()
                except KeyboardInterrupt:
                    print("\n[INFO] Server stopped.")
                return
        except OSError as exc:
            last_error = exc
            continue

    raise RuntimeError(
        f"Failed to bind local server on ports {base_port}-{base_port + tries - 1}. Last error: {last_error}"
    )


def purge_workspace(workspace: Path) -> None:
    if not workspace.exists():
        return
    target = workspace / DEFAULT_STATE_RELATIVE
    if target.is_file():
        target.unlink()
