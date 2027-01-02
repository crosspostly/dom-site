import copy
import datetime as dt
import json
import os
from pathlib import Path
import tempfile
import unittest

from daily_stage import daily, update_queue
import ingest


def fixture():
    url = "https://example.invalid/programme"
    registry = {"version": "test-v1", "sources": [
        {"id":"official","adapter":"official_page","url":url,
         "origins":["https://example.invalid"],"markers":[["volunteer"]]},
        {"id":"blocked","adapter":"public_index","url":"https://blocked.invalid/jobs",
         "origins":["https://blocked.invalid"],"linkPattern":"jobs"},
    ]}
    catalog = {"schemaVersion":2,"entries":[]}
    return registry, catalog


class FakeFetcher:
    def __init__(self): self.urls=[]
    def fetch(self,url,origins):
        self.urls.append(url)
        assert "blocked.invalid" not in url
        return {"result":"ok","url":url,
                "body":'<p>volunteer</p><a href="/volunteer/one">one</a>',
                "contentType":"text/html"}


class DailyTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.base=Path(self.tmp.name)
        self.checkout=self.base/"public"
        self.checkout.mkdir()
        self.root=self.base/"private"
        self.rp=self.base/"registry.json";self.cp=self.checkout/"catalog.json"
        self.registry,self.catalog=fixture()
        self.rp.write_text(json.dumps(self.registry))
        self.cp.write_text(json.dumps(self.catalog))
        self.ff=FakeFetcher()
        self.day=ingest.today()
        self.yesterday=(dt.date.fromisoformat(self.day)-dt.timedelta(days=1)).isoformat()
    def tearDown(self): self.tmp.cleanup()
    def run_day(self,day):
        return daily(self.rp,self.cp,self.root,day,self.ff,self.checkout)
    def test_real_runner_privacy_and_no_approval(self):
        m=self.run_day(self.day)
        self.assertEqual(m["execution"],"completed")
        self.assertEqual(m["outcomes"]["access_not_authorized"],1)
        self.assertEqual(m["candidateQueue"],1)
        self.assertEqual(m["approvedBaselineCount"],0)
        self.assertFalse(m["published"])
        self.assertEqual(m["messagesSent"],0)
        self.assertEqual(self.root.stat().st_mode & 0o777,0o700)
        for p in (self.root/self.day).iterdir():
            self.assertEqual(p.stat().st_mode & 0o777,0o600)
        self.assertNotIn("example.invalid",json.dumps(m))
        q=ingest.read_json(self.root/self.day/"candidateQueue.json")
        self.assertEqual(q[0]["status"],"unverified_discovery")
    def test_same_day_idempotent_without_refetch(self):
        self.run_day(self.day)
        n=len(self.ff.urls)
        self.assertEqual(self.run_day(self.day)["execution"],"duplicate_skipped")
        self.assertEqual(len(self.ff.urls),n)
    def test_same_day_mismatched_input_fails(self):
        self.run_day(self.day)
        before=(self.root/self.day/"manifest.json").read_bytes()
        self.registry["version"]="test-v2"
        self.rp.write_text(json.dumps(self.registry))
        with self.assertRaisesRegex(ValueError,"different inputs"): self.run_day(self.day)
        self.assertEqual(before,(self.root/self.day/"manifest.json").read_bytes())
    def test_daily_queue_preserves_first_seen_and_observations(self):
        self.run_day(self.yesterday)
        self.run_day(self.day)
        q=ingest.read_json(self.root/self.day/"candidateQueue.json")
        self.assertEqual(q[0]["firstSeen"],self.yesterday)
        self.assertEqual(q[0]["lastSeen"],self.day)
        self.assertEqual(q[0]["observations"],2)
    def test_missing_candidate_is_not_closed_or_deleted(self):
        prior=[{"id":"candidate-x","url":"https://example.invalid/old","firstSeen":self.yesterday,
                "lastSeen":self.yesterday,"observations":1,"status":"unverified_discovery"}]
        self.assertEqual(update_queue(prior,[],self.day),prior)
    def test_reject_public_checkout_and_shared_permissions(self):
        with self.assertRaisesRegex(ValueError,"outside"):
            daily(self.rp,self.cp,self.checkout/"private",self.day,self.ff,self.checkout)
        self.root.mkdir(mode=0o755)
        with self.assertRaisesRegex(ValueError,"owner-only"):self.run_day(self.day)
    def test_backfill_does_not_rewrite_queue(self):
        self.run_day(self.day)
        with self.assertRaisesRegex(ValueError,"historical backfill"):self.run_day(self.yesterday)
    def test_future_rejected(self):
        future=(dt.date.fromisoformat(self.day)+dt.timedelta(days=1)).isoformat()
        with self.assertRaisesRegex(ValueError,"future"): self.run_day(future)

if __name__=="__main__":unittest.main()
