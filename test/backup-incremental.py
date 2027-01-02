#!/usr/bin/env python3
"""Offline tests for the Wasla incremental backup client helper."""
import hashlib
import importlib.util
import json
import os
import pathlib
import shutil
import subprocess
import sys
import tarfile
import tempfile
import unittest
import io
import threading
import datetime as dt
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from zoneinfo import ZoneInfo

SCRIPT = pathlib.Path(__file__).resolve().parents[1] / "docs" / "backup" / "incremental.py"
spec = importlib.util.spec_from_file_location("wasla_incremental", SCRIPT)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def make_tar(path, files):
    with tarfile.open(path, "w") as tf:
        for name, content in sorted(files.items()):
            info = tarfile.TarInfo(name)
            info.size = len(content)
            info.mode = 0o644
            tf.addfile(info, __import__("io").BytesIO(content))


def server_manifest(at, files, newest="2026-12-24T00:00:00.000Z"):
    rows = {name: {"path": name, "size": len(data), "sha256": sha(data)} for name, data in files.items()}
    return {"at": at, "build": "test-build", "db": {"bytes": 4},
            "uploads": {"files": len(rows), "bytes": sum(r["size"] for r in rows.values()),
                        "listSha256": mod.list_fingerprint(rows), "newestMtime": newest,
                        "names": sorted(rows), "namesTruncated": False}}


def run_helper(*args, success=True):
    result = subprocess.run([sys.executable, str(SCRIPT), *map(str, args)], capture_output=True, text=True)
    if success and result.returncode != 0:
        raise AssertionError(result.stderr or result.stdout)
    if not success and result.returncode == 0:
        raise AssertionError("helper unexpectedly succeeded")
    return result


class IncrementalBackupTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="wasla-incremental-test-")
        self.root = pathlib.Path(self.tmp.name)
        self.out = self.root / "out"
        self.out.mkdir()

    def tearDown(self):
        self.tmp.cleanup()

    def make_build(self, day, files, previous=None, newest=None, force=False):
        at = day + "T00:30:00Z"
        server = server_manifest(at, files, newest or at)
        server_path = self.root / f"server-{day}.json"
        server_path.write_text(json.dumps(server), encoding="utf-8")
        db = self.root / f"db-{day}.sqlite"
        db.write_bytes(b"db-" + day.encode())
        tar_path = self.root / f"uploads-{day}.tar"
        make_tar(tar_path, files)
        prev_path = self.root / f"previous-{day}.json"
        args = ["build", "--server-manifest", server_path, "--db-file", db,
                "--out-dir", self.out, "--stamp", day.replace("-", "") + "-0330"]
        if previous is not None:
            prev_path.write_text(json.dumps(previous), encoding="utf-8")
            args += ["--previous-manifest", prev_path]
        if force:
            args += ["--force-full"]
        need_args = ["needs-archive", "--server-manifest", server_path]
        if previous is not None:
            need_args += ["--previous-manifest", prev_path]
        if force:
            need_args += ["--force-full"]
        needs = run_helper(*need_args).stdout.strip() == "yes"
        if needs:
            args += ["--uploads-tar", tar_path]
        result = json.loads(run_helper(*args).stdout)
        plan = json.loads(pathlib.Path(result["plan"]).read_text(encoding="utf-8"))
        return result, plan, db

    def finalize(self, plan, db, folder="drive-folder"):
        map_file = self.root / "drive-map.json"
        downloads = self.root / "drive-downloads"
        downloads.mkdir(exist_ok=True)
        shutil.copyfile(db, downloads / "db-copy")
        mapping = {"folderId": folder,
                   "database": {"fileId": "drive-db-id", "downloadPath": str(downloads / "db-copy")},
                   "parts": []}
        artifact = plan["artifact"]
        if artifact:
            for i, part in enumerate(artifact["parts"]):
                src = self.out / "parts" / part["fileName"]
                dst = downloads / f"part-copy-{i}"
                shutil.copyfile(src, dst)
                mapping["parts"].append({"fileName": part["fileName"], "fileId": f"drive-part-id-{i}",
                                         "downloadPath": str(dst)})
        map_file.write_text(json.dumps(mapping), encoding="utf-8")
        output = self.root / f"manifest-{plan['snapshotDate']}.json"
        run_helper("finalize", "--plan", self.out / f"incremental-plan-{plan['snapshotDate']}.json",
                   "--mapping", map_file, "--output", output)
        return json.loads(output.read_text(encoding="utf-8"))

    def test_full_base_delta_tombstones_and_no_change(self):
        base_files = {"a.bin": b"old-a", "keep/b.bin": b"keep", "remove.bin": b"gone"}
        result1, plan1, db1 = self.make_build("2026-12-24", base_files)
        self.assertEqual(result1["mode"], "full")
        self.assertEqual(len(plan1["artifact"]["parts"]), 1)
        self.assertLessEqual(plan1["artifact"]["parts"][0]["sizeBytes"], mod.PART_LIMIT)
        base_manifest = self.finalize(plan1, db1)
        self.assertEqual(len(base_manifest["baseArchive"]["parts"]), 1)
        self.assertEqual(base_manifest["currentUploads"]["files"], 3)

        next_files = {"a.bin": b"changed-a", "keep/b.bin": b"keep", "new.bin": b"new"}
        result2, plan2, db2 = self.make_build("2026-12-25", next_files, base_manifest,
                                               newest="2026-12-25T00:20:00.000Z")
        self.assertEqual(result2["mode"], "incremental")
        self.assertEqual(plan2["changes"]["addedFiles"], ["new.bin"])
        self.assertEqual(plan2["changes"]["changedFiles"], ["a.bin"])
        self.assertEqual(plan2["changes"]["deletedFiles"], ["remove.bin"])
        delta = plan2["artifact"]
        self.assertEqual(delta["fileCount"], 2)
        with tarfile.open(delta["path"], "r:") as tf:
            self.assertEqual(sorted(tf.getnames()), ["a.bin", "new.bin"])
        delta_manifest = self.finalize(plan2, db2, folder="drive-folder-2")
        self.assertEqual(len(delta_manifest["deltas"]), 1)
        self.assertEqual(delta_manifest["deltas"][0]["deletedFiles"], ["remove.bin"])
        self.assertEqual(delta_manifest["baseArchive"]["parts"][0]["driveFileId"], "drive-part-id-0")
        self.assertEqual(delta_manifest["currentUploads"]["files"], 3)
        self.assertEqual(delta_manifest["currentUploads"]["fileInventory"][0]["sourceArchive"],
                         "delta-2026-12-25-20261225-0330")

        result3, plan3, db3 = self.make_build("2026-12-26", next_files, delta_manifest,
                                               newest="2026-12-25T00:20:00.000Z")
        self.assertEqual(result3["mode"], "unchanged")
        self.assertIsNone(plan3["artifact"])
        unchanged_manifest = self.finalize(plan3, db3, folder="drive-folder-3")
        self.assertEqual(len(unchanged_manifest["deltas"]), 1)
        self.assertEqual(unchanged_manifest["currentUploads"]["files"], 3)

    def test_gap_uses_full_archive_fallback(self):
        files = {"a.bin": b"data"}
        _, base_plan, base_db = self.make_build("2026-12-24", files)
        base = self.finalize(base_plan, base_db)
        result, plan, db = self.make_build("2026-12-27", files, base,
                                            newest="2026-12-24T00:20:00.000Z")
        self.assertEqual(result["mode"], "full")
        self.assertEqual(plan["artifact"]["type"], "base")
        full = self.finalize(plan, db, folder="new-base-folder")
        self.assertEqual(full["baseArchive"]["folderId"], "new-base-folder")
        self.assertEqual(full["deltas"], [])

    def test_part_limit_and_bad_drive_download_are_rejected(self):
        large = self.root / "large.tar"
        block = b"x" * mod.PART_COPY_BLOCK
        with large.open("wb") as output:
            for _ in range(mod.PART_LIMIT // mod.PART_COPY_BLOCK):
                output.write(block)
            output.write(b"xxx")
        parts, _ = mod.write_parts(large, "large.tar", self.out)
        self.assertEqual([p["sizeBytes"] for p in parts], [mod.PART_LIMIT, 3])
        self.assertTrue(all(p["sizeBytes"] <= mod.PART_LIMIT for p in parts))
        self.assertTrue(all(p["sha256"] == mod.sha256_file(self.out / "parts" / p["fileName"])
                            for p in parts))
        assembled = hashlib.sha256()
        for part in parts:
            with (self.out / "parts" / part["fileName"]).open("rb") as source:
                for chunk in iter(lambda: source.read(mod.PART_COPY_BLOCK), b""):
                    assembled.update(chunk)
        self.assertEqual(assembled.hexdigest(), mod.sha256_file(large),
                         "reassembled parts must preserve the source archive bytes")

        _, plan, db = self.make_build("2026-12-24", {"a.bin": b"data"})
        map_path = self.root / "bad-map.json"
        map_path.write_text(json.dumps({"folderId": "f", "database": {"fileId": "db", "downloadPath": str(db)},
                                       "parts": [{"fileName": plan["artifact"]["parts"][0]["fileName"],
                                                  "fileId": "bad", "downloadPath": str(large)}]}))
        failed = run_helper("finalize", "--plan", self.out / f"incremental-plan-{plan['snapshotDate']}.json",
                            "--mapping", map_path, success=False)
        self.assertIn("did not match", failed.stderr)

    def test_pull_script_incremental_path_with_local_server(self):
        cairo = ZoneInfo("Africa/Cairo")
        now = dt.datetime.now(dt.timezone.utc)
        snapshot_date = now.astimezone(cairo).date()
        files = {"base.bin": b"old", "new.bin": b"new-file"}
        tar_buffer = io.BytesIO()
        with tarfile.open(fileobj=tar_buffer, mode="w") as tf:
            for name, content in sorted(files.items()):
                info = tarfile.TarInfo(name)
                info.size = len(content)
                info.mode = 0o644
                tf.addfile(info, io.BytesIO(content))
        tar_bytes = tar_buffer.getvalue()
        rows = {name: {"path": name, "size": len(data), "sha256": sha(data)} for name, data in files.items()}
        db_bytes = b"integration-db-snapshot"
        server_manifest = {
            "at": now.isoformat().replace("+00:00", "Z"),
            "build": "test-build",
            "db": {"bytes": len(db_bytes)},
            "uploads": {"files": len(rows), "bytes": sum(x["size"] for x in rows.values()),
                        "listSha256": mod.list_fingerprint(rows), "newestMtime": now.isoformat().replace("+00:00", "Z"),
                        "names": sorted(rows), "namesTruncated": False},
        }
        old_date = (snapshot_date - dt.timedelta(days=1)).isoformat()
        old_file = {"path": "base.bin", "size": 3, "sha256": sha(b"old"), "sourceArchive": f"base-{old_date}"}
        previous = {
            "schema": mod.SCHEMA, "snapshotDate": old_date,
            "baseArchive": {"snapshotDate": old_date, "folderId": "old-folder", "fileCount": 1,
                            "fileBytes": 3, "archiveFileName": "old.tar", "archiveSha256": "a" * 64,
                            "parts": [{"part": 0, "fileName": "old.tar.part00", "driveFileId": "old-part-id",
                                       "sizeBytes": 512, "sha256": "b" * 64}]},
            "deltas": [],
            "currentUploads": {"files": 1, "bytes": 3,
                                "listSha256": mod.list_fingerprint({"base.bin": old_file}),
                                "serverNewestMtime": "2026-12-23T00:00:00.000Z",
                                "fileInventory": [old_file]},
        }
        previous_path = self.root / "latest-verified-manifest.json"
        previous_path.write_text(json.dumps(previous), encoding="utf-8")
        request_seen = []

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                request_seen.append((self.path, self.headers.get("X-Backup-Token")))
                if self.path == "/healthz":
                    body = json.dumps({"offsite": {"ageHours": 2.5}}).encode()
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json")
                    self.send_header("Content-Length", str(len(body)))
                    self.end_headers()
                    self.wfile.write(body)
                elif self.path.endswith("/manifest"):
                    body = json.dumps(server_manifest).encode()
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json")
                    self.send_header("Content-Length", str(len(body)))
                    self.end_headers()
                    self.wfile.write(body)
                elif self.path.endswith("/db"):
                    self.send_response(200)
                    self.send_header("X-Backup-Sha256", sha(db_bytes))
                    self.send_header("X-Backup-Bytes", str(len(db_bytes)))
                    self.send_header("Content-Length", str(len(db_bytes)))
                    self.end_headers()
                    self.wfile.write(db_bytes)
                elif self.path.endswith("/uploads"):
                    self.send_response(200)
                    self.send_header("X-Backup-List-Sha256", server_manifest["uploads"]["listSha256"])
                    self.send_header("X-Backup-Files", str(server_manifest["uploads"]["files"]))
                    self.send_header("X-Backup-Bytes", str(server_manifest["uploads"]["bytes"]))
                    self.send_header("Content-Length", str(len(tar_bytes)))
                    self.end_headers()
                    self.wfile.write(tar_bytes)
                else:
                    self.send_error(404)

            def log_message(self, *_):
                return

        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            env = os.environ.copy()
            for key in ("RAILWAY_TOKEN_FILE", "FULL_ARCHIVE", "DB_ONLY"):
                env.pop(key, None)
            env.update({"BASE": f"http://127.0.0.1:{server.server_port}",
                        "BACKUP_PULL_TOKEN": "test-backup-token",
                        "PREVIOUS_MANIFEST": str(previous_path),
                        "OUT": str(self.out)})
            repo = SCRIPT.parents[2]
            script = repo / "docs" / "backup" / "pull-backup.sh"
            full_env = env.copy()
            full_env.pop("PREVIOUS_MANIFEST", None)
            full_result = subprocess.run(["sh", str(script)], cwd=repo, env=full_env, capture_output=True, text=True)
            self.assertEqual(full_result.returncode, 0, full_result.stderr + full_result.stdout)
            full_summary = json.loads(full_result.stdout.strip().splitlines()[-1])
            self.assertEqual(full_summary["mode"], "full")
            with tarfile.open(full_summary["uploads_file"], "r:") as base_tar:
                self.assertEqual(sorted(base_tar.getnames()), ["base.bin", "new.bin"])

            result = subprocess.run(["sh", str(script)], cwd=repo, env=env, capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr + result.stdout)
            final_line = result.stdout.strip().splitlines()[-1]
            summary = json.loads(final_line)
            self.assertEqual(summary["mode"], "incremental")
            self.assertEqual(summary["added"], 1)
            self.assertEqual(summary["changed"], 0)
            self.assertEqual(summary["deleted"], 0)
            with tarfile.open(summary["uploads_file"], "r:") as delta:
                self.assertEqual(delta.getnames(), ["new.bin"])
            expected_paths = ["/healthz", "/backup-pull/manifest", "/backup-pull/db", "/backup-pull/uploads"] * 2
            self.assertEqual([path for path, token in request_seen], expected_paths)
            self.assertEqual([token for path, token in request_seen if path != "/healthz"],
                             ["test-backup-token"] * 6)
            self.assertIn("بدء النسخة: ", full_result.stdout)
            self.assertIn("آخر إيصال عمره 2.5 ساعة", full_result.stdout)
            self.assertIn("بدء النسخة: ", result.stdout)
            self.assertIn("آخر إيصال عمره 2.5 ساعة", result.stdout)
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=2)

    def test_pull_script_logs_failure_before_exit(self):
        repo = SCRIPT.parents[2]
        script = repo / "docs" / "backup" / "pull-backup.sh"
        with tempfile.TemporaryDirectory(prefix="wasla-backup-log-failure-") as output:
            env = os.environ.copy()
            for key in ("RAILWAY_TOKEN_FILE", "PREVIOUS_MANIFEST", "FULL_ARCHIVE", "DB_ONLY"):
                env.pop(key, None)
            env.update({"BASE": "http://127.0.0.1:1", "BACKUP_PULL_TOKEN": "test-backup-token",
                        "OUT": output})
            result = subprocess.run(["sh", str(script)], cwd=repo, env=env,
                                    capture_output=True, text=True, timeout=15)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("بدء النسخة: ", result.stdout)
        self.assertIn("النسخة فشلت: قراءة بيان الخادم — تعذّر إكمال الأمر (exit ", result.stderr)
        self.assertIn("— مفيش إيصال اتسجل", result.stderr)

    def test_archive_paths_are_rejected(self):
        with self.assertRaises(ValueError):
            mod.safe_rel("../escape")
        bad = self.root / "bad.tar"
        make_tar(bad, {"../outside.txt": b"no"})
        with tempfile.TemporaryDirectory() as output:
            with self.assertRaises(ValueError):
                mod.inventory_tar(bad, pathlib.Path(output))


if __name__ == "__main__":
    unittest.main(verbosity=2)
