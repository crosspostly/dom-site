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
