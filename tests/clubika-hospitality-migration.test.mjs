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
test('account remains disabled with preview noindex and exact production public config, not QA',()=>{assert.match(read('clubika-hospitality/config.js'),/accountMode:'disabled'/);const ctx={window:{}};vm.runInNewContext(read('clubika-hospitality/config.js'),ctx);const cfg=ctx.window.CLUBIKA_PILOT_CONFIG;assert.equal(cfg.accountMode,'disabled');assert.equal(cfg.accountAllowedOrigin,'https://clubika.online');assert.equal(cfg.accountApiBase,'https://clubika-hospitality.sheepoff.workers.dev');assert.equal(cfg.turnstileSiteKey,'0x4AAAAAAHAsHO3wDs_9QZWu');assert.doesNotMatch(read('clubika-hospitality/config.js'),/clubika-pilot-accounts|pages\.dev|SECRET|1x0000/);assert.match(html,/noindex,nofollow/);assert.match(account,/noindex,nofollow/);});
test('portfolio assets exact original branch git blob',()=>{for(const [name,sha] of [['ireen.webp','bb076121b06585536ce771f6c8c786395afe675c'],['le-charme.webp','e20f7f13ed37e4beecdebde573656ee284f108da'],['favicon.png','ba2e44ae11df51d8e190b5eae74f458bf47d13af']]){const buf=readFileSync(resolve(root,'clubika-hospitality',name));const digest=createHash('sha1').update('blob '+buf.length+'\0').update(buf).digest('hex');assert.equal(digest,sha);}});

test('marketplace legal notices separately linked to affirmative consent; prior retention promise removed',()=>{for(const doc of [html,account]){assert.match(doc,/href="\/clubika-hospitality\/terms\//);assert.match(doc,/href="\/clubika-hospitality\/privacy\//);assert.match(doc,/I agree to the marketplace terms/);assert.doesNotMatch(doc,/90 days/);}assert.match(read('clubika-hospitality/terms/index.html'),/not a confirmed stay/);assert.match(read('clubika-hospitality/privacy/index.html'),/Cloudflare/);assert.ok(existsSync(resolve(root,'clubika-hospitality/legal.css')));});
test('signed-in marketplace list and stats pass bearer auth to transport',()=>{const code=read('clubika-hospitality/account.js');assert.match(code,/api\('\/marketplace\/tasks'\+\(query\.size\?'\?'\+query:''\),\{privateRequest:true\}\)/);assert.match(code,/api\('\/marketplace\/stats',\{privateRequest:true\}\)/);});

test('owner controls require server capability flags and check real versioned receipts',()=>{const js=read('clubika-hospitality/account.js');for(const flag of ['canClose','canCancel','canEditPublished'])assert.match(js,new RegExp(flag+'===true'));assert.match(js,/d\.version<=item\.version/);assert.match(js,/publicationStatus!=='closed'/);assert.match(js,/Editing this task removes it from the public list/);});
test('chat polling is scoped to open visible active conversation and stopped on close/logout/background',()=>{const js=read('clubika-hospitality/account.js');assert.match(js,/setInterval\(\(\)=>\{if\(!document\.hidden&&\$\('chat-dialog'\)\.open&&token\)loadMessages\(\);\},20000\)/);assert.match(js,/visibilitychange/);assert.match(js,/stopChatPolling\(\); chatEpoch\+\+/);assert.match(js,/chatCursor=m\.seq/);assert.match(js,/addEventListener\('close',\(\)=>\{stopChatPolling/);});

test('all deployed browser scripts parse',()=>{for(const name of ['clubika-hospitality/account.js','clubika-hospitality/brief.js','clubika-hospitality/config.js','clubika-hospitality/legacy-anchors.js'])assert.doesNotThrow(()=>new vm.Script(read(name),{filename:name}));});

test('production and QA origin / backend pairing rejects cross-environment requests; localhost only same-origin',()=>{
 for(const [filename,end] of [['clubika-hospitality/account.js','\nconst fullEndpoint'],['clubika-hospitality/brief.js','\n  const securityMode']]){
  const js=read(filename);const pair=js.slice(js.indexOf('function accountBaseFor'),js.indexOf(end));const f=vm.runInNewContext(pair+'\naccountBaseFor',{URL});
  const prod='https://clubika.online',prodApi='https://clubika-hospitality.sheepoff.workers.dev',qa='https://hospitality-qa-20261225.clubika-hotels.pages.dev',qaApi='https://clubika-pilot-accounts.sheepoff.workers.dev';
  assert.equal(f(prod,prodApi),prodApi+'/api/pilot');assert.equal(f(qa,qaApi),qaApi+'/api/pilot');assert.equal(f(prod,qaApi),null);assert.equal(f(qa,prodApi),null);assert.equal(f('https://bad.invalid',prodApi),null);assert.equal(f('https://clubika-hotels.pages.dev',qaApi),null);assert.equal(f('http://localhost:3000','http://localhost:3000'),'http://localhost:3000/api/pilot');assert.equal(f('http://localhost:3000',qaApi),null);assert.equal(f(prod,'https://example.invalid'),null);
 }
});
test('account-enabled home switches both host/traveler cards and availability, no duplicate forms or network requests',()=>{
 const node=(role)=>({hidden:true,dataset:{accountRole:role},href:'',addEventListener:()=>{},setAttribute:()=>{},textContent:''});
 const entries=[node(),node(),node()],manual=[node(),node(),node()],forms=[{hidden:false},{hidden:false}],links=[node('host'),node('traveler')],pause=node();manual.forEach(x=>x.hidden=false);
 const selections={'form[data-role]':forms,'[data-account-role]':links,'[data-account-entry],[data-account-availability]':entries,'[data-manual-copy],[data-manual-availability]':manual,'[data-slide]':[node(),node(),node()],'[data-show]':[node(),node(),node()]};
 const window={CLUBIKA_PILOT_CONFIG:{mode:'email-draft',accountMode:'enabled',accountAllowedOrigin:'https://clubika.online',accountApiBase:'https://clubika-hospitality.sheepoff.workers.dev',turnstileSiteKey:'public-key'}};
 vm.runInNewContext(read('clubika-hospitality/brief.js'),{URL,window,location:{origin:'https://clubika.online'},document:{documentElement:{lang:'en'},querySelectorAll:s=>selections[s]||[],querySelector:s=>s==='#pause'?pause:null},matchMedia:()=>({matches:true}),clearInterval:()=>{},setInterval:()=>{throw Error('unexpected rotation')},fetch:()=>{throw Error('unexpected request')}});
 assert.ok(entries.every(x=>!x.hidden));assert.ok(manual.every(x=>x.hidden));assert.ok(forms.every(x=>x.hidden));assert.deepEqual(links.map(x=>x.href),['/clubika-hospitality/account/?role=host','/clubika-hospitality/account/?role=traveler']);
});
test('account-enabled RU home routes entries to the RU account namespace',()=>{
 const node=(role)=>({hidden:true,dataset:{accountRole:role},href:'',addEventListener:()=>{},setAttribute:()=>{},textContent:''});
 const links=[node('host'),node('traveler')],pause=node();
 const window={CLUBIKA_PILOT_CONFIG:{mode:'email-draft',accountMode:'enabled',accountAllowedOrigin:'https://clubika.online',accountApiBase:'https://clubika-hospitality.sheepoff.workers.dev',turnstileSiteKey:'public-key'}};
 vm.runInNewContext(read('clubika-hospitality/brief.js'),{URL,window,location:{origin:'https://clubika.online'},document:{documentElement:{lang:'ru'},querySelectorAll:s=>s==='[data-account-role]'?links:[],querySelector:s=>s==='#pause'?pause:null},matchMedia:()=>({matches:true}),clearInterval:()=>{},setInterval:()=>{throw Error('unexpected rotation')},fetch:()=>{throw Error('unexpected request')}});
 assert.deepEqual(links.map(x=>x.href),['/clubika-hospitality/ru/account/?role=host','/clubika-hospitality/ru/account/?role=traveler']);
});
test('every runtime UI string in account and brief scripts has a Russian dictionary entry',()=>{
 const i18n=read('clubika-hospitality/i18n.js');
 const dict=new Set([...i18n.matchAll(/"([^"]*)":/g)].map(m=>m[1]));
 assert.ok(dict.size>=150,'RU dictionary unexpectedly small: '+dict.size);
 for(const name of ['clubika-hospitality/account.js','clubika-hospitality/brief.js']){
  const used=[...new Set([...read(name).matchAll(/\bt\('([^']+)'\)/g)].map(m=>m[1]))];
  assert.deepEqual(used.filter(k=>!dict.has(k)),[],name+' has untranslated UI strings');
 }
 for(const v of ['hotel','guesthouse','hostel','cafe','restaurant','tour_operator','wellness','other'])assert.ok(dict.has(v),'missing RU business type '+v);
});
test('frontend security mode is fail closed: OTP omits Turnstile entirely, managed demands a real site key',()=>{
 const js=read('clubika-hospitality/account.js');
 assert.match(js,/const securityMode=config\.accountSecurity===undefined\?'managed':config\.accountSecurity;/);
 assert.match(js,/const emailOtp=securityMode==='email-otp';/);
 assert.match(js,/const securityConfigured=emailOtp\|\|\(securityMode==='managed'&&typeof config\.turnstileSiteKey==='string'&&config\.turnstileSiteKey\.length>0\);/);
 assert.match(js,/\.\.\.\(emailOtp\?\{website:value\(form,'website'\)\}:\{turnstileToken:challenge\}\)/);
 assert.match(js,/if\(!emailOtp&&!challenge\)\{status\(\$\('auth-status'\),t\('Complete the security check first\.'\),true\);return;\}/);
 assert.match(js,/if\(emailOtp\)\{\$\('auth-challenge'\)\.hidden=true;return;\}/);
 assert.ok(js.indexOf("if(emailOtp){$('auth-challenge').hidden=true;return;}")<js.indexOf('challenges.cloudflare.com'),'OTP mode must return before any Turnstile script load');
});
test('root indexability prepared but guarded; accurate case wording and responsive CSS',()=>{assert.match(html,/rel="canonical" href="https:\/\/clubika\.online\/"/);assert.match(html,/property="og:image" content="https:\/\/clubika\.online\/clubika-hospitality\/ireen\.webp"/);assert.match(html,/noindex,nofollow/);assert.match(html,/Browse published opportunities in your account/);assert.doesNotMatch(html,/prototype|not the live studio booking system|demo/i);const css=read('clubika-hospitality/style.css');assert.match(css,/@media\(max-width:700px\)/);assert.match(css,/grid-template-columns:minmax\(0,1fr\)/);assert.match(css,/\.account-entry>\.button\{width:100%/);});
