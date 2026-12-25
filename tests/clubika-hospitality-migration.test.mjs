import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const read=name=>readFileSync(resolve(root,name),'utf8');
const html=read('index.html'), archive=read('studio/index.html'), account=read('clubika-hospitality/account/index.html'), script=read('clubika-hospitality/legacy-anchors.js');
const ids=s=>[...s.matchAll(/\bid=["']([^"']+)/g)].map(x=>x[1]);
function redirect(pathname,hash='',search=''){const seen=[],events={};const location={pathname,hash,search,replace:value=>seen.push(value)};vm.runInNewContext(script,{location,window:{addEventListener:(name,callback)=>events[name]=callback}});return{seen,events,location};}
test('all archived root anchors redirect exactly to existing studio anchors',()=>{for(const id of ids(archive))assert.deepEqual(redirect('/','#'+id,'?source=old').seen,['/studio/?source=old#'+id]);});
test('new home fragments and untrusted paths are unchanged',()=>{for(const id of ids(html))assert.deepEqual(redirect('/','#'+id).seen,[]);for(const h of ['#https://example.invalid','#//example.invalid','#work%20','#unknown',''])assert.deepEqual(redirect('/',h).seen,[]);assert.deepEqual(redirect('/studio/','#work').seen,[]);assert.deepEqual(redirect('/portfolio/','#work').seen,[]);assert.deepEqual(redirect('/index.html','#pricing').seen,['/studio/#pricing']);});
test('hash change from old bookmark asynchronously navigates archive only',()=>{const r=redirect('/','#owner');r.location.hash='#work';r.events.hashchange();assert.deepEqual(r.seen,['/studio/#work']);});
test('all namespaced local script/style/image assets exist',()=>{for(const doc of [html,account])for(const ref of [...doc.matchAll(/(?:href|src)="(\/clubika-hospitality\/[^"#?]+\.(?:png|webp|js|css))"/g)].map(x=>x[1]))assert.ok(existsSync(resolve(root,ref.slice(1))),ref);assert.ok(!html.includes('/favicon.png"')||!html.includes('href="/favicon.png"'));assert.match(html,/href="\/studio\/"/);});
test('account remains disabled with preview noindex, no QA config or Worker host in config',()=>{assert.match(read('clubika-hospitality/config.js'),/accountMode:'disabled'/);assert.doesNotMatch(read('clubika-hospitality/config.js'),/turnstileSiteKey|workers\.dev|pages\.dev/);assert.match(html,/noindex,nofollow/);assert.match(account,/noindex,nofollow/);});
test('portfolio assets exact original branch git blob',()=>{for(const [name,sha] of [['ireen.webp','bb076121b06585536ce771f6c8c786395afe675c'],['le-charme.webp','e20f7f13ed37e4beecdebde573656ee284f108da'],['favicon.png','ba2e44ae11df51d8e190b5eae74f458bf47d13af']]){const buf=readFileSync(resolve(root,'clubika-hospitality',name));const digest=createHash('sha1').update('blob '+buf.length+'\0').update(buf).digest('hex');assert.equal(digest,sha);}});

test('marketplace legal notices separately linked to affirmative consent; prior retention promise removed',()=>{for(const doc of [html,account]){assert.match(doc,/href="\/clubika-hospitality\/terms\//);assert.match(doc,/href="\/clubika-hospitality\/privacy\//);assert.match(doc,/I agree to the marketplace terms/);assert.doesNotMatch(doc,/90 days/);}assert.match(read('clubika-hospitality/terms/index.html'),/not a confirmed stay/);assert.match(read('clubika-hospitality/privacy/index.html'),/Cloudflare/);assert.ok(existsSync(resolve(root,'clubika-hospitality/legal.css')));});
test('signed-in marketplace list and stats pass bearer auth to transport',()=>{const code=read('clubika-hospitality/account.js');assert.match(code,/api\('\/marketplace\/tasks'\+\(query\.size\?'\?'\+query:''\),\{privateRequest:true\}\)/);assert.match(code,/api\('\/marketplace\/stats',\{privateRequest:true\}\)/);});

test('owner controls require server capability flags and check real versioned receipts',()=>{const js=read('clubika-hospitality/account.js');for(const flag of ['canClose','canCancel','canEditPublished'])assert.match(js,new RegExp(flag+'===true'));assert.match(js,/d\.version<=item\.version/);assert.match(js,/publicationStatus!=='closed'/);assert.match(js,/Editing this task removes it from the public list/);});
test('chat polling is scoped to open visible active conversation and stopped on close/logout/background',()=>{const js=read('clubika-hospitality/account.js');assert.match(js,/setInterval\(\(\)=>\{if\(!document\.hidden&&\$\('chat-dialog'\)\.open&&token\)loadMessages\(\);\},20000\)/);assert.match(js,/visibilitychange/);assert.match(js,/stopChatPolling\(\); chatEpoch\+\+/);assert.match(js,/chatCursor=m\.seq/);assert.match(js,/addEventListener\('close',\(\)=>\{stopChatPolling/);});

test('all deployed browser scripts parse',()=>{for(const name of ['clubika-hospitality/account.js','clubika-hospitality/brief.js','clubika-hospitality/config.js','clubika-hospitality/legacy-anchors.js'])assert.doesNotThrow(()=>new vm.Script(read(name),{filename:name}));});
