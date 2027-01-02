import assert from 'node:assert/strict';
import {test} from 'node:test';
import worker,{one,tick} from './cron-worker.mjs';
import {createHash} from 'node:crypto';
class KV {constructor(obj={}){this.m=new Map(Object.entries(obj));this.w=[]}async get(k){const v=this.m.get(k);return v===undefined?null:structuredClone(v)}async put(k,v){const o=JSON.parse(v);this.m.set(k,o);this.w.push(k)}async delete(k){this.m.delete(k)}}
const URL='https://example.invalid/creators';
const item={id:'a',name:'A',country:'TH',city:{en:'T',ru:'Т'},kind:'hosted',benefit:{en:'stay',ru:'жильё'},requirements:{en:'photos',ru:'фото'},firstSeen:'2026-12-20',lastChecked:'2026-12-20',reviewBy:'2027-01-03',status:'open',expiresOn:null};
const source={id:'a',adapter:'official_page',url:URL,origins:['https://example.invalid'],markers:[['hosted stay'],['photos']],contacts:[{kind:'email',value:'info@example.invalid'}],record:item};
const body='Hosted stay photos info@example.invalid';
const hash=createHash('sha256').update(body).digest('hex');
const base={schemaVersion:1,runId:'seed',publicCatalog:{schemaVersion:2,entries:[item]},privateLinks:{a:{sourceUrl:URL,sourceKind:'official',directContact:{website:URL}}},state:{sources:{a:{parserVersion:'worker-html-v1',approvedHash:hash}},archive:{}}};
const at=Date.parse('2026-12-31T00:00:00Z');
function fetcher(text=body,robots='User-agent: *\nAllow: /\n',status=200){let calls=[];const f=async(url)=>{calls.push(url);if(url.endsWith('/robots.txt'))return new Response(robots,{headers:{'content-type':'text/plain'}});return new Response(text,{status,headers:{'content-type':'text/html'}})};f.calls=calls;return f}
function fixture(src=[source],seed=base,flag='false'){const kv=new KV({registry:{version:'1',sources:src},current:seed});return {env:{OPPORTUNITY_STORE:kv,PUBLISH_ENABLED:flag},kv}}
test('official hash exact, contact private',async()=>{let r=await one(source,base.state.sources.a,'2026-12-31',fetcher());assert.equal(r.verified,true);assert.equal(r.contacts[0].sourceUrl,URL)});
test('robots deny before content fetch',async()=>{let f=fetcher(body,'User-agent: *\nDisallow: /creators\n');let r=await one(source,null,'2026-12-31',f);assert.equal(r.outcome,'robots_disallowed');assert.equal(f.calls.length,1)});
test('changed/unknown hash is review',async()=>{let r=await one(source,base.state.sources.a,'2026-12-31',fetcher(body+' changed'));assert.equal(r.verified,false)});
test('stage only, atomic full snapshot and duplicate skip',async()=>{let {env,kv}=fixture();let r=await tick(env,at,fetcher());assert.equal(r.published,false);assert.equal((await kv.get('current')).runId,'seed');let s=await kv.get('staged');assert.equal(s.counts.active,1);assert.equal(s.privateLinks.a.directContact.email,'info@example.invalid');assert.ok(!JSON.stringify(s.publicCatalog).includes(URL));assert.equal((await tick(env,at,fetcher())).status,'duplicate_skipped')});
test('explicit publisher writes full single coherent current',async()=>{let {env,kv}=fixture([source],base,'true');await tick(env,at,fetcher());let s=await kv.get('current');assert.equal(s.publicCatalog.entries[0].lastChecked,'2026-12-31');assert.ok(s.privateLinks.a);assert.equal(kv.w.filter(k=>k==='current').length,1)});
test('expired retained but no link',async()=>{let expired=structuredClone(base);expired.publicCatalog.entries[0].expiresOn='2026-12-30';let {env,kv}=fixture([source],expired);await tick(env,at,fetcher());let s=await kv.get('staged');assert.equal(s.counts.total,1);assert.equal(s.counts.archived,1);assert.equal(s.publicCatalog.entries[0].status,'expired');assert.equal(s.privateLinks.a,undefined)});
test('two sources take two ticks, no partial public change',async()=>{let s2={...source,id:'b',url:'https://example.invalid/other',record:{...item,id:'b'}};let {env,kv}=fixture([source,s2]);let r=await tick(env,at,fetcher());assert.equal(r.status,'partial');assert.equal(await kv.get('staged'),null);r=await tick(env,at+15*60000,fetcher());assert.equal(r.status,'staged');assert.equal((await kv.get('staged')).counts.total,1)});
test('native index is private candidate, not offer',async()=>{let s={...source,adapter:'public_index',automatedFetchPermitted:true,automationPermissionEvidence:'https://example.invalid/terms',linkPattern:'/positions/[0-9]+',routeAccess:'paid native contact',record:undefined};let r=await one(s,null,'2026-12-31',fetcher('<a href="/positions/1">listing</a>'));assert.equal(r.candidates[0].routeAccess,'paid native contact');assert.equal(r.verified,undefined)});
test('404 source not falsely closed and no public endpoint',async()=>{let {env,kv}=fixture();await tick(env,at,fetcher(body,'User-agent: *\nAllow: /',404));let s=await kv.get('staged');assert.equal(s.publicCatalog.entries[0].status,'review');assert.equal(s.counts.archived,0);assert.equal(worker.fetch().status,404)});

test('public platform index denied before network unless explicit permission and evidence',async()=>{
 const s={...source,adapter:'public_index',linkPattern:'/positions/[0-9]+'};
 const f=fetcher('<a href="/positions/1">Listing</a>');
 const r=await one(s,null,'2026-12-31',f);
 assert.equal(r.outcome,'access_not_authorized');assert.equal(f.calls.length,0);
 const {env,kv}=fixture([s]);
 await assert.rejects(tick(env,at,f),/empty source registry/);
 assert.equal(f.calls.length,0);assert.equal(await kv.get('staged'),null);
 const incomplete=await one({...s,automatedFetchPermitted:true},null,'2026-12-31',f);
 assert.equal(incomplete.outcome,'access_not_authorized');assert.equal(f.calls.length,0);
});
