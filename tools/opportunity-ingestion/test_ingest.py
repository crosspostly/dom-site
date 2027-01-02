import unittest
from ingest import *

URL='https://example.invalid/creators'
def record(**kw):
    return dict(id='a',name='A',country='TH',city={'en':'Town','ru':'Город'},kind='hosted',benefit={'en':'stay','ru':'жильё'},requirements={'en':'images','ru':'фото'},firstSeen='2026-12-20',lastChecked='2026-12-20',reviewBy='2027-01-01',status='open',expiresOn=None,**kw)
def source(**kw):
    return dict(id='a',adapter='official_page',url=URL,origins=['https://example.invalid'],markers=[['hosted stay'],['photos']],contacts=[{'kind':'email','value':'info@example.invalid'}],**kw)
class FakeFetcher:
    def __init__(self,body='Hosted stay in exchange for photos. info@example.invalid',result='ok'):self.body=body;self.result=result
    def fetch(self,url,allowed):return {'result':self.result,'body':self.body,'url':url}
def call(src=None,cat=None,prior=None,body=None,result='ok',accept=False,day='2026-12-31',discover=False):
    f=FakeFetcher(body or 'Hosted stay in exchange for photos. info@example.invalid',result)
    return run({'sources':src or [source()]},{'entries':cat or [record()]},prior or {},f,day,accept,discover)
class Test(unittest.TestCase):
    def test_baseline_required(self):
        r=call();self.assertEqual(r['public']['entries'][0]['status'],'review')
        self.assertEqual(r['public']['entries'][0]['lastChecked'],'2026-12-20')
    def test_accept_and_unchanged(self):
        first=call(accept=True);self.assertEqual(first['counts']['active'],1)
        next=call(prior=first['state'],day='2027-01-01')
        self.assertEqual(next['public']['entries'][0]['lastChecked'],'2027-01-01')
    def test_change_hold_no_recheck(self):
        initial=call(accept=True);r=call(prior=initial['state'],body='Hosted stay and photos only when paid.')
        self.assertEqual(r['counts']['active'],0)
        self.assertNotIn('a',r['privateLinks'])
    def test_absence_not_closed(self):
        r=call(result='http_404');self.assertEqual(r['public']['entries'][0]['status'],'review');self.assertEqual(r['counts']['archived'],0)
    def test_expiry_kept(self):
        a=record();a['expiresOn']='2026-12-30';r=call(cat=[a],accept=True)
        self.assertEqual(r['public']['entries'][0]['status'],'expired');self.assertEqual(r['counts']['total'],1);self.assertEqual(r['counts']['archived'],1)
    def test_terminal_unchanged_when_failure(self):
        a=record();a['status']='closed';r=call(cat=[a],result='robots_unavailable')
        self.assertEqual(r['public']['entries'][0]['status'],'closed')
    def test_explicit_closure(self):
        r=call(src=[source(closurePattern='applications are closed')],body='Our applications are closed')
        self.assertEqual(r['public']['entries'][0]['status'],'closed')
    def test_contact_only_private(self):
        r=call(accept=True);self.assertEqual(r['handoff'][0]['contact']['sourceUrl'],URL)
        self.assertNotIn(URL,json.dumps(r['public']));self.assertNotIn('info@',json.dumps(r['public']));self.assertEqual(r['privateLinks']['a']['sourceKind'],'official');self.assertEqual(r['privateLinks']['a']['directContact']['email'],'info@example.invalid')
    def test_contact_allowlist(self):
        r=call(body='Hosted stay photos personal@example.invalid');self.assertEqual(r['handoff'],[])
    def test_duplicate_source(self):
        with self.assertRaises(ValueError):call(src=[source(),source()])
    def test_robots_rules(self):
        rb='User-agent: *\nDisallow: /private*\nAllow: /private/public$\n'
        self.assertFalse(robots_decision(rb,'https://example.invalid/private/secret')[0])
        self.assertTrue(robots_decision(rb,'https://example.invalid/private/public')[0])
    def test_robots_agent_specific(self):
        rb='User-agent: *\nDisallow: /\nUser-agent: ClubikaCatalogBot\nAllow: /\n'
        self.assertTrue(robots_decision(rb,URL)[0])
    def test_discovery_xml_html(self):
        xml='<urlset><url><loc>https://example.invalid/press</loc></url><url><loc>https://bad.invalid/creators</loc></url></urlset>'
        self.assertEqual(discovered_links(URL,xml,{'https://example.invalid'}),['https://example.invalid/press'])
        r=call(body='<a href="/media">Media</a> Hosted stay photos',discover=True)
        self.assertEqual(r['discovery'][0]['status'],'unverified_discovery')
    def test_public_index_discovery(self):
        s=source();s.update(adapter='public_index',linkPattern=r'/positions/\d+',automatedFetchPermitted=True,automationPermissionEvidence='https://example.invalid/terms')
        r=call(src=[s],body='<a href="/positions/123">Listing</a>')
        self.assertEqual(r['discovery'][0]['routeAccess'],'native_or_membership_unknown')
    def test_unsupported_existing_record_is_not_active_without_private_link(self):
        s=source();s['adapter']='unimplemented_or_access_limited'
        r=call(src=[s])
        self.assertEqual(r['counts']['active'],0)
        self.assertEqual(r['public']['entries'][0]['status'],'review')
        self.assertEqual(r['privateLinks'],{})
    def test_public_index_permission_before_any_fetch_or_prefetch(self):
        class NoFetch:
            def fetch(self,*args):raise AssertionError('network must remain untouched')
        s=source();s.update(adapter='public_index',linkPattern='/positions/')
        registry={'sources':[s]}
        prefetch(registry,NoFetch(),True)
        r=run(registry,{'entries':[record()]},{},NoFetch(),'2026-12-31')
        self.assertEqual(r['sourceStatus'][0]['outcome'],'access_not_authorized')
        self.assertEqual(r['counts']['active'],0)
        self.assertEqual(r['discovery'],[])
    def test_public_index_requires_permission_evidence_too(self):
        s=source();s.update(adapter='public_index',automatedFetchPermitted=True)
        self.assertFalse(network_allowed(s))
    def test_public_rejects_contact(self):
        a=record();a['requirements']['en']='mail test@example.invalid'
        with self.assertRaises(ValueError):public_record(a)
if __name__=='__main__':unittest.main()
