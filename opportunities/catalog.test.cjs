'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const D=JSON.parse(fs.readFileSync(path.join(__dirname,'catalog.json'),'utf8')),js=fs.readFileSync(path.join(__dirname,'catalog.js'),'utf8');
class Node {constructor(tag='div'){this.tag=tag;this.children=[];this.textContent='';this.value='';this.hidden=true;this.events={};}append(...c){this.children.push(...c)}replaceChildren(...c){this.children=c}addEventListener(k,fn){this.events[k]=fn}}
async function boot({lang='en',now='2026-12-30T22:30:00Z',data=D,homepage=false,fail=false}={}){
 const counters=Object.fromEntries(['active','total','hosted','inquiry','archived'].map(k=>[k,new Node()])),nodes=Object.fromEntries(['op-grid','op-country','op-type','op-results'].map(k=>[k,new Node()]));
 const document={documentElement:{lang},getElementById:id=>homepage?null:nodes[id],querySelectorAll:s=>{const m=s.match(/data-op-count="([^"]+)"/);return m&&counters[m[1]]?[counters[m[1]]]:[]},createElement:t=>new Node(t)};
 class FixedDate extends Date{static now(){return Date.parse(now)}}
 vm.runInNewContext(js,{document,Date:FixedDate,fetch:()=>fail?Promise.reject(new Error('blocked')):Promise.resolve({ok:true,json:async()=>data}),console});
 await new Promise(r=>setImmediate(r));
 return {counts:Object.fromEntries(Object.entries(counters).map(([k,v])=>[k,v.textContent])),nodes};
}
test('unique public IDs and valid required provenance',()=>{assert.equal(D.entries.length,11);assert.equal(new Set(D.entries.map(x=>x.id)).size,11);for(const x of D.entries){assert.ok(!Object.hasOwn(x,"url"));assert.ok(!JSON.stringify(x).includes("https://"));assert.ok(x.lastChecked&&x.reviewBy&&x.firstSeen);assert.ok(x.benefit.en&&x.benefit.ru&&x.requirements.en&&x.requirements.ru)}});
test('ICT day counters and English cards',async()=>{const x=await boot();assert.deepEqual(x.counts,{active:'11',total:'11',hosted:'7',inquiry:'4',archived:'0'});assert.equal(x.nodes['op-grid'].children.length,11);assert.equal(x.nodes['op-grid'].children[0].children.at(-1).href,'/clubika-hospitality/account/?opportunity='+D.entries[0].id)});
test('localized cards and filters',async()=>{const x=await boot({lang:'ru'}),n=x.nodes;n['op-country'].value='LA';n['op-country'].events.change();assert.equal(n['op-grid'].children.length,3);n['op-country'].value='TH';n['op-type'].value='inquiry';n['op-type'].events.change();assert.equal(n['op-grid'].children.length,4);n['op-country'].value='VN';n['op-country'].events.change();assert.match(n['op-grid'].children[0].textContent,/Нет совпадений/);n['op-type'].value='';n['op-type'].events.change();assert.equal(n['op-grid'].children.length,1)});
test('homepage uses same source and does not need grid',async()=>{const x=await boot({homepage:true});assert.equal(x.counts.active,'11');assert.equal(x.counts.total,'11')});
test('overdue records stay in historical count only',async()=>{const x=await boot({now:'2027-01-14T17:00:00Z'});assert.equal(x.counts.active,'0');assert.equal(x.counts.total,'11');assert.equal(x.counts.archived,'11')});
test('closed, expired and duplicate rows never inflate active',async()=>{let data=structuredClone(D);data.entries[0].status='closed';data.entries[1].expiresOn='2026-12-30';data.entries.push(data.entries[0]);const x=await boot({data});assert.equal(x.counts.active,'9');assert.equal(x.counts.total,'11');assert.equal(x.counts.archived,'2')});
test('network failure does not fabricate zero',async()=>{const x=await boot({fail:true});assert.equal(x.counts.active,'');assert.match(x.nodes['op-results'].textContent,/could not load/)});

test("Russian CTA is account route; no raw source links",async()=>{const x=await boot({lang:"ru"});for(const card of x.nodes["op-grid"].children){const c=card.children.at(-1);assert.match(c.href,/^\/clubika-hospitality\/ru\/account\/\?opportunity=/);assert.match(c.textContent,/Войти/);assert.ok(!c.target)}});
