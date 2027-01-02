#!/usr/bin/env python3
"""Unattended private dry-run. No approval, publication, outreach, API tokens or LLM."""
import argparse
import collections
import datetime as dt
import fcntl
import hashlib
import json
import os
from pathlib import Path
import tempfile

import ingest


def digest_bytes(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def secure_root(path, checkout):
    root = Path(path).resolve()
    if root == checkout or checkout in root.parents:
        raise ValueError("private output must be outside the public checkout")
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    if root.stat().st_mode & 0o077:
        raise ValueError("private output must be owner-only (0700)")
    return root


def load_snapshot(root, day):
    spot = root / day
    if not spot.exists():
        return None
    manifest = ingest.read_json(spot / "manifest.json")
    if manifest.get("day") != day or manifest.get("mode") != "private_dry_run":
        raise ValueError("invalid immutable run manifest")
    return manifest


def prior_snapshot(root, day):
    previous = sorted(p.name for p in root.iterdir()
                      if p.is_dir() and not p.name.startswith(".") and p.name < day
                      and (p / "manifest.json").is_file())
    return root / previous[-1] if previous else None


def update_queue(prior, candidates, day):
    # Keep observations; disappearance is not evidence of closure. No discovery becomes an active offer.
    rows = {row["id"]: dict(row) for row in prior}
    for row in candidates:
        key = row["id"]
        seen = rows.get(key)
        rows[key] = {**row, "firstSeen": seen["firstSeen"] if seen else day,
                     "lastSeen": day, "observations": (
                         seen["observations"] + (seen["lastSeen"] != day) if seen else 1),
                     "status": "unverified_discovery"}
    return [rows[k] for k in sorted(rows)]


def daily(registry_path, catalog_path, private_root, day=None, fetcher=None, checkout=None):
    day = day or ingest.today()
    if dt.date.fromisoformat(day).isoformat() != day:
        raise ValueError("canonical local calendar date required")
    if day > ingest.today():
        raise ValueError("future calendar date forbidden")
    checkout = Path(checkout or Path(__file__).resolve().parents[2]).resolve()
    previous_umask = os.umask(0o077)
    try:
        root = secure_root(private_root, checkout)
        rp, cp = Path(registry_path), Path(catalog_path)
        # Inputs are immutable bytes for this run; don't parse one version and hash another.
        rb, cb = rp.read_bytes(), cp.read_bytes()
        registry, catalog = json.loads(rb), json.loads(cb)
        inputs = {"registrySha256": hashlib.sha256(rb).hexdigest(),
                  "catalogSha256": hashlib.sha256(cb).hexdigest()}
        with (root / ".daily.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            existing = load_snapshot(root, day)
            if existing:
                if existing["inputs"] != inputs:
                    raise ValueError("this date already has an immutable run with different inputs")
                return {**existing, "execution": "duplicate_skipped"}
            # Refuse backfills behind existing committed runs: prior queue cannot be rewritten.
            if any(p.is_dir() and not p.name.startswith(".") and p.name > day
                   and (p / "manifest.json").is_file() for p in root.iterdir()):
                raise ValueError("historical backfill would fork the current queue")
            prev = prior_snapshot(root, day)
            prior_state = ingest.read_json(prev / "state.json") if prev else {}
            prior_queue = ingest.read_json(prev / "candidateQueue.json") if prev else []
            ff = fetcher or ingest.Fetcher()
            # Restriction is enforced inside prefetch and run. No unattended approvals.
            ingest.prefetch(registry, ff, True)
            result = ingest.run(registry, catalog, prior_state, ff, day,
                                accept_baseline=False, discover=True)
            candidates = update_queue(prior_queue, result["discovery"], day)
            manifest = {"mode": "private_dry_run", "day": day,
                        "completedAtUtc": dt.datetime.now(dt.timezone.utc).isoformat(),
                        "inputs": inputs, "sources": len(result["sourceStatus"]),
                        "outcomes": dict(collections.Counter(x["outcome"] for x in result["sourceStatus"])),
                        "counts": result["counts"], "discoveredToday": len(result["discovery"]),
                        "candidateQueue": len(candidates), "handoffReview": len(result["handoff"]),
                        "approvedBaselineCount": sum(bool(x.get("approvedHash")) for x in result["state"]["sources"].values()),
                        "published": False, "messagesSent": 0}
            # Commit the entire evidence bundle by rename on the same filesystem; no partial latest state.
            tmp = Path(tempfile.mkdtemp(prefix=".pending-", dir=root))
            try:
                for key, value in {**result, "candidateQueue": candidates, "manifest": manifest}.items():
                    ingest.write_json(tmp / (key + ".json"), value)
                os.replace(tmp, root / day)
            finally:
                if tmp.exists():
                    # Remove only our never-committed temporary output, never earlier runs.
                    for item in tmp.iterdir():
                        item.unlink()
                    tmp.rmdir()
            return {**manifest, "execution": "completed"}
    finally:
        os.umask(previous_umask)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--registry", required=True)
    ap.add_argument("--catalog", required=True)
    ap.add_argument("--private-root", required=True)
    args = ap.parse_args()
    print(json.dumps(daily(args.registry, args.catalog, args.private_root), indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
