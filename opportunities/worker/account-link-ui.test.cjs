// Executes the actual account.js link panel functions, independent of browser installation.
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.resolve(__dirname,'../../clubika-hospitality/account.js'),'utf8');
const fixture=source.replace(/\}\)\(\);\s*$/, 'window.ui={loadExternal,clearExternal,setSession(t){token=t;generation++;},getGeneration(){return generation;}};})();');
assert.notEqual(fixture,source);
function boot({lang='en',langQuery='namkhan-creators',fetcher}={}){
 const nodes={};
 const node=id=>nodes[id]||(nodes[id]={hidden:true,textContent:'',removeAttribute(name){delete this[name]}});
 const document={documentElement:{lang},getElementById:node,querySelectorAll:()=>[]};
 const win={CLUBIKA_PILOT_CONFIG:{accountMode:'disabled'}};
 const calls=[];
 vm.runInNewContext(fixture,{window:win,document,URL,URLSearchParams,location:{origin:'https://clubika.online',search:'?opportunity='+encodeURIComponent(langQuery)},fetch:async(...args)=>{calls.push(args);return fetcher?fetcher(...args):{ok:true,status:200,json:async()=>({sourceUrl:'https://example.invalid/verified'})};},console});
 return {ui:win.ui,nodes,calls};
}
test('anonymous panel cannot request or display a link',async()=>{const {ui,nodes,calls}=boot();ui.clearExternal();await ui.loadExternal();assert.equal(calls.length,0);assert.equal(nodes['external-source'].href,undefined);assert.equal(nodes['external-auth-note'].hidden,false)});
test('verified session loads exactly the selected URL; logout removes href',async()=>{const {ui,nodes,calls}=boot({lang:'ru'});ui.clearExternal();ui.setSession('test-token-from-verified-native-session');await ui.loadExternal();assert.equal(calls.length,1);assert.equal(calls[0][0],'https://clubika-opportunity-links.sheepoff.workers.dev/source/namkhan-creators');assert.equal(calls[0][1].headers.Authorization,'Bearer test-token-from-verified-native-session');assert.equal(calls[0][1].cache,'no-store');assert.equal(nodes['external-source'].href,'https://example.invalid/verified');assert.match(nodes['external-opportunity-status'].textContent,/организатор/);ui.setSession(null);ui.clearExternal();assert.equal(nodes['external-source'].href,undefined);assert.equal(nodes['external-source'].hidden,true)});
test('retired source and worker failure keep href absent',async()=>{for(const status of [404,503]){const {ui,nodes}=boot({fetcher:()=>({ok:false,status})});ui.clearExternal();ui.setSession('synthetic-token');await ui.loadExternal();assert.equal(nodes['external-source'].href,undefined);assert.equal(nodes['external-retry'].hidden,status===404)}});
test('response arriving after logout cannot disclose link',async()=>{let reply;const {ui,nodes}=boot({fetcher:()=>new Promise(r=>reply=r)});ui.clearExternal();ui.setSession('synthetic-token');const pending=ui.loadExternal();ui.setSession(null);ui.clearExternal();reply({ok:true,status:200,json:async()=>({sourceUrl:'https://example.invalid/verified'})});await pending;assert.equal(nodes['external-source'].href,undefined);assert.equal(nodes['external-source'].hidden,true)});
test('unsafe response and invalid selected ID fail closed',async()=>{const x=boot({fetcher:()=>({ok:true,status:200,json:async()=>({sourceUrl:'javascript:alert(1)'})})});x.ui.clearExternal();x.ui.setSession('synthetic');await x.ui.loadExternal();assert.equal(x.nodes['external-source'].href,undefined);const y=boot({langQuery:'../other'});y.ui.setSession('synthetic');await y.ui.loadExternal();assert.equal(y.calls.length,0)});
