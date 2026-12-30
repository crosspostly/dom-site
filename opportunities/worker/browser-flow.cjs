// Browser integration with fully mocked OTP and source responses. No real account/email or network.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../..');
const SITE='https://clubika.online', AUTH='clubika-hospitality.sheepoff.workers.dev', GATE='clubika-opportunity-links.sheepoff.workers.dev';
const TOKEN='fixture-browser-token-for-qa-only', SOURCE='https://example.invalid/authorized-source';
const mime={'.html':'text/html','.js':'application/javascript','.json':'application/json','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||chromium.executablePath(),headless:true,args:['--no-sandbox']});
 try{
  for(const lang of ['en','ru']){
   let authenticated=false,sourceCalls=0,startCalls=0,verifyCalls=0,accountRequests=0;
   const context=await browser.newContext({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
   await context.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    function json(data,status=200){return route.fulfill({status,json:data,headers:{'access-control-allow-origin':SITE,'access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'content-type,authorization','cache-control':'no-store'}})}
    if(req.method()==='OPTIONS')return json({},204);
    if(u.host===new URL(SITE).host){
     let f=path.join(root,decodeURIComponent(u.pathname));if(u.pathname.endsWith('/'))f=path.join(f,'index.html');
     if(!f.startsWith(root+path.sep))return route.abort();
     if(fs.existsSync(f)&&fs.statSync(f).isFile())return route.fulfill({path:f,contentType:mime[path.extname(f)]||'application/octet-stream'});
     return route.fulfill({status:404,body:'not found'});
    }
    if(u.host===AUTH){
     if(u.pathname.endsWith('/auth/start')){startCalls++;return json({status:'code_requested',challengeId:'fixture'},202);}
     if(u.pathname.endsWith('/auth/verify')){verifyCalls++;authenticated=true;return json({status:'authenticated',token:TOKEN,expiresAt:new Date(Date.now()+600000).toISOString()});}
     if(u.pathname.endsWith('/account/me'))return authenticated&&req.headers().authorization==='Bearer '+TOKEN?json({email:'qa@example.invalid'}):json({},401);
     if(u.pathname.endsWith('/account/requests')){accountRequests++;return json({requests:[]});}
     if(u.pathname.endsWith('/auth/logout')){authenticated=false;return json({status:'signed_out'});}
    }
    if(u.host===GATE){sourceCalls++;assert.ok(authenticated);assert.equal(req.headers().authorization,'Bearer '+TOKEN);return json({sourceUrl:SOURCE,sourceKind:'official',directContact:{website:SOURCE}});}
    return route.abort();
   });
   const page=await context.newPage(), errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(SITE+(lang==='ru'?'/opportunities/ru/':'/opportunities/'));
   await page.locator('#op-grid .op-source').first().waitFor();
   assert.equal(await page.locator('#op-grid .op-source').count(),11);
   assert.equal(await page.locator('[data-op-count="active"]').first().textContent(),'11');
   const next=await page.locator('#op-grid .op-source').first().getAttribute('href');
   assert.ok(next.includes('?opportunity=namkhan-creators'));
   assert.ok(!next.includes('https://'));
   await page.locator('#op-grid .op-source').first().click();
   await page.locator('#external-auth-note').waitFor({state:'visible'});
   assert.equal(await page.locator('#external-source').getAttribute('href'),null);
   assert.equal(sourceCalls,0);
   const switchURL=await page.locator('.locale-switch').getAttribute('href');
   assert.ok(switchURL.includes('opportunity=namkhan-creators'));
   await page.locator('#auth-start [name=email]').fill('qa@example.invalid');
   await page.locator('#auth-start [name=consent]').check();
   await page.locator('#auth-start button[type=submit]').click();
   await page.locator('#auth-verify').waitFor({state:'visible'});
   assert.equal(sourceCalls,0);
   await page.locator('#auth-verify [name=code]').fill('12345678');
   await page.locator('#auth-verify button[type=submit]').click();
   await page.locator('#external-source').waitFor({state:'visible'});
   assert.equal(await page.locator('#external-source').getAttribute('href'),SOURCE);
   assert.equal(sourceCalls,1);
   assert.equal(startCalls,1);assert.equal(verifyCalls,1);
   assert.equal(await page.locator('#request-editor').isVisible(),false);
   await page.locator('#logout').click();
   await page.locator('#auth-start').waitFor({state:'visible'});
   assert.equal(await page.locator('#external-source').getAttribute('href'),null);
   assert.equal(await page.locator('#external-source').isVisible(),false);
   assert.equal(await page.locator('#external-auth-note').isVisible(),true);
   assert.deepEqual(errors,[]);await context.close();
   console.log(lang+': mobile catalogue → native mock OTP → selected source → logout; PASS');
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1;});
