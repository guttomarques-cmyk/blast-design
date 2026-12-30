#!/usr/bin/env python3
"""Run only against the local, disposable GitHub Actions PostgreSQL service."""
import concurrent.futures
import os
import pathlib
import subprocess
import tempfile
import threading
import time

if os.environ.get("BD_DISPOSABLE_POSTGRES") != "1" or os.environ.get("GITHUB_ACTIONS") != "true":
    raise SystemExit("This fixture is restricted to the disposable CI service.")
root = pathlib.Path(__file__).resolve().parent.parent
connection = ["-h", "127.0.0.1", "-p", "5432", "-U", "postgres"]
# No DB URL/host accepted from user configuration; no remote target.
env = {"PATH": os.environ["PATH"], "PGPASSWORD": os.environ["PGPASSWORD"], "PGCONNECT_TIMEOUT": "15", "LANG": "C"}
def checked(args, timeout=120):
    result = subprocess.run(args, cwd=root, env=env, text=True, capture_output=True, timeout=timeout)
    if result.returncode:
        raise RuntimeError(f"Disposable fixture failed: {result.stderr[-2000:]}")
    return result.stdout

checked(["psql", *connection, "-d", "postgres", "-X", "-f", "supabase/test-concurrent-accounts-seed.sql"])
barrier = threading.Barrier(50)
def session(i):
    barrier.wait(timeout=30)
    checked(["psql", *connection, "-d", "postgres", "-X", "-v", f"fixture_index={i}",
             "-f", "supabase/test-concurrent-accounts-session.sql"])
    return i

started = time.monotonic()
with concurrent.futures.ThreadPoolExecutor(max_workers=50) as pool:
    completed = list(pool.map(session, range(1, 51)))
assert len(set(completed)) == 50
print(f"50 concurrent local PostgreSQL sessions passed in {time.monotonic()-started:.2f}s", flush=True)
print(checked(["psql", *connection, "-d", "postgres", "-X", "-f", "supabase/test-concurrent-accounts-verify.sql"]))
with tempfile.TemporaryDirectory(prefix="blast360-fixture-") as temp:
    dump = str(pathlib.Path(temp)/"synthetic.backup")
    checked(["pg_dump", *connection, "-d", "postgres", "-Fc", "--no-owner", "-f", dump])
    checked(["createdb", *connection, "blast360_fixture_restore"])
    checked(["pg_restore", *connection, "-d", "blast360_fixture_restore", "--exit-on-error", "--no-owner", dump])
    print(checked(["psql", *connection, "-d", "blast360_fixture_restore", "-X",
                   "-f", "supabase/test-concurrent-accounts-verify.sql"]))
print("Synthetic backup restored and account boundaries verified; no production data used.")
