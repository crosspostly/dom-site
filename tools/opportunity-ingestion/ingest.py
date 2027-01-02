#!/usr/bin/env python3
"""Deterministic, conservative opportunity catalogue collector. Python 3.10+ stdlib."""
import argparse, datetime as dt, hashlib, html, json, os, re, ssl, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urljoin, urlsplit, urlunsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError, URLError
from html.parser import HTMLParser
from xml.etree import ElementTree as ET

BOT = 'ClubikaCatalogBot/1.0 (+https://clubika.online/)'
MAX_BYTES = 2_000_000
MAX_DISCOVERY = 40
PUBLIC_KEYS = ('id','name','country','city','kind','benefit','requirements','firstSeen','lastChecked','reviewBy','status','expiresOn')
DATE_FIELDS = ('firstSeen','lastChecked','reviewBy','expiresOn')
PRIVATE_PATTERN = re.compile(r'https?://|mailto:|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|\+\d[\d ()-]{7,20}',re.I)
DISCOVERY_PATTERN = re.compile(r'(?:^|[/_-])(?:media|press|creators?|influencers?|collabs?|collaborations?|partnerships?|volunteer(?:ing)?|internships?|work-exchange|jobs|careers)(?:[/_.?-]|$)',re.I)
PAID_PATTERN = re.compile(r'\b(?:participation fee|mandatory donation|per person per day|membership required|paid membership|additional fee)\b',re.I)
CLOSED_PATTERN = re.compile(r'\b(?:applications? (?:are |is )?closed|no longer accepting applications|programme (?:is |has been )?(?:cancelled|canceled|closed))\b',re.I)

def read_json(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))
def write_json(path, value):
    path=Path(path); path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_suffix(path.suffix+'.tmp')
    tmp.write_text(json.dumps(value,ensure_ascii=False,indent=2,sort_keys=True)+'\n',encoding='utf-8')
    os.replace(tmp,path)
def canonical(u):
    p=urlsplit(u)
    if p.scheme!='https' or not p.hostname or p.username or p.password or p.port not in (None,443):
        raise ValueError('HTTPS public origin required')
    if re.search(r'(^|\.)(localhost|local|internal|invalid)$',p.hostname,re.I) and p.hostname!='example.invalid':
        raise ValueError('non-public origin')
    if re.fullmatch(r'[0-9a-f:.]+',p.hostname,re.I) or p.hostname.startswith('127.'):
        raise ValueError('IP literal forbidden')
    return urlunsplit(('https',p.netloc.lower(),p.path or '/',p.query,''))
def origin(u):
    p=urlsplit(canonical(u));return p.scheme+'://'+p.netloc
def normalize(t):return ' '.join(html.unescape(t).split())
def digest(t):return hashlib.sha256(t.encode('utf-8')).hexdigest()
def today():return dt.datetime.now(dt.timezone(dt.timedelta(hours=7))).date().isoformat()
def future(day,days):return (dt.date.fromisoformat(day)+dt.timedelta(days=days)).isoformat()

class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True); self.text=[];self.links=[];self.forms=0;self.hidden=0
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag in ('script','style','template','noscript'):self.hidden+=1
        if tag=='a' and a.get('href'):self.links.append(a['href'])
        if tag=='form':self.forms+=1
    def handle_endtag(self,tag):
        if tag in ('script','style','template','noscript'):self.hidden=max(0,self.hidden-1)
    def handle_data(self,s):
        if not self.hidden:self.text.append(s)
    @property
    def visible(self):return normalize(' '.join(self.text))
def parse_html(body):
    p=Page();p.feed(body);return p

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None

def robots_decision(body,url,agent='clubikacatalogbot'):
    # Conservative support for RFC-style prefix, * and $, longest matching user-agent.
    groups=[]; agents=[]; rules=[]; sitemaps=[]
    for raw in body.splitlines():
        line=raw.split('#',1)[0].strip()
        if ':' not in line:continue
        key,val=[x.strip() for x in line.split(':',1)]; key=key.lower()
        if key=='sitemap':
            sitemaps.append(val);continue
        if key=='user-agent':
            if rules:groups.append((agents,rules));agents=[];rules=[]
            agents.append(val.lower())
        elif key in ('allow','disallow') and agents:rules.append((key,val))
        elif key=='crawl-delay' and agents:rules.append((key,val))
    if agents:groups.append((agents,rules))
    ranked=[]
    for a,r in groups:
        match=max([0 if x=='*' else len(x) for x in a if x=='*' or x in agent],default=-1)
        if match>=0:ranked.append((match,r))
    rules=[r for rank,items in ranked if rank==max((x[0] for x in ranked),default=-1) for r in items]
    p=urlsplit(url);path=p.path+('?' +p.query if p.query else '')
    matches=[]; delay=1.0
    for k,v in rules:
        if k=='crawl-delay':
            try:delay=max(delay,float(v))
            except ValueError:pass
            continue
        if not v:continue
        end=v.endswith('$'); pat=v[:-1] if end else v
        expr='^'+re.escape(pat).replace(r'\*','.*')+('$' if end else '')
        if re.search(expr,path):matches.append((len(pat.replace('*','')),k=='allow'))
    return (max(matches,default=(0,True))[1],delay,sitemaps)

class Fetcher:
    def __init__(self):
        self.robots={};self.cache={};self.last={};self.opener=build_opener(NoRedirect())
    def _request(self,u):
        try:
            with self.opener.open(Request(u,headers={'User-Agent':BOT,'Accept':'text/html,application/xml,text/xml,application/rss+xml,text/plain;q=0.9'}),timeout=12) as r:
                b=r.read(MAX_BYTES+1)
                if len(b)>MAX_BYTES:return (0,'','oversize',{})
                return (r.status,b.decode('utf-8','replace'),'',{k.lower():v for k,v in r.headers.items()})
        except HTTPError as e:return (e.code,'','http',{k.lower():v for k,v in e.headers.items()})
        except (URLError,TimeoutError,OSError,ssl.SSLError) as e:return (0,'','unreachable',{})
    def _get_robots(self,u,allowed):
        o=origin(u)
        if o in self.robots:return self.robots[o]
        # Robots on origin only, never follow cross-origin redirects automatically.
        status,body,err,headers=self._request(o+'/robots.txt')
        if status in (301,302,307,308) and headers.get('location'):
            dest=urljoin(o+'/robots.txt',headers['location'])
            if origin(dest)==o:status,body,err,headers=self._request(dest)
        if status==404: result=('absent','')
        elif status==200 and not re.search(r'<html|<!doctype',body[:1000],re.I):result=('ok',body)
        else:result=('unknown','')
        self.robots[o]=result;return result
    def fetch(self,u,allowed):
        try:u=canonical(u)
        except ValueError:return {'result':'blocked_invalid_url'}
        if origin(u) not in allowed:return {'result':'blocked_origin'}
        for _ in range(4):
            if u in self.cache:return self.cache[u]
            robot,body=self._get_robots(u,allowed)
            if robot=='unknown':return {'result':'robots_unavailable','url':u}
            permitted,delay,_=robots_decision(body,u)
            if not permitted:return {'result':'robots_disallowed','url':u}
            if delay>30:return {'result':'crawl_delay_deferred','url':u}
            o=origin(u);wait=delay-(time.monotonic()-self.last.get(o,0))
            if wait>0:time.sleep(wait)
            self.last[o]=time.monotonic()
            status,body,error,headers=self._request(u)
            if status in (301,302,303,307,308):
                try:dest=canonical(urljoin(u,headers.get('location','')))
                except ValueError:return {'result':'blocked_redirect','url':u}
                if origin(dest) not in allowed:return {'result':'blocked_redirect','url':u}
                u=dest;continue
            if status==200:
                typ=headers.get('content-type','').lower()
                if not any(x in typ for x in ('text/','xml','json','html')):return {'result':'unsupported_mime','url':u}
                result={'result':'ok','url':u,'body':body,'contentType':typ}
            else:result={'result':'http_'+str(status) if status else error,'url':u}
            self.cache[u]=result;return result
        return {'result':'redirect_limit','url':u}

def network_allowed(source):
    """Deny public platform indices by default; robots alone cannot override source terms."""
    mode=source.get('adapter')
    if mode in ('official_page','official_discovery'):
        return True
    return (mode=='public_index' and source.get('automatedFetchPermitted') is True
            and bool(source.get('automationPermissionEvidence')))

def prefetch(registry,fetcher,discover):
    groups={}
    for s in registry['sources']:
        if not network_allowed(s):continue
        try:o=origin(s['url'])
        except ValueError:continue
        groups.setdefault(o,[]).append(s)
    def group(sources):
        for s in sources:
            allowed=set(s['origins'])
            r=fetcher.fetch(s['url'],allowed)
            if r['result']=='ok':
                for u in s.get('contactPages',[]) + (s.get('discoveryPages',[])[:3] if discover else []):
                    fetcher.fetch(u,allowed)
    with ThreadPoolExecutor(max_workers=6) as pool:list(pool.map(group,groups.values()))

def approved_contacts(page, source, provenance):
    out=[]
    # Only curated public business address or explicit public form, no indiscriminate emails.
    for contact in source.get('contacts',[]):
        v=contact['value'];k=contact['kind']
        if k=='email':
            if v.lower() not in page.visible.lower() and not any(x.lower().startswith('mailto:'+v.lower()) for x in page.links):continue
        elif k=='form':
            targets=[urljoin(provenance,x) for x in page.links]
            if canonical(v)!=canonical(provenance) and v not in targets:continue
            if canonical(v)==canonical(provenance) and not page.forms:continue
        elif k=='whatsapp':
            if 'whatsapp' not in page.visible.lower() or not re.sub(r'\D','',v) in re.sub(r'\D','',page.visible):continue
        else:continue
        out.append({'kind':k,'value':v,'sourceUrl':provenance,'businessPublic':True,
                    'evidence':'explicit approved address/link observed on official host page'})
    return out

def discovered_links(url,body,allowed,pattern=DISCOVERY_PATTERN):
    links=[]
    if re.search(r'<(?:\w+:)?(?:urlset|sitemapindex|rss|feed)\b',body[:2000],re.I):
        try:
            root=ET.fromstring(body)
            for el in root.iter():
                name=el.tag.rsplit('}',1)[-1]
                if name=='loc' and el.text:links.append(el.text)
                elif name=='link':
                    if el.text:links.append(el.text)
                    if el.attrib.get('href'):links.append(el.attrib['href'])
        except ET.ParseError:return []
    else:links=parse_html(body).links
    found=set()
    for href in links:
        try:u=canonical(urljoin(url,href))
        except (ValueError,TypeError):continue
        if origin(u) in allowed and pattern.search(urlsplit(u).path):found.add(u)
    return sorted(found)[:MAX_DISCOVERY]

def search_markers(text,groups):
    evidence=[]
    for group in groups:
        found=None
        for pattern in group:
            found=re.search(pattern,text,re.I)
            if found:break
        if not found:return None
        evidence.append(text[max(0,found.start()-35):found.end()+35])
    return evidence

def public_record(record):
    result={k:record[k] for k in PUBLIC_KEYS}
    for key in DATE_FIELDS:
        if result[key] is not None:dt.date.fromisoformat(result[key])
    if PRIVATE_PATTERN.search(json.dumps(result,ensure_ascii=False)):raise ValueError('private link/contact in public record')
    return result

def run(registry,catalog,prior,fetcher,day,accept_baseline=False,discover=False):
    entries={e['id']:dict(e) for e in catalog['entries']}
    if len(entries)!=len(catalog['entries']):raise ValueError('duplicate existing id')
    status=[];private_links={};handoff={};candidate_urls={};state={'sources':{},'archive':dict(prior.get('archive',{}))}
    seen_source=set()
    for s in registry['sources']:
        sid=s['id']
        if sid in seen_source:raise ValueError('duplicate source id')
        seen_source.add(sid)
        mode=s.get('adapter','unimplemented')
        report={'id':sid,'adapter':mode,'outcome':'not_run'}
        status.append(report)
        if mode not in ('official_page','official_discovery','public_index'):continue
        if not network_allowed(s):
            report['outcome']='access_not_authorized'
            continue
        allowed=set(s['origins'])
        try:u=canonical(s['url'])
        except ValueError:report['outcome']='blocked_invalid_url';continue
        r=fetcher.fetch(u,allowed);report['outcome']=r['result']
        previous=prior.get('sources',{}).get(sid,{})
        state['sources'][sid]=dict(previous)
        if r['result']!='ok':
            if sid in entries and entries[sid]['status'] not in ('closed','expired'):entries[sid]['status']='review'
            continue
        if mode=='public_index':
            for candidate in discovered_links(r['url'],r['body'],allowed,re.compile(s['linkPattern'],re.I)):
                candidate_urls[candidate]={'sourceId':sid,'sourceIndexUrl':r['url'],'routeAccess':s.get('routeAccess','native_or_membership_unknown')}
            report['outcome']='index_read'
            continue
        p=parse_html(r['body']);body=p.visible;mark=search_markers(body,s.get('markers',[]))
        full_hash=digest(body)
        report['matched']=mark is not None and bool(s.get('markers'))
        report['documentHash']=full_hash
        report['evidence']=mark or []
        report['feeSignal']=bool(PAID_PATTERN.search(body))
        state['sources'][sid]['observedHash']=full_hash
        state['sources'][sid]['observedOn']=day
        if (accept_baseline is True or (isinstance(accept_baseline,dict) and accept_baseline.get(sid)==full_hash)) and report['matched'] and not CLOSED_PATTERN.search(body):
            state['sources'][sid]['approvedHash']=full_hash
        baseline=state['sources'][sid].get('approvedHash')
        if sid in entries or s.get('record'):
            record=entries.get(sid,dict(s.get('record',{})))
            explicit=record.get('expiresOn')
            if explicit and day>explicit:
                record['status']='expired';state['archive'].setdefault(sid,{'reason':'explicit_expiry','date':day})
            elif record.get('status') in ('closed','expired'):
                # Do not resurrect terminal IDs automatically.
                state['archive'].setdefault(sid,{'reason':'terminal','date':day})
            elif CLOSED_PATTERN.search(body):
                # Text may refer to other offers. Only curated exact closure rule may close.
                closure=s.get('closurePattern')
                if closure and re.search(closure,body,re.I):
                    record['status']='closed';state['archive'].setdefault(sid,{'reason':'explicit_closure','date':day})
                else:record['status']='review'
            elif report['matched'] and baseline==full_hash:
                record['status']='open';record['lastChecked']=day;record['reviewBy']=future(day,int(s.get('reviewDays',14)))
                report['outcome']='verified_unchanged'
            else:record['status']='review';report['outcome']='changed_or_unverified'
            if sid in entries or record.get('status')=='open':entries[sid]=record
            if record.get('status')=='open':private_links[sid]={'sourceUrl':r['url'],'sourceKind':'official','directContact':{'website':r['url']}}
        contacts=approved_contacts(p,s,r['url'])
        for cu in s.get('contactPages',[]):
            cr=fetcher.fetch(cu,allowed)
            if cr['result']=='ok':contacts+=approved_contacts(parse_html(cr['body']),s,cr['url'])
        for c in contacts:
            if sid in private_links:
                dest=private_links[sid]['directContact']
                if c['kind']=='email':dest.setdefault('email',c['value'])
                elif c['kind']=='form':dest['website']=c['value']
                elif c['kind']=='whatsapp':dest.setdefault('whatsapp','https://wa.me/'+re.sub(r'\D','',c['value']))
            key=digest(urlsplit(u).hostname.removeprefix('www.')+'\x00'+c['kind']+'\x00'+c['value'].lower())[:24]
            item=handoff.setdefault(key,{'id':key,'businessOrigin':origin(u),'contact':c,'sourceIds':[],
                                         'action':'Clubika registration invitation','status':'review_history_and_approval_before_drafting'})
            if sid not in item['sourceIds']:item['sourceIds'].append(sid)
        if discover:
            discovery=[(r['url'],r['body'])]
            for path in s.get('discoveryPages',[])[:3]:
                dr=fetcher.fetch(path,allowed)
                if dr['result']=='ok':discovery.append((dr['url'],dr['body']))
            for du,db in discovery:
                for candidate in discovered_links(du,db,allowed):
                    candidate_urls[candidate]={'sourceId':sid,'sourceIndexUrl':du,'routeAccess':'official_public_page'}
    for sid,record in entries.items():
        if sid not in seen_source and record['status']=='open':record['status']='review'
        if record.get('status') in ('closed','expired'):state['archive'].setdefault(sid,{'reason':'terminal','date':day})
        if record.get('expiresOn') and day>record['expiresOn']:
            record['status']='expired';state['archive'].setdefault(sid,{'reason':'explicit_expiry','date':day})
            private_links.pop(sid,None)
        if record.get('status')=='open' and (day>record['reviewBy'] or record['lastChecked']>day or sid not in private_links):record['status']='review';private_links.pop(sid,None)
    publ={'schemaVersion':2,'entries':[public_record(entries[x]) for x in sorted(entries)]}
    active=sum(e['status']=='open' and e['lastChecked']<=day<=e['reviewBy'] and (not e['expiresOn'] or day<=e['expiresOn']) for e in publ['entries'])
    known=set()
    for s in registry['sources']:
        if not s.get('url') or not s['url'].startswith('https://'):continue
        try:known.add(canonical(s['url']))
        except ValueError:continue  # Invalid/unsupported registry rows cannot abort the entire dry-run.
    candidates=[{'id':'candidate-'+digest(u)[:20],'url':u,'status':'unverified_discovery',**candidate_urls[u]} for u in sorted(set(candidate_urls)-known)]
    return {'public':publ,'privateLinks':private_links,'state':state,'sourceStatus':status,'handoff':list(handoff.values()),
            'discovery':candidates,'counts':{'total':len(entries),'active':active,'inactive':len(entries)-active,'archived':len(state['archive'])}}

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--registry',required=True);ap.add_argument('--catalog',required=True);ap.add_argument('--private-out',required=True)
    ap.add_argument('--day',default=today());ap.add_argument('--approve',action='append',default=[],metavar='ID=SHA256',help='operator-reviewed exact observed hash; never use in unattended schedule')
    ap.add_argument('--discover',action='store_true');args=ap.parse_args()
    out=Path(args.private_out).resolve()
    # All outputs staged outside the checkout, never automatically published.
    repo=Path(__file__).resolve().parents[2]
    if out==repo or repo in out.parents:ap.error('private output must be outside public repository')
    prior=read_json(out/'state.json') if (out/'state.json').exists() else {}
    registry=read_json(args.registry);fetcher=Fetcher();prefetch(registry,fetcher,args.discover)
    result=run(registry,read_json(args.catalog),prior,fetcher,args.day,dict(x.split('=',1) for x in args.approve),args.discover)
    for key,value in result.items():write_json(out/(key+'.json'),value)
    print(json.dumps({'counts':result['counts'],'sources':len(result['sourceStatus']),
                      'outcomes':{x:sum(y['outcome']==x for y in result['sourceStatus']) for x in sorted({y['outcome'] for y in result['sourceStatus']})},
                      'handoff':len(result['handoff']),'discovered':len(result['discovery'])},indent=2))
if __name__=='__main__':main()
