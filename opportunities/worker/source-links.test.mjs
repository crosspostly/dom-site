import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorker} from './source-links.mjs';
const SITE='https://clubika.online', TOKEN='fixture-token-that-is-long-enough', GATE='https://gate.invalid/source/example';
const env={LINKS_JSON:JSON.stringify({example:{sourceUrl:'https://example.invalid/source',sourceKind:'official',directContact:{website:'https://example.invalid/source'}}})};
const data={entries:[{id:'example',status:'open',lastChecked:'2026-12-31',reviewBy:'2027-01-14',expiresOn:null}]};
function mock({authStatus=200,identity={email:'qa@example.invalid'},catalogue=data,fail=false}={}){
 const calls=[];
 const requestFetch=async(url,opts)=>{
   calls.push({url,opts});
   if(url.includes('account/me')){
    if(fail)throw new Error('unavailable');
    return Response.json(identity,{status:authStatus});
   }
   return Response.json(catalogue);
 };
 const instance=createWorker({clock:()=>Date.parse("2026-12-31T00:00:00Z"),requestFetch});
 function go({url=GATE,origin=SITE,token=TOKEN,method='GET',binding=env}={}){
  const h={};if(origin)h.Origin=origin;if(token)h.Authorization='Bearer '+token;
  return instance.fetch(new Request(url,{method,headers:h}),{...binding,ACCOUNT_SERVICE:{fetch:requestFetch}});
 }
 return {go,calls};
}
test('anonymous request cannot look up private sources',async()=>{const {go,calls}=mock();const r=await go({token:null});assert.equal(r.status,401);assert.equal(calls.length,0);assert.ok(!(await r.text()).includes('example.invalid/source'));assert.match(r.headers.get('cache-control'),/no-store/)});
test('wrong origin rejected before any upstream call',async()=>{const {go,calls}=mock();const r=await go({origin:'https://evil.invalid'});assert.equal(r.status,403);assert.equal(calls.length,0);assert.equal(r.headers.get('access-control-allow-origin'),null)});
test('CORS preflight discloses no URL',async()=>{const {go,calls}=mock();const r=await go({method:'OPTIONS',token:null});assert.equal(r.status,204);assert.equal(calls.length,0);assert.equal(await r.text(),'');assert.equal(r.headers.get('access-control-allow-origin'),SITE)});
test('expired or unregistered bearer denied',async()=>{const {go,calls}=mock({authStatus:401});const r=await go();assert.equal(r.status,401);assert.equal(calls.length,1);assert.ok(!(await r.text()).includes('example.invalid/source'))});
test('upstream failure fails closed',async()=>{const {go,calls}=mock({fail:true});assert.equal((await go()).status,503);assert.equal(calls.length,1)});
test('auth status 200 without verified identity fails closed',async()=>{const {go,calls}=mock({identity:{}});assert.equal((await go()).status,503);assert.equal(calls.length,1)});
test('authenticated user receives one exact URL; header scoped to auth',async()=>{const {go,calls}=mock();const r=await go();assert.equal(r.status,200);assert.deepEqual(await r.json(),{sourceUrl:'https://example.invalid/source',sourceKind:'official',directContact:{website:'https://example.invalid/source'}});assert.equal(calls.length,2);assert.equal(calls[0].opts.headers.Authorization,'Bearer '+TOKEN);assert.ok(!('Authorization' in calls[1].opts.headers));assert.match(r.headers.get('cache-control'),/no-store/)});
test('expired and withdrawn sources return no URL',async()=>{for(const record of [{...data.entries[0],reviewBy:'2026-12-30'},{...data.entries[0],status:'closed'},{...data.entries[0],expiresOn:'2026-12-30'}]){let {go}=mock({catalogue:{entries:[record]}});assert.equal((await go()).status,404)}});
test('unknown ID and unsafe mapping fail closed',async()=>{const {go}=mock();assert.equal((await go({url:'https://gate.invalid/source/absent'})).status,404);assert.equal((await go({binding:{LINKS_JSON:'{"example":"javascript:alert(1)"}'}})).status,503)});
test('no open redirect/GET query/method confusion',async()=>{const {go,calls}=mock();assert.equal((await go({url:GATE+'?redirect=https://evil.invalid'})).status,404);assert.equal((await go({url:'https://gate.invalid/source/example%2Fother'})).status,404);assert.equal((await go({method:'POST'})).status,405);assert.equal(calls.length,0)});
test('duplicate/removed catalogue entry not returned',async()=>{for(const entries of [[],[data.entries[0],data.entries[0]]]){const {go}=mock({catalogue:{entries}});assert.equal((await go()).status,404)}});

test("production call requires service binding, never falls back to public authentication URL",async()=>{const worker=createWorker({requestFetch:async()=>{throw new Error("must not call fetch")}});const r=await worker.fetch(new Request(GATE,{headers:{Origin:SITE,Authorization:"Bearer "+TOKEN}}),env);assert.equal(r.status,503)});

test('directory is discovery only; distinct verified contact is returned only after native auth',async()=>{const {go}=mock();const directory={sourceUrl:'https://directory.invalid/listing',sourceKind:'directory-discovery',directContact:{website:'https://business.invalid/contact',email:'hello@business.invalid',phone:'+12025550123',whatsapp:'https://wa.me/12025550123'}};const binding={LINKS_JSON:JSON.stringify({example:directory})};assert.equal((await go({binding,token:null})).status,401);const ok=await go({binding});assert.equal(ok.status,200);assert.deepEqual(await ok.json(),directory);directory.directContact={};assert.equal((await go({binding:{LINKS_JSON:JSON.stringify({example:directory})}})).status,503);});
test('unknown source kind and malformed private contacts fail closed',async()=>{for(const r of [{sourceKind:'unknown',sourceUrl:'https://example.invalid/'},{sourceKind:'directory-discovery',sourceUrl:'https://example.invalid/',directContact:{email:'bad@x?body=evil'}},{sourceKind:'directory-discovery',sourceUrl:'https://example.invalid/',directContact:{whatsapp:'https://wa.me/12025550123?text=unexpected'}}]){const {go}=mock();assert.equal((await go({binding:{LINKS_JSON:JSON.stringify({example:r})}})).status,503);}});


// Coherent KV reader regressions (synthetic public-only fixtures).
const full={...data.entries[0],name:'Example hotel',country:'TH',city:{en:'Pattaya',ru:'Паттайя'},kind:'hosted',benefit:{en:'Stay possible',ru:'Возможно проживание'},requirements:{en:'Photo portfolio',ru:'Фотопортфолио'},firstSeen:'2026-12-30'};
const fixtureCurrent={schemaVersion:1,runId:'coherent-fixture',generatedOn:'2026-12-31',publicCatalog:{schemaVersion:2,entries:[full]},privateLinks:JSON.parse(env.LINKS_JSON),state:{sources:{example:{approvedHash:'internal-fixture'}}},counts:{total:1},handoff:[{contact:'fixture-contact@example.invalid'}]};
function snapshotMock({snapshot=fixtureCurrent,second=null,authStatus=200,enabled='true'}={}){
 let reads=0,auths=0,staticReads=0; const kv={async get(key,opts){assert.equal(key,'current');assert.deepEqual(opts,{type:'json'});reads++;return structuredClone(reads===1?snapshot:second??snapshot)}};
 const instance=createWorker({clock:()=>Date.parse('2026-12-31T00:00:00Z'),requestFetch:async()=>{staticReads++;throw Error('legacy fetch not expected')}});
 const binding={...env,COHERENT_SNAPSHOT_ENABLED:enabled,OPPORTUNITY_STORE:kv,ACCOUNT_SERVICE:{fetch:async()=>{auths++;return Response.json({email:'qa@example.invalid'},{status:authStatus})}}};
 function fetchRequest(path='/source/example',token=TOKEN,origin=SITE,method='GET'){const headers={};if(origin)headers.Origin=origin;if(token)headers.Authorization='Bearer '+token;return instance.fetch(new Request('https://gate.invalid'+path,{method,headers}),binding)}
 return {fetchRequest,counts:()=>({reads,auths,staticReads})};
}
test('opt-in coherent public projection excludes private source/registry/state/handoff keys',async()=>{let {fetchRequest,counts}=snapshotMock();let r=await fetchRequest('/catalog/v2',null);assert.equal(r.status,200);assert.deepEqual(await r.json(),fixtureCurrent.publicCatalog);assert.deepEqual(counts(),{reads:1,auths:0,staticReads:0});assert.match(r.headers.get('cache-control'),/no-store/);});
test('public coherent route disabled by default',async()=>{let {fetchRequest,counts}=snapshotMock({enabled:'false'});assert.equal((await fetchRequest('/catalog/v2',null)).status,404);assert.deepEqual(counts(),{reads:0,auths:0,staticReads:0})});
test('anonymous coherent source never reads KV or auth',async()=>{let {fetchRequest,counts}=snapshotMock();assert.equal((await fetchRequest('/source/example',null)).status,401);assert.deepEqual(counts(),{reads:0,auths:0,staticReads:0})});
test('invalid session does not read current private snapshot',async()=>{let {fetchRequest,counts}=snapshotMock({authStatus:401});assert.equal((await fetchRequest()).status,401);assert.deepEqual(counts(),{reads:0,auths:1,staticReads:0})});
test('authenticated link reads one coherent snapshot and no separate static metadata',async()=>{const next=structuredClone(fixtureCurrent);next.publicCatalog.entries[0].status='closed';delete next.privateLinks.example;let {fetchRequest,counts}=snapshotMock({second:next});let r=await fetchRequest();assert.equal(r.status,200);assert.deepEqual(await r.json(),fixtureCurrent.privateLinks.example);assert.deepEqual(counts(),{reads:1,auths:1,staticReads:0})});
test('closed or stale metadata in coherent snapshot rejects active private URL',async()=>{for(const patch of [{status:'closed'},{reviewBy:'2026-12-30'},{expiresOn:'2026-12-30'}]){const s=structuredClone(fixtureCurrent);Object.assign(s.publicCatalog.entries[0],patch);let {fetchRequest}=snapshotMock({snapshot:s});assert.equal((await fetchRequest()).status,404)}});
test('unsafe metadata fails closed without reflecting URLs, emails or unknown fields',async()=>{for(const patch of [{benefit:{en:'https://secret.example.invalid',ru:'Секрет'}},{name:'secret@example.invalid'},{requirements:{en:'ok',ru:'ок',email:'secret@example.invalid'}},{sourceUrl:'https://secret.example.invalid'},{name:'+12025550123'},{firstSeen:'2026-99-99'}]){const s=structuredClone(fixtureCurrent);Object.assign(s.publicCatalog.entries[0],patch);let {fetchRequest}=snapshotMock({snapshot:s});let r=await fetchRequest('/catalog/v2',null);assert.equal(r.status,503);assert.deepEqual(await r.json(),{error:'catalog_unavailable'})}});
test('missing or bad current snapshot fails closed, never falls back',async()=>{for(const s of [null,{...fixtureCurrent,schemaVersion:99},{...fixtureCurrent,privateLinks:null},{...fixtureCurrent,publicCatalog:{schemaVersion:2,entries:[full,full]}}]){let {fetchRequest,counts}=snapshotMock({snapshot:s});assert.equal((await fetchRequest('/catalog/v2',null)).status,503);assert.equal(counts().staticReads,0);assert.equal((await fetchRequest()).status,503)}});
test('wrong-origin coherent public request gets no snapshot access',async()=>{let {fetchRequest,counts}=snapshotMock();assert.equal((await fetchRequest('/catalog/v2',null,'https://evil.invalid')).status,403);assert.equal(counts().reads,0)});
test('coherent preflight exposes policy only and no private data',async()=>{let {fetchRequest,counts}=snapshotMock();let r=await fetchRequest('/catalog/v2',null,SITE,'OPTIONS');assert.equal(r.status,204);assert.equal(await r.text(),'');assert.equal(counts().reads,0);});
