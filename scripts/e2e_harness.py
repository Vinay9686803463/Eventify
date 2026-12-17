#!/usr/bin/env python3
"""Run the browser suites against independent clones of a private migrated DB."""

import argparse
import json
import os
import secrets
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import URLError
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"
PYTHON = sys.executable
SUITES = {
    "browser-smoke": ["browser-smoke.mjs"],
    "authenticated": ["authenticated.spec.mjs"],
    "email": ["email.spec.mjs"],
    "responsive": ["responsive-axe.mjs"],
    "scanner": ["responsive-axe.mjs", "--scanner"],
    "interactions": ["ui-accessibility.mjs", "--interactions"],
    "ui-light": ["ui-accessibility.mjs"],
    "ui-dark": ["ui-accessibility.mjs"],
    "affected": ["ui-accessibility.mjs", "--affected"],
    "axe": ["axe-check.mjs"],
    "workflows": ["workflows.mjs"],
    "performance": ["performance.mjs"],
}


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


class Preview(SimpleHTTPRequestHandler):
    headers_config = json.loads((FRONTEND / "vercel.json").read_text()).get(
        "headers", []
    )

    def do_GET(self):
        if not Path(self.translate_path(self.path)).is_file():
            self.path = "/index.html"
        super().do_GET()

    def end_headers(self):
        for rule in self.headers_config:
            if rule["source"] == "/(.*)":
                for header in rule["headers"]:
                    self.send_header(header["key"], header["value"])
        super().end_headers()

    def log_message(self, *_args):
        # Never log private reset links.
        return


def wait_http(url, proc=None):
    deadline = time.monotonic() + 45
    while time.monotonic() < deadline:
        if proc is not None and proc.poll() is not None:
            raise RuntimeError("Server exited before readiness; see API log")
        try:
            with urlopen(url, timeout=2) as response:
                if response.status == 200:
                    return
        except (URLError, TimeoutError):
            time.sleep(0.15)
    raise RuntimeError(f"Timed out waiting for {url}")


@contextmanager
def postgres(tmp):
    pg = Path(subprocess.check_output(["pg_config", "--bindir"], text=True).strip())
    data = tmp / "data"
    port = str(free_port())
    subprocess.run(
        [
            pg / "initdb",
            "-D",
            data,
            "-A",
            "trust",
            "-U",
            "postgres",
            "--no-locale",
            "-E",
            "UTF8",
        ],
        check=True,
        stdout=subprocess.DEVNULL,
    )
    with (data / "postgresql.conf").open("a") as config:
        config.write(
            f"\nlisten_addresses=''\nunix_socket_directories='{tmp}'\nport={port}\n"
        )
    ctl = [pg / "pg_ctl", "-D", data, "-w"]
    try:
        subprocess.run([*ctl, "-l", tmp / "pg.log", "start"], check=True)
        if not (tmp / f".s.PGSQL.{port}").is_socket():
            raise RuntimeError("Expected private socket was not created")
        yield pg, port
    finally:
        if (data / "postmaster.pid").exists():
            subprocess.run([*ctl, "-m", "fast", "stop"], check=True)


def migrate(pg, env, tmp):
    socket_args = ["-h", tmp, "-p", env["E2E_PG_PORT"], "-U", "postgres"]
    create = [pg / "createdb", *socket_args]
    subprocess.run([*create, "eventify_seed"], env=env, check=True)
    for operation in (["upgrade", "head"], ["current"], ["check"]):
        subprocess.run(
            [PYTHON, "-m", "alembic", *operation], cwd=BACKEND, env=env, check=True
        )
    subprocess.run(
        [*create, "-T", "eventify_seed", "eventify_email_test"], env=env, check=True
    )
    subprocess.run([PYTHON, "-m", "tests.e2e_seed"], cwd=BACKEND, env=env, check=True)
    return create


@contextmanager
def api_server(suite, port, env, artifacts):
    command = (
        ["tests.email_preview"]
        if suite == "email"
        else [
            "uvicorn",
            "main:app",
            "--host",
            "127.0.0.1",
            "--port",
            str(port),
            "--no-proxy-headers",
            "--no-access-log",
        ]
    )
    with (artifacts / f"{suite}-api.log").open("w") as log:
        proc = subprocess.Popen(
            [PYTHON, "-m", *command],
            cwd=BACKEND,
            env=env,
            stdout=log,
            stderr=subprocess.STDOUT,
        )
        try:
            wait_http(env["E2E_API_URL"] + "/health/ready", proc)
            yield
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()


def execute(suites, tmp, artifacts, pg, pg_port, frontend_port):
    port = free_port()
    base = f"http://127.0.0.1:{frontend_port}"
    api = f"http://127.0.0.1:{port}/api/v1"
    # Never accept a target DB, server, or signing material from the caller.
    db = f"postgresql+psycopg://postgres@/eventify_seed?host={tmp}&port={pg_port}"
    env = {
        k: v
        for k, v in os.environ.items()
        if not k.startswith(("PG", "E2E_", "SMTP_", "VITE_"))
    }
    env.update(
        DATABASE_URL=db,
        APP_ENV="test",
        JWT_ALGORITHM="HS256",
        AUTH_RATE_LIMIT_ATTEMPTS="10",
        AUTH_RATE_LIMIT_WINDOW_SECONDS="60",
        API_RATE_LIMIT_ATTEMPTS="120",
        API_RATE_LIMIT_WINDOW_SECONDS="60",
        EVENTIFY_JWT_SECRET=secrets.token_hex(32),
        EVENTIFY_QR_SECRET=secrets.token_hex(32),
        DEBUG="false",
        EMAIL_PROVIDER="none",
        SMTP_USERNAME="",
        SMTP_PASSWORD="",
        SMTP_HOST="smtp.invalid",
        FRONTEND_URL=base,
        FRONTEND_BASE_URL=base,
        CORS_ORIGINS=base,
        TRUSTED_PROXIES="",
        AUTH_RATE_LIMIT_ENABLED="true",
        API_RATE_LIMIT_ENABLED="true",
        QR_CHECKIN_EARLY_MINUTES="120",
        E2E_BASE_URL=base,
        E2E_API_URL=api,
        E2E_FIXTURE_PATH=str(tmp / "fixture.json"),
        E2E_UI_FIXTURE=str(tmp / "ui.json"),
        E2E_ORGANIZER_FILE=str(tmp / "organizer.txt"),
        E2E_MAIL_DIR=str(tmp / "mail"),
        E2E_QR_FIXTURE_PATH=str(tmp / "qr.png"),
        E2E_PG_SOCKET=str(tmp),
        E2E_PG_PORT=pg_port,
        E2E_SHOTS_DIR=str(artifacts / "shots"),
        E2E_WIDTHS="1920,1440,1024,768,390,360",
    )
    chrome = os.getenv("E2E_CHROMIUM_PATH") or shutil.which("google-chrome")
    if chrome:
        env["E2E_CHROMIUM_PATH"] = chrome
    create = migrate(pg, env, tmp)
    fixture = json.loads(Path(env["E2E_FIXTURE_PATH"]).read_text())
    env["E2E_EVENT_ID"] = str(fixture["eventId"])
    Path(env["E2E_SHOTS_DIR"]).mkdir()
    subprocess.run(
        [
            "npm",
            "run",
            "build",
            "--",
            "--outDir",
            tmp / "web",
            "--emptyOutDir",
            "--logLevel",
            "warn",
        ],
        cwd=FRONTEND,
        env={**env, "VITE_API_BASE_URL": api},
        check=True,
    )
    wait_http(base + "/")
    results = {}
    for index, suite in enumerate(suites):
        name = f"eventify_suite_{index}"
        if suite != "email":
            subprocess.run([*create, "-T", "eventify_seed", name], env=env, check=True)
        else:
            name = "eventify_email_test"
        scenario = {**env, "DATABASE_URL": db.replace("/eventify_seed?", f"/{name}?")}
        if suite.startswith("ui-"):
            scenario["E2E_THEMES"] = suite.removeprefix("ui-")
        script, *args = SUITES[suite]
        print(f"Running {suite}", flush=True)
        with (
            api_server(suite, port, scenario, artifacts),
            (artifacts / f"{suite}.log").open("w") as log,
        ):
            result = subprocess.run(
                ["node", FRONTEND / "e2e" / script, *args],
                cwd=FRONTEND,
                env=scenario,
                stdout=log,
                stderr=subprocess.STDOUT,
                check=False,
            )
        results[suite] = result.returncode
        lines = (artifacts / f"{suite}.log").read_text().splitlines()
        if result.returncode:
            print(f"{suite} failed; inspect {suite}.log privately", flush=True)
        else:
            print("\n".join(lines[-8:]), flush=True)
        (artifacts / "results.json").write_text(json.dumps(results, indent=2))
    print("Exit codes:", results)
    return int(any(results.values()))


def interrupt(_signum, _frame):
    raise KeyboardInterrupt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--suite", action="append", choices=SUITES)
    parser.add_argument(
        "--all", action="store_true", help="Run the complete release gate"
    )
    args = parser.parse_args()
    suites = (
        list(SUITES)
        if args.all
        else list(dict.fromkeys(args.suite or ["browser-smoke"]))
    )
    signal.signal(signal.SIGTERM, interrupt)
    artifacts = Path(tempfile.mkdtemp(prefix="eventify-results-"))
    print("Private test logs and screenshots:", artifacts, flush=True)
    with tempfile.TemporaryDirectory(prefix="eventify-e2e-") as folder:
        tmp = Path(folder)
        handler = partial(Preview, directory=tmp / "web")
        with (
            postgres(tmp) as (pg, port),
            ThreadingHTTPServer(("127.0.0.1", 0), handler) as server,
        ):
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                return execute(suites, tmp, artifacts, pg, port, server.server_port)
            finally:
                server.shutdown()
                thread.join()


if __name__ == "__main__":
    raise SystemExit(main())
