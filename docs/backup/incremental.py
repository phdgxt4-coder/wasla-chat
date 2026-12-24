#!/usr/bin/env python3
"""Build and finalize Wasla media backup plans without changing server data."""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import pathlib
import posixpath
import shutil
import sys
import tarfile
import tempfile
import time
from zoneinfo import ZoneInfo

SCHEMA = "wasla-incremental-media-v1"
PLAN_SCHEMA = "wasla-incremental-plan-v1"
PART_LIMIT = 20 * 1024 * 1024
PART_COPY_BLOCK = 1024 * 1024
CAIRO = ZoneInfo("Africa/Cairo")


def sha256_file(path: pathlib.Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()


def read_json(path: pathlib.Path):
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


def write_json(path: pathlib.Path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(path.suffix + ".tmp")
    with temp.open("w", encoding="utf-8") as f:
        json.dump(value, f, ensure_ascii=False, indent=2, sort_keys=True)
        f.write("\n")
    os.replace(temp, path)


def safe_rel(raw: str) -> str:
    if not isinstance(raw, str) or "\x00" in raw or raw.startswith("/"):
        raise ValueError(f"unsafe archive path: {raw!r}")
    name = raw
    while name.startswith("./"):
        name = name[2:]
    if name in ("", "."):
        return "."
    parts = name.split("/")
    if any(part in ("", ".", "..") for part in parts):
        raise ValueError(f"unsafe archive path: {raw!r}")
    normalized = posixpath.normpath(name)
    if normalized.startswith("../") or normalized == "..":
        raise ValueError(f"unsafe archive path: {raw!r}")
    return normalized


def inventory_tar(tar_path: pathlib.Path, output_dir: pathlib.Path):
    output_dir.mkdir(parents=True, exist_ok=True)
    inventory = {}
    with tarfile.open(tar_path, "r:*") as tf:
        for member in tf.getmembers():
            name = safe_rel(member.name)
            if name == "." and member.isdir():
                continue
            if member.isdir():
                continue
            if not member.isfile():
                raise ValueError(f"non-regular archive entry rejected: {member.name!r}")
            if name in inventory:
                raise ValueError(f"duplicate archive path rejected: {name!r}")
            source = tf.extractfile(member)
            if source is None:
                raise ValueError(f"cannot read archive member: {name!r}")
            dest = output_dir.joinpath(*name.split("/"))
            dest.parent.mkdir(parents=True, exist_ok=True)
            h = hashlib.sha256()
            size = 0
            with source, dest.open("xb") as out:
                for block in iter(lambda: source.read(1024 * 1024), b""):
                    out.write(block)
                    h.update(block)
                    size += len(block)
            if size != member.size:
                raise ValueError(f"archive member size mismatch: {name!r}")
            inventory[name] = {"path": name, "size": size, "sha256": h.hexdigest()}
    return dict(sorted(inventory.items()))


def list_fingerprint(inventory):
    h = hashlib.sha256()
    for name, info in sorted(inventory.items()):
        h.update(f"{name}:{info['size']}\n".encode("utf-8"))
    return h.hexdigest()


def server_date(server_manifest):
    at = dt.datetime.fromisoformat(str(server_manifest["at"]).replace("Z", "+00:00"))
    if at.tzinfo is None:
        at = at.replace(tzinfo=dt.timezone.utc)
    return at.astimezone(CAIRO).date()


def valid_previous(previous):
    try:
        if previous.get("schema") != SCHEMA:
            return False
        base = previous.get("baseArchive") or {}
        current = previous.get("currentUploads") or {}
        rows = current.get("fileInventory")
        if not base.get("folderId") or not base.get("snapshotDate") or not base.get("archiveFileName"):
            return False
        if not isinstance(base.get("archiveSha256"), str) or len(base["archiveSha256"]) != 64:
            return False
        if not isinstance(base.get("parts"), list) or not base["parts"]:
            return False
        deltas = previous.get("deltas", [])
        if not isinstance(deltas, list) or not isinstance(rows, list):
            return False
        archives = {f"base-{base['snapshotDate']}"}
        parts_to_check = list(base["parts"])
        for delta in deltas:
            if not delta.get("folderId") or not delta.get("snapshotDate"):
                return False
            archives.add(delta.get("archiveKey") or f"delta-{delta['snapshotDate']}")
            delta_parts = delta.get("parts", [])
            if not isinstance(delta_parts, list):
                return False
            if delta_parts and (not delta.get("archiveFileName") or not delta.get("archiveSha256")):
                return False
            parts_to_check.extend(delta_parts)
        for part in parts_to_check:
            if (not part.get("driveFileId") or not part.get("sha256") or len(part["sha256"]) != 64 or
                    not part.get("fileName") or not isinstance(part.get("sizeBytes"), int) or part["sizeBytes"] <= 0):
                return False
        inventory = {}
        for row in rows:
            name = safe_rel(row.get("path"))
            if name == "." or name in inventory or row.get("sourceArchive") not in archives:
                return False
            if not isinstance(row.get("size"), int) or row["size"] < 0:
                return False
            if not isinstance(row.get("sha256"), str) or len(row["sha256"]) != 64:
                return False
            inventory[name] = {"path": name, "size": row["size"], "sha256": row["sha256"]}
        if current.get("files") != len(inventory) or current.get("bytes") != sum(x["size"] for x in inventory.values()):
            return False
        if current.get("listSha256") != list_fingerprint(inventory):
            return False
        return True
    except (AttributeError, TypeError, ValueError, KeyError):
        return False


def previous_inventory(previous):
    rows = previous["currentUploads"]["fileInventory"]
    result = {}
    for row in rows:
        name = safe_rel(row.get("path"))
        if name == "." or name in result:
            raise ValueError("previous manifest contains an invalid or duplicate path")
        if not isinstance(row.get("size"), int) or not row.get("sha256"):
            raise ValueError("previous manifest inventory is incomplete")
        result[name] = {"path": name, "size": row["size"], "sha256": row["sha256"],
                        "sourceArchive": row.get("sourceArchive")}
    return result


def load_previous(path):
    if path is None:
        return None
    try:
        value = read_json(path)
        return value if valid_previous(value) else None
    except (OSError, ValueError, json.JSONDecodeError, TypeError):
        return None


def determine_mode(server_manifest, previous, force_full=False):
    if force_full or not valid_previous(previous or {}):
        return "full"
    current_date = server_date(server_manifest)
    try:
        previous_date = dt.date.fromisoformat(previous["snapshotDate"])
    except (KeyError, ValueError, TypeError):
        return "full"
    age = (current_date - previous_date).days
    if age < 0 or age > 1:
        return "full"
    uploads = server_manifest.get("uploads", {})
    old_uploads = previous.get("currentUploads", {})
    if (uploads.get("listSha256") != old_uploads.get("listSha256") or
            uploads.get("newestMtime") != old_uploads.get("serverNewestMtime")):
        return "incremental"
    return "unchanged"


def write_parts(archive_path: pathlib.Path, archive_name: str, out_dir: pathlib.Path):
    parts_dir = out_dir / "parts"
    parts_dir.mkdir(parents=True, exist_ok=True)
    for old in parts_dir.glob(archive_name + ".part[0-9][0-9]"):
        old.unlink()
    parts = []
    with archive_path.open("rb") as source:
        index = 0
        while True:
            name = f"{archive_name}.part{index:02d}"
            path = parts_dir / name
            digest = hashlib.sha256()
            size = 0
            with path.open("wb") as target:
                remaining = PART_LIMIT
                while remaining:
                    block = source.read(min(PART_COPY_BLOCK, remaining))
                    if not block:
                        break
                    target.write(block)
                    digest.update(block)
                    size += len(block)
                    remaining -= len(block)
            if size == 0:
                path.unlink()
                break
            parts.append({"part": index, "fileName": name, "path": str(path),
                          "sizeBytes": size, "sha256": digest.hexdigest()})
            index += 1
    if not parts:
        raise ValueError("refusing to split an empty archive")
    checksum_path = out_dir / f"{archive_name}-parts-sha256.txt"
    checksum_path.write_text("".join(f"{p['sha256']}  {p['fileName']}\n" for p in parts), encoding="utf-8")
    return parts, str(checksum_path)


def create_delta_tar(staging: pathlib.Path, paths, output: pathlib.Path):
    with tarfile.open(output, "w", format=tarfile.PAX_FORMAT) as tf:
        for name in sorted(paths):
            safe = safe_rel(name)
            source = staging.joinpath(*safe.split("/"))
            if not source.is_file() or source.is_symlink():
                raise ValueError(f"delta source is not a regular file: {name!r}")
            info = tarfile.TarInfo(name=safe)
            info.size = source.stat().st_size
            info.mode = 0o644
            info.mtime = int(source.stat().st_mtime)
            with source.open("rb") as f:
                tf.addfile(info, f)


def build_plan(args):
    server = read_json(args.server_manifest)
    previous = load_previous(args.previous_manifest)
    mode = determine_mode(server, previous, args.force_full)
    today = server_date(server).isoformat()
    uploads = server.get("uploads") or {}
    expected_count = uploads.get("files")
    expected_bytes = uploads.get("bytes")
    if not isinstance(expected_count, int) or not isinstance(expected_bytes, int):
        raise ValueError("server manifest is missing upload counts")

    out_dir = args.out_dir
    out_dir.mkdir(parents=True, exist_ok=True)
    artifact_path = None
    artifact_name = None
    artifact_type = None
    artifact_sha = None
    artifact_bytes = 0
    artifact_files = 0
    parts = []
    checksum_path = None
    changes = {"addedFiles": [], "changedFiles": [], "deletedFiles": []}

    if mode == "unchanged":
        current = previous_inventory(previous)
        if len(current) != expected_count or sum(x["size"] for x in current.values()) != expected_bytes:
            raise ValueError("server counts differ from the last verified inventory despite unchanged fingerprints")
        if uploads.get("listSha256") != list_fingerprint(current):
            raise ValueError("server file-list fingerprint does not match the previous inventory")
        source_by_path = {k: v.get("sourceArchive") for k, v in current.items()}
    else:
        if args.uploads_tar is None or not args.uploads_tar.is_file():
            raise ValueError(f"uploads TAR required for {mode} snapshot")
        with tempfile.TemporaryDirectory(prefix="wasla-backup-inventory-") as temp:
            staging = pathlib.Path(temp)
            current = inventory_tar(args.uploads_tar, staging)
            if len(current) != expected_count:
                raise ValueError(f"archive has {len(current)} files, server manifest says {expected_count}")
            if sum(x["size"] for x in current.values()) != expected_bytes:
                raise ValueError("archive total bytes do not match the server manifest")
            if list_fingerprint(current) != uploads.get("listSha256"):
                raise ValueError("archive file-list fingerprint does not match the server manifest")
            names = uploads.get("names")
            if not uploads.get("namesTruncated") and isinstance(names, list) and set(names) != set(current):
                raise ValueError("archive paths do not match the complete server manifest names")

            if mode == "full":
                artifact_path = args.uploads_tar
                artifact_name = f"wasla-{args.stamp}-uploads.tar"
                artifact_type = "base"
                source_by_path = {k: f"base-{today}" for k in current}
                artifact_files = len(current)
                artifact_bytes = expected_bytes
            else:
                old = previous_inventory(previous)
                for name in sorted(current):
                    if name not in old:
                        changes["addedFiles"].append(name)
                    elif (current[name]["size"], current[name]["sha256"]) != (old[name]["size"], old[name]["sha256"]):
                        changes["changedFiles"].append(name)
                changes["deletedFiles"] = sorted(set(old) - set(current))
                source_by_path = {k: v.get("sourceArchive") for k, v in old.items() if k in current}
                delta_label = f"delta-{today}-{args.stamp}"
                for name in changes["addedFiles"] + changes["changedFiles"]:
                    source_by_path[name] = delta_label
                changed_paths = changes["addedFiles"] + changes["changedFiles"]
                if changed_paths:
                    artifact_name = f"wasla-{args.stamp}-media-delta.tar"
                    artifact_path = out_dir / artifact_name
                    create_delta_tar(staging, changed_paths, artifact_path)
                    artifact_type = "delta"
                    artifact_sha = sha256_file(artifact_path)
                    artifact_bytes = artifact_path.stat().st_size
                    artifact_files = len(changed_paths)

    if artifact_path is not None:
        artifact_sha = artifact_sha or sha256_file(artifact_path)
        if artifact_type == "base":
            # Keep a dated name separate from the server's temporary download name.
            named = out_dir / artifact_name
            if artifact_path.resolve() != named.resolve():
                shutil.copyfile(artifact_path, named)
            artifact_path = named
        parts, checksum_path = write_parts(artifact_path, artifact_name, out_dir)
        if any(p["sizeBytes"] > PART_LIMIT for p in parts):
            raise ValueError("a generated part exceeds the 20 MiB limit")

    # Database is downloaded and header-verified by pull-backup.sh.
    db_path = args.db_file
    if not db_path or not db_path.is_file():
        raise ValueError("database snapshot is missing")
    db_info = server.get("db") or {}
    if db_info.get("bytes") is not None and db_path.stat().st_size <= 0:
        raise ValueError("database snapshot is empty")

    inventory_rows = []
    for name, info in sorted(current.items()):
        row = {"path": name, "size": info["size"], "sha256": info["sha256"]}
        source = source_by_path.get(name)
        if source:
            row["sourceArchive"] = source
        inventory_rows.append(row)

    plan = {
        "schema": PLAN_SCHEMA,
        "mode": mode,
        "snapshotDate": today,
        "serverAt": server.get("at"),
        "serverBuild": server.get("build"),
        "stamp": args.stamp,
        "serverFingerprint": {"listSha256": uploads.get("listSha256"), "newestMtime": uploads.get("newestMtime")},
        "database": {"fileName": db_path.name, "path": str(db_path), "sizeBytes": db_path.stat().st_size,
                     "sha256": sha256_file(db_path), "driveFileId": None},
        "currentUploads": {"files": len(current), "bytes": sum(x["size"] for x in current.values()),
                            "listSha256": uploads.get("listSha256"), "serverNewestMtime": uploads.get("newestMtime"),
                            "fileInventory": inventory_rows},
        "changes": changes,
        "artifact": None if artifact_path is None else {
            "type": artifact_type, "fileName": artifact_name, "path": str(artifact_path),
            "sizeBytes": artifact_bytes, "sha256": artifact_sha, "fileCount": artifact_files,
            "parts": [{k: v for k, v in part.items() if k != "path"} for part in parts],
            "checksumFile": checksum_path,
        },
        "previousManifest": previous,
        "restorePaths": {"database": "/app/data/wasla.db", "uploads": "/app/data/uploads"},
    }
    plan_path = out_dir / f"incremental-plan-{today}.json"
    write_json(plan_path, plan)
    result = {"mode": mode, "snapshot_date": today, "db_file": str(db_path), "db_sha256": plan["database"]["sha256"],
              "uploads_file": plan["artifact"]["path"] if plan["artifact"] else None,
              "uploads_sha256": plan["artifact"]["sha256"] if plan["artifact"] else None,
              "files": len(current), "bytes": sum(x["size"] for x in current.values()),
              "added": len(changes["addedFiles"]), "changed": len(changes["changedFiles"]),
              "deleted": len(changes["deletedFiles"]), "parts": len(parts), "plan": str(plan_path)}
    print(json.dumps(result, ensure_ascii=False))


def verify_file_record(expected, row, label):
    if not row.get("fileId") or not row.get("downloadPath"):
        raise ValueError(f"missing Drive ID or downloaded verification file for {label}")
    path = pathlib.Path(row["downloadPath"])
    if not path.is_file():
        raise ValueError(f"downloaded Drive verification file is missing: {label}")
    if path.stat().st_size != expected["sizeBytes"] or sha256_file(path) != expected["sha256"]:
        raise ValueError(f"downloaded Drive file did not match: {label}")
    return {"driveFileId": row["fileId"], "fileName": expected.get("fileName"),
            "sizeBytes": expected["sizeBytes"], "sha256": expected["sha256"],
            "part": expected.get("part")}


def finalize(args):
    plan = read_json(args.plan)
    if plan.get("schema") != PLAN_SCHEMA:
        raise ValueError("unsupported plan schema")
    mapping = read_json(args.mapping)
    folder_id = mapping.get("folderId")
    if not folder_id:
        raise ValueError("Drive folderId is required")
    db_record = verify_file_record({"sizeBytes": plan["database"]["sizeBytes"], "sha256": plan["database"]["sha256"]},
                                   mapping.get("database", {}), "database")
    db_record.update({"fileName": plan["database"]["fileName"]})

    artifact = plan.get("artifact")
    part_rows = []
    if artifact:
        expected = artifact["parts"]
        supplied = mapping.get("parts", [])
        by_name = {r.get("fileName"): r for r in supplied}
        if set(by_name) != {p["fileName"] for p in expected}:
            raise ValueError("Drive mapping must contain exactly the newly uploaded archive parts")
        for part in expected:
            part_rows.append(verify_file_record(part, by_name[part["fileName"]], part["fileName"]))
    elif mapping.get("parts"):
        raise ValueError("there are no expected archive parts for this snapshot")

    prev = plan.get("previousManifest")
    mode = plan["mode"]
    date = plan["snapshotDate"]
    inv = plan["currentUploads"]["fileInventory"]
    if mode == "full":
        base = {"snapshotDate": date, "folderId": folder_id, "fileCount": len(inv),
                "fileBytes": plan["currentUploads"]["bytes"], "archiveFileName": artifact["fileName"],
                "archiveSha256": artifact["sha256"], "parts": part_rows}
        if not artifact or artifact.get("type") != "base":
            raise ValueError("full fallback must include the full base archive")
        deltas = []
    else:
        if not valid_previous(prev or {}):
            raise ValueError("incremental plan has no valid previous base chain")
        base = prev["baseArchive"]
        deltas = list(prev.get("deltas", []))
        changes = plan["changes"]
        if any(changes.values()):
            deltas.append({"snapshotDate": date, "folderId": folder_id,
                           "archiveKey": f"delta-{date}-{plan['stamp']}",
                           "archiveFileName": artifact["fileName"] if artifact else None,
                           "archiveSha256": artifact["sha256"] if artifact else None,
                           "parts": part_rows,
                           "addedFiles": changes["addedFiles"],
                           "changedFiles": changes["changedFiles"],
                           "deletedFiles": changes["deletedFiles"]})

    manifest = {
        "schema": SCHEMA,
        "snapshotDate": date,
        "strategy": "Restore the full base archive, then apply each dated delta in order. Apply each delta's deletedFiles tombstones after its overlay.",
        "database": {"folderId": folder_id, **db_record},
        "currentUploads": plan["currentUploads"],
        "baseArchive": base,
        "deltas": deltas,
        "serverFingerprint": plan["serverFingerprint"],
        "restorePaths": plan["restorePaths"],
        "mediaMode": mode,
        "incrementalMediaArchiveBytesUploadedToday": sum(p["sizeBytes"] for p in part_rows) if mode == "incremental" else 0,
        "incrementalMediaSourceBytesToday": sum(next(r["size"] for r in inv if r["path"] == name)
                                                 for name in plan["changes"]["addedFiles"] + plan["changes"]["changedFiles"]),
        "fullArchiveBytesUploadedToday": sum(p["sizeBytes"] for p in part_rows) if mode == "full" else 0,
        "lastVerifiedRestoreProof": (prev.get("lastVerifiedRestoreProof") or prev.get("reconstructionProof")) if mode != "full" else None,
    }
    if mode == "full":
        manifest["incrementalMediaSourceBytesToday"] = plan["currentUploads"]["bytes"]
    output = args.output or pathlib.Path(f"incremental-manifest-{date.replace('-', '')}.json")
    write_json(output, manifest)
    print(json.dumps({"manifest": str(output), "mode": mode,
                      "files": manifest["currentUploads"]["files"],
                      "bytes": manifest["currentUploads"]["bytes"],
                      "verifiedDriveParts": len(part_rows), "verifiedDatabase": True}, ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command", required=True)
    need = sub.add_parser("needs-archive")
    need.add_argument("--server-manifest", type=pathlib.Path, required=True)
    need.add_argument("--previous-manifest", type=pathlib.Path)
    need.add_argument("--force-full", action="store_true")
    need.set_defaults(func=lambda a: print("yes" if determine_mode(read_json(a.server_manifest), load_previous(a.previous_manifest), a.force_full) != "unchanged" else "no"))
    build = sub.add_parser("build")
    build.add_argument("--server-manifest", type=pathlib.Path, required=True)
    build.add_argument("--previous-manifest", type=pathlib.Path)
    build.add_argument("--uploads-tar", type=pathlib.Path)
    build.add_argument("--db-file", type=pathlib.Path, required=True)
    build.add_argument("--out-dir", type=pathlib.Path, required=True)
    build.add_argument("--stamp", required=True)
    build.add_argument("--force-full", action="store_true")
    build.set_defaults(func=build_plan)
    fin = sub.add_parser("finalize")
    fin.add_argument("--plan", type=pathlib.Path, required=True)
    fin.add_argument("--mapping", type=pathlib.Path, required=True)
    fin.add_argument("--output", type=pathlib.Path)
    fin.set_defaults(func=finalize)
    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print(f"backup incremental error: {e}", file=sys.stderr)
        sys.exit(1)
