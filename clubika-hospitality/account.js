(() => {
'use strict';
const t=window.ClubikaI18n?.t||((key)=>key);
const $=id=>document.getElementById(id), config=window.CLUBIKA_PILOT_CONFIG||{};
const skills=[['photography',t('Photography')],['ugc_content',t('UGC & content')],['social_media',t('Social media')],['website',t('Website')],['booking_schedule',t('Booking & schedules')],['automation',t('Automation')],['other',t('Other skill')]];
const exchanges=[['paid',t('Paid work')],['accommodation',t('Accommodation')],['meals',t('Meals')]];
const labels=Object.fromEntries([...skills,...exchanges]);
const statusText={draft:t('Draft'),submitted:t('Submitted'),in_review:t('In review'),approved:t('Approved'),rejected:t('Rejected'),withdrawn:t('Withdrawn'),pending:t('Pending'),accepted:t('Accepted'),declined:t('Declined')};
const allowedBase=String(config.accountApiBase||'').replace(/\/$/,'');
  function accountBaseFor(origin, base) {
    if (origin==='https://clubika.online' && base==='https://clubika-hospitality.sheepoff.workers.dev') return base+'/api/pilot';
    if (origin==='https://hospitality-qa-20261225.clubika-hotels.pages.dev' && base==='https://clubika-pilot-accounts.sheepoff.workers.dev') return base+'/api/pilot';
    try { const u=new URL(origin); if (['localhost','127.0.0.1','[::1]'].includes(u.hostname) && base===origin) return base+'/api/pilot'; } catch {}
    return null;
  }
const fullEndpoint=accountBaseFor(location.origin,allowedBase);
const securityMode=config.accountSecurity===undefined?'managed':config.accountSecurity;
const emailOtp=securityMode==='email-otp';
const securityConfigured=emailOtp||(securityMode==='managed'&&typeof config.turnstileSiteKey==='string'&&config.turnstileSiteKey.length>0);
const enabled=config.accountMode==='enabled'&&config.accountAllowedOrigin===location.origin&&fullEndpoint&&securityConfigured;
let token=null, expires=null, expiryTimer=null, challengeId=null, widgetId=null, requests=[], applications=[], currentRequest=null, currentTask=null, currentApplication=null, generation=0, notice=null;
let activeRole=null, matchingTask=null;
let chatTimer=null,chatLoadEpoch=null,chatCursor=0,chatEpoch=0;
const pendingKeys=new WeakMap(), inFlight=new WeakSet();
let entryRole=new URLSearchParams(location.search).get('role');if(!['host','traveler'].includes(entryRole))entryRole=null;
let entryView=new URLSearchParams(location.search).get('view')==='market'?'market':'my-requests';
const externalId=new URLSearchParams(location.search).get('opportunity');
const externalRequested=typeof externalId==='string'&&/^[a-z0-9][a-z0-9-]{0,79}$/.test(externalId);
const externalBase='https://clubika-opportunity-links.sheepoff.workers.dev';
const externalRu=document.documentElement.lang==='ru';
const extText=(en,ru)=>externalRu?ru:en;
function clearExternal(){
 const panel=$('external-opportunity'),link=$('external-source'),retry=$('external-retry'),note=$('external-auth-note'),original=$('external-original'),contacts=$('external-contacts');
 if(panel)panel.hidden=true;if(link){link.hidden=true;link.removeAttribute('href');}if(original){original.hidden=true;original.removeAttribute('href');}if(contacts)contacts.replaceChildren();if(retry)retry.hidden=true;if(note)note.hidden=!externalRequested;
}
let externalLoadGeneration=null;
async function loadExternal(){
 if(!externalRequested||!token||externalLoadGeneration===generation||!$('external-opportunity'))return;
 const panel=$('external-opportunity'),link=$('external-source'),retry=$('external-retry'),note=$('external-auth-note'),message=$('external-opportunity-status'),original=$('external-original'),contacts=$('external-contacts'),g=generation;
 externalLoadGeneration=g;panel.hidden=false;link.hidden=true;link.removeAttribute('href');original.hidden=true;original.removeAttribute('href');contacts.replaceChildren();retry.hidden=true;if(note)note.hidden=true;
 message.textContent=extText('Checking the original source…','Проверяем оригинал предложения…');
 try{
  if(location.origin!=='https://clubika.online')throw new Error('unsupported origin');
  const response=await fetch(externalBase+'/source/'+encodeURIComponent(externalId),{method:'GET',headers:{Accept:'application/json',Authorization:'Bearer '+token},credentials:'omit',cache:'no-store',redirect:'error'});
  if(g!==generation||!token)return;
  if(response.status===401){clearSession(t('Your session expired. Please sign in again.'));return;}
  if(response.status===404){message.textContent=extText('This source has closed or is due for rechecking.','Предложение закрыто или требует повторной проверки.');return;}
  if(!response.ok)throw new Error('source unavailable');
  const payload=await response.json();if(g!==generation||!token)return;
  function safeHttps(value){
   const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password)throw new Error('unsafe source');return u.href;
  }
  if(!['official','directory-discovery'].includes(payload.sourceKind))throw new Error('unknown source type');
  const source=safeHttps(payload.sourceUrl),direct=payload.directContact||{},routes=[];
  if(direct.website)routes.push([safeHttps(direct.website),extText('Open official website ↗','Открыть сайт организатора ↗')]);
  if(direct.whatsapp){const wa=new URL(safeHttps(direct.whatsapp));if(wa.hostname!=='wa.me'||!/^\/[1-9][0-9]{7,14}$/.test(wa.pathname)||wa.search||wa.hash)throw new Error('unsafe contact');routes.push([wa.href,'WhatsApp ↗']);}
  if(typeof direct.email==='string'&&/^[^@\s<>?&]+@[^@\s<>?&]+\.[a-z]{2,}$/i.test(direct.email))routes.push(['mailto:'+direct.email,extText('Email organizer','Написать на почту')]);
  if(typeof direct.phone==='string'&&/^\+[1-9][0-9]{7,14}$/.test(direct.phone))routes.push(['tel:'+direct.phone,extText('Call organizer','Позвонить организатору')]);
  if(!routes.length)throw new Error('missing verified direct contact');
  [link.href,link.textContent]=routes[0];link.hidden=false;
  for(const [href,label] of routes.slice(1)){const a=element('a',label,'button secondary');a.href=href;if(href.startsWith('https:'))a.target='_blank';a.rel='noopener noreferrer';contacts.append(a);}
  if(!routes.some(([href])=>href===source)){original.href=source;original.textContent=payload.sourceKind==='directory-discovery'?extText('Discovery listing (optional) ↗','Исходная площадка (необязательно) ↗'):extText('Original terms ↗','Оригинальные условия ↗');original.hidden=false;}
  message.textContent=payload.sourceKind==='directory-discovery'
   ?extText('Contact the organizer directly to confirm terms. The discovery listing is optional; a paid membership is not required for this contact.','Условия уточняйте у организатора напрямую. Исходная площадка необязательна; для этого контакта платная подписка не нужна.')
   :extText('This is an external invitation. Confirm the conditions and availability with the organizer.','Это внешнее предложение. Условия и доступность подтверждает организатор.');
 }catch{if(g===generation&&token){message.textContent=extText('The source could not be loaded. Please try again.','Не удалось открыть источник. Попробуйте ещё раз.');retry.hidden=false;}}
 finally{if(externalLoadGeneration===g)externalLoadGeneration=null;}
}

function element(tag,text,cls){const e=document.createElement(tag);if(text!=null)e.textContent=String(text);if(cls)e.className=cls;return e;}
function status(node,message,error=false){node.textContent=message;node.classList.toggle('error',error);}
function banner(message,error=false){status($('global-status'),message,error);}
function clear(node){node.replaceChildren();}
function value(form,name){return form.elements.namedItem(name)?.value.trim()||'';}
function checked(form,name){return [...form.querySelectorAll('input[name="'+name+'"]:checked')].map(e=>e.value);}
function showEmpty(parent,text){clear(parent);parent.append(element('div',text,'empty-state'));}
function setText(id,value){$(id).textContent=value==null?'':String(value);}
function dateText(from,to){return from?(from+(to?' — '+to:'')):t('Dates to agree');}
function labelsText(values){return Array.isArray(values)?values.map(x=>labels[x]||t('Other')).join(' · '):'';}
function statusBadge(s){const x=element('span',statusText[s]||t('Status unavailable'),'state');x.dataset.status=s;return x;}
function addAction(parent,name,handler,primary=false){const b=element('button',name,'button '+(primary?'primary':'secondary'));b.type='button';b.addEventListener('click',withBusy(b,handler));parent.append(b);return b;}
function retryKey(node,body){const s=JSON.stringify(body);let k=pendingKeys.get(node);if(k?.s!==s){k={s,id:crypto.randomUUID()};pendingKeys.set(node,k);}return k.id;}
function resetKey(node){pendingKeys.delete(node);}
function withBusy(node,handler){return async ev=>{if(ev?.preventDefault)ev.preventDefault();if(inFlight.has(node))return;inFlight.add(node);const buttons=node.matches('button')?[node]:[...node.querySelectorAll('button')];const previous=buttons.map(b=>b.disabled);buttons.forEach(b=>b.disabled=true);try{await handler(ev);}finally{buttons.forEach((b,i)=>b.disabled=previous[i]);inFlight.delete(node);}};}
class ApiError extends Error{constructor(code,payload){super(code+'');this.code=code;this.payload=payload;}}
async function api(path,{method='GET',body,privateRequest=false,authStart=false}={}){
 if(!enabled)throw new ApiError(503);
 if(privateRequest&&!token)throw new ApiError(401);
 const headers={'Accept':'application/json'};if(body!==undefined)headers['Content-Type']='application/json';if(privateRequest)headers.Authorization='Bearer '+token;
 let response;try{response=await fetch(fullEndpoint+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),credentials:'omit',cache:'no-store'});}catch{throw new ApiError(0);}
 let data=null;try{data=await response.json();}catch{}
 if(response.status===401&&privateRequest){clearSession(t('Your session expired. Please sign in again.'));throw new ApiError(401);}
 if(!response.ok)throw new ApiError(response.status,data);
 if(response.status===204&&path==='/auth/logout')return {data:{},status:204};
 if(!data||typeof data!=='object')throw new ApiError(502);
 return {data,status:response.status};
}
function errorMessage(e){
 if(e.code===400)return t('Please check your details and try again.')+(document.documentElement.lang!=='ru'&&e.payload?.fields&&typeof e.payload.fields==='object'?' '+Object.values(e.payload.fields).filter(x=>typeof x==='string').slice(0,4).join(' '):'');
 if(e.code===401)return t('The session or code is no longer valid. Please sign in again.');
 if(e.code===403)return t('The security check or request was not authorized. Please check and try again.');
 if(e.code===404)return t('This item is no longer available.');
 if(e.code===409)return t('This item changed or was already submitted. Refresh before trying again.');
 if(e.code===429)return t('Too many attempts. Please wait before trying again.');
 return t('We could not confirm the request. Your details are still here; try again later.');
}
function clearSession(message=t('You are signed out.')){
 generation++; clearExternal(); activeRole=null;matchingTask=null;for(const b of document.querySelectorAll('[data-role]'))b.setAttribute('aria-pressed','false');stopChatPolling(); chatEpoch++; chatCursor=0; token=null;expires=null;clearTimeout(expiryTimer);expiryTimer=null;challengeId=null;requests=[];applications=[];currentRequest=null;currentTask=null;currentApplication=null;
 $('account').hidden=true;$('logout').hidden=true;$('market-nav').hidden=true;$('request-editor').hidden=true;$('auth').hidden=false;
 $('auth-start').hidden=false;$('auth-verify').hidden=true;$('auth-start').reset();$('auth-verify').reset();$('request-form').reset();$('apply-form').reset();$('chat-form').reset();
 for(const id of ['requests','app-list','tasks','messages','market-stats'])clear($(id));
 for(const id of ['apply-dialog','chat-dialog'])if($(id).open)$(id).close();
 $('account-identity').textContent='';for(const id of ['auth-start','auth-verify','request-form','apply-form','chat-form'])resetKey($(id));status($('auth-status'),message);banner('');
 if(widgetId!==null)window.turnstile?.reset(widgetId);
}
function setupChecks(){
 for(const node of document.querySelectorAll('[data-checks]')){
  for(const [id,label] of (node.dataset.checks==='exchange'?exchanges:skills)){
   const wrapper=element('label'),input=document.createElement('input');input.type='checkbox';input.name=node.dataset.checks;input.value=id;wrapper.append(input,document.createTextNode(label));node.append(wrapper);
  }
 }
 for(const [id,label] of skills){const o=element('option',label);o.value=id;$('market-filter').elements.category.append(o);}
}
function selectRole(role,{view,openNew=false}={}){
 if(!['host','traveler'].includes(role)||activeRole===role)return;
 if(!$('request-editor').hidden&&activeRole!==role&&!confirm(t('Close the current editor without saving?')))return;
 activeRole=role;matchingTask=null;
 for(const button of document.querySelectorAll('[data-role]'))button.setAttribute('aria-pressed',String(button.dataset.role===role));
 $('role-tabs').hidden=false;$('new-host').hidden=role!=='host';$('new-traveler').hidden=role!=='traveler';$('market-nav').hidden=role!=='traveler';
 const host=role==='host';
 setText('welcome',host?t('Manage your projects'):t('Your trips & opportunities'));
 setText('requests-title',host?t('My tasks'):t('My travel routes'));
 setText('requests-hint',host?t('Track the tasks you post and their publication status.'):t('Save where you are going and the skills you can offer.'));
 setText('applications-title',host?t('Incoming applications'):t('My applications'));
 setText('applications-hint',host?t('Review applicants, then discuss the project and exchange.'):t('Track your applications and agree details before making travel arrangements.'));
 document.querySelector('[data-view="my-requests"]').textContent=host?t('My tasks'):t('My routes');
 document.querySelector('[data-view="applications"]').textContent=host?t('Incoming applications'):t('My applications');
 document.querySelector('[data-view="market"]').hidden=host;
 showView(view||(host?'my-requests':'market'));
 if(openNew)openEditor(role);
}
function showView(id){
 if(!activeRole)return;
 if(activeRole==='host'&&id==='market')id='my-requests';
 for(const panel of ['my-requests','market','applications'])$(panel).hidden=panel!==id;
 for(const tab of document.querySelectorAll('[data-view]'))tab.setAttribute('aria-pressed',String(tab.dataset.view===id));
 $('request-editor').hidden=true;
 if(id==='my-requests')loadRequests();
 if(id==='market')loadMarket();
 if(id==='applications')loadApplications();
}
async function signIn(data){
 if(typeof data.token!=='string'||data.token.length<20||typeof data.expiresAt!=='string'||!Number.isFinite(Date.parse(data.expiresAt))||Date.parse(data.expiresAt)<=Date.now())throw new ApiError(502);
 token=data.token;expires=Date.parse(data.expiresAt);
 expiryTimer=setTimeout(()=>clearSession(t('Your session expired. Please sign in again.')),Math.min(expires-Date.now(),2147480000));
 try{const me=await api('/account/me',{privateRequest:true});
 if(typeof me.data.email!=='string')throw new ApiError(502);setText('welcome',t('Welcome'));setText('account-identity',t('Signed in as ')+me.data.email);
 $('auth').hidden=true;$('account').hidden=false;$('logout').hidden=false;$('market-nav').hidden=false;$('auth-start').reset();$('auth-verify').reset();banner('');if(externalRequested)void loadExternal();const chosen=entryRole;entryRole=null;const chosenView=entryView;entryView='my-requests';await loadRequests();if(!token)return;if(chosen){selectRole(chosen,{view:'my-requests',openNew:true});}else if(chosenView==='market'){selectRole('traveler',{view:'market'});}else{const roles=[...new Set(requests.map(x=>x.details?.role).filter(x=>['host','traveler'].includes(x)))];if(roles.length===1)selectRole(roles[0]);else{setText('welcome',t('Choose how you use Clubika'));$('role-tabs').hidden=true;$('new-host').hidden=true;$('new-traveler').hidden=true;$('market-nav').hidden=true;for(const id of ['my-requests','market','applications'])$(id).hidden=true;}}
 }catch(e){clearSession(errorMessage(e));throw e;}
}
function fillAuth(){
 $('auth-start').addEventListener('submit',withBusy($('auth-start'),async()=>{
  const form=$('auth-start'),challenge=emailOtp?null:(widgetId===null?null:window.turnstile?.getResponse(widgetId));
  if(!emailOtp&&!challenge){status($('auth-status'),t('Complete the security check first.'),true);return;}
  const body={email:value(form,'email'),consent:form.elements.consent.checked,...(emailOtp?{website:value(form,'website')}:{turnstileToken:challenge})};
  const idempotencyKey=retryKey(form,{email:body.email,consent:body.consent,...(emailOtp?{website:body.website}:{})});
  try{status($('auth-status'),t('Requesting a code…'));const r=await api('/auth/start',{method:'POST',body:{...body,idempotencyKey},authStart:true});
   if(r.status!==202||r.data.status!=='code_requested'||typeof r.data.challengeId!=='string')throw new ApiError(502);
   challengeId=r.data.challengeId;form.hidden=true;$('auth-verify').hidden=false;$('auth-verify').elements.code.focus();status($('auth-status'),t('A code has been requested. Check your email inbox and spam folder.'));
  }catch(e){status($('auth-status'),errorMessage(e),true);if(widgetId!==null)window.turnstile?.reset(widgetId);}
 }));
 $('auth-verify').addEventListener('submit',withBusy($('auth-verify'),async()=>{
  if(!challengeId||!/^\d{8}$/.test(value($('auth-verify'),'code'))){status($('auth-status'),t('Enter the 8-digit code.'),true);return;}
  try{const r=await api('/auth/verify',{method:'POST',body:{challengeId,code:value($('auth-verify'),'code')}});
   if(r.status!==200||r.data.status!=='authenticated')throw new ApiError(502);await signIn(r.data);
  }catch(e){status($('auth-status'),errorMessage(e),true);}
 }));
 $('restart-auth').addEventListener('click',()=>{challengeId=null;$('auth-verify').reset();$('auth-start').hidden=false;$('auth-verify').hidden=true;resetKey($('auth-start'));if(widgetId!==null)window.turnstile?.reset(widgetId);status($('auth-status'),'');});
 $('logout').addEventListener('click',withBusy($('logout'),async()=>{
  try{const result=await api('/auth/logout',{method:'POST',privateRequest:true,body:{}});if(result.status!==204&&result.data.status!=='signed_out')throw new ApiError(502);clearSession();}
  catch(e){clearSession(t('Signed out on this page. Server sign-out could not be confirmed; your session will expire.'));}
 }));
 if(emailOtp){$('auth-challenge').hidden=true;return;}
 $('auth-challenge').hidden=false;
 const s=document.createElement('script');s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';s.async=true;s.onload=()=>{widgetId=window.turnstile.render($('auth-challenge'),{sitekey:config.turnstileSiteKey,action:'pilot_intake',theme:'light'});};s.onerror=()=>status($('auth-status'),t('Security service is unavailable. Please try later.'),true);document.head.append(s);
}
async function loadRequests(){
 const g=generation;showEmpty($('requests'),t('Loading your requests…'));
 try{const r=await api('/account/requests',{privateRequest:true});if(g!==generation)return;if(!Array.isArray(r.data.requests))throw new ApiError(502);requests=r.data.requests;renderRequests();}
 catch(e){if(g===generation)showEmpty($('requests'),errorMessage(e));}
}
function renderRequests(){
 const parent=$('requests');clear(parent);const own=requests.filter(x=>x.details?.role===activeRole);if(!own.length){showEmpty(parent,activeRole==='host'?t('No tasks yet. Post your first task above.'):t('No travel routes yet. Add one above to apply for matching opportunities.'));return;}
 for(const item of own){const d=item.details||{},card=element('article',null,'list-item');card.append(statusBadge(item.status),element('h3',d.role==='host'?(d.businessName||t('Business request')):t('Travel route · ')+(d.city||'')),element('p',[d.city,d.country,dateText(d.dateFrom,d.dateTo)].filter(Boolean).join(' · '),'meta'),element('p',labelsText(d.role==='host'?d.categories:d.skills)));
  if(d.details)card.append(element('p',d.details));
  const publicationLabels={published:t('Published · accepting applications'),closed:t('Closed · existing applications remain'),cancelled:t('Cancelled'),pending_review:t('Pending publication review'),inactive:t('Not published')};
  if(d.role==='host'&&Object.hasOwn(publicationLabels,item.publicationStatus))card.append(element('p',publicationLabels[item.publicationStatus],'meta'));
  if(item.noticeStatus==='failed')card.append(element('p',t('Notification delivery is not confirmed. Your saved status is shown above.')));
  const a=element('div',null,'actions');
  if(['draft','submitted'].includes(item.status))addAction(a,t('Edit'),()=>openEditor(d.role,item));
  if(d.role==='host'&&item.canEditPublished===true)addAction(a,t('Edit & resubmit'),()=>openEditor(d.role,item));
  if(d.role==='host'&&item.canClose===true)addAction(a,t('Close to new applicants'),()=>requestAction(item,'close'));
  if(d.role==='host'&&item.canCancel===true)addAction(a,t('Cancel task'),()=>requestAction(item,'cancel'));
  if(['draft','submitted','in_review','rejected'].includes(item.status))addAction(a,t('Withdraw'),()=>requestAction(item,'withdraw'));
  card.append(a);parent.append(card);
 }
}
async function requestAction(item,action){
 const confirmations={withdraw:t('Withdraw this request? It will no longer be active.'),close:t('Close this task to new applicants? Existing applications and conversations will remain.'),cancel:t('Cancel this task? No new applications will be accepted. Existing history remains available.')};
 if(!confirm(confirmations[action]))return;
 try{const result=await api('/account/requests/'+encodeURIComponent(item.requestId)+'/'+action,{method:'POST',privateRequest:true,body:{expectedVersion:item.version}});const d=result.data;
 if(d.requestId!==item.requestId||!Number.isInteger(d.version)||d.version<=item.version)throw new ApiError(502);
 if(action==='close'&&d.publicationStatus!=='closed')throw new ApiError(502);
 if((action==='cancel'||action==='withdraw')&&d.status!=='withdrawn')throw new ApiError(502);
 banner(action==='close'?t('Task closed to new applicants.'):action==='cancel'?t('Task cancelled.'):t('Request withdrawn.'));await loadRequests();
 }catch(e){banner(errorMessage(e),true);}
}
function openEditor(role,item=null,prefill=null){
 const form=$('request-form');form.reset();resetKey(form);currentRequest=item;form.elements.role.value=role;
 for(const node of form.querySelectorAll('[data-host]'))node.hidden=role!=='host';
 for(const node of form.querySelectorAll('[data-traveler]'))node.hidden=role!=='traveler';
 form.elements.businessName.required=role==='host';form.elements.businessType.required=role==='host';
 let d=item?.details||prefill||{};for(const k of ['displayName','country','city','businessName','businessType','officialWebsite','dateFrom','dateTo','details'])if(typeof d[k]==='string')form.elements.namedItem(k).value=d[k];
 for(const k of ['categories','skills','exchange'])for(const e of form.querySelectorAll('[name="'+k+'"]'))e.checked=Array.isArray(d[k])&&d[k].includes(e.value);
 form.elements.consent.checked=false;form.elements.publishConsent.checked=d.publishConsent===true;
 form.querySelector('[data-submit=false]').hidden=!!item&&item.status!=='draft';
 setText('editor-title',(item?t('Edit '):t('New '))+(role==='host'?t('business request'):t('travel route')));
 setText('editor-hint',prefill?t('Route suggested from this opportunity. Confirm your own dates and choose only skills you can deliver.'):item?.canEditPublished===true?t('Editing this task removes it from the public list until it is reviewed again.'):item?.status==='submitted'?t('Changes remain submitted for review.'):t('Save a draft or submit it for review.'));
 $('request-editor').hidden=false;status($('editor-status'),'');$('request-editor').scrollIntoView({block:'start'});form.elements.displayName.focus();
}
function formPayload(form,submit){
 const role=value(form,'role'),body={role,displayName:value(form,'displayName'),country:value(form,'country'),city:value(form,'city'),categories:role==='host'?checked(form,'categories'):[],skills:role==='traveler'?checked(form,'skills'):[],exchange:checked(form,'exchange'),details:value(form,'details'),consent:form.elements.consent.checked,submit};
 if(role==='host'){body.businessName=value(form,'businessName');body.businessType=value(form,'businessType');body.publishConsent=form.elements.publishConsent.checked;const website=value(form,'officialWebsite');if(website)body.officialWebsite=website;}
 const from=value(form,'dateFrom'),to=value(form,'dateTo');if(from)body.dateFrom=from;if(to)body.dateTo=to;
 return body;
}
function validate(body){
 if(!(body.role==='host'?body.categories:body.skills).length)return t('Choose at least one category or skill.');
 if(body.role==='host'&&!body.exchange.length)return t('Choose at least one form of compensation.');
 if((body.dateFrom&&!body.dateTo)||(!body.dateFrom&&body.dateTo))return t('Enter both dates or leave both blank.');
 if(body.dateFrom&&body.dateTo&&body.dateFrom>body.dateTo)return t('The end date cannot be before the start date.');
 if(body.officialWebsite&&!/^https:\/\//i.test(body.officialWebsite))return t('The official website should start with https://.');
 if(!body.consent)return t('Please confirm consent.');
 return '';
}
function setupEditor(){
 $('new-host').addEventListener('click',()=>openEditor('host'));$('new-traveler').addEventListener('click',()=>openEditor('traveler'));$('close-editor').addEventListener('click',()=>{$('request-editor').hidden=true;currentRequest=null;matchingTask=null;});
 $('refresh-requests').addEventListener('click',()=>loadRequests());
 $('request-form').addEventListener('submit',withBusy($('request-form'),async ev=>{
  const form=$('request-form'),submit=ev.submitter?.dataset.submit==='true',body=formPayload(form,submit),issue=validate(body);if(issue){status($('editor-status'),issue,true);return;}
  const item=currentRequest;if(item)body.expectedVersion=item.version;const idempotencyKey=retryKey(form,body);
  try{const r=await api(item?'/account/requests/'+encodeURIComponent(item.requestId):'/account/requests',{method:item?'PATCH':'POST',privateRequest:true,body:{...body,idempotencyKey}});
   if(typeof r.data.requestId!=='string'||typeof r.data.status!=='string')throw new ApiError(502);
   status($('editor-status'),(r.data.status==='draft'?t('Draft saved.'):t('Request saved for review.')));
   banner((r.data.status==='draft'?t('Draft saved.'):t('Request saved for review.'))+(r.data.noticeStatus==='failed'?t(' Notification delivery not confirmed.'):''));
   resetKey(form);$('request-editor').hidden=true;currentRequest=null;await loadRequests();if(matchingTask&&r.data.status!=='draft'){const task=matchingTask;matchingTask=null;showView('market');openApply(task);}
  }catch(e){status($('editor-status'),errorMessage(e),true);}
 }));
}
async function loadMarket(){
 const g=generation;showEmpty($('tasks'),t('Looking for confirmed opportunities…'));$('market-stats').hidden=true;
 let query=new URLSearchParams();for(const n of ['country','city','category']){const v=value($('market-filter'),n);if(v)query.set(n,v);}
 try{const r=await api('/marketplace/tasks'+(query.size?'?'+query:''),{privateRequest:true});if(g!==generation)return;const tasks=Array.isArray(r.data.tasks)?r.data.tasks:null;if(!tasks)throw new ApiError(502);
  const parent=$('tasks');clear(parent);if(!tasks.length)showEmpty(parent,t('No confirmed opportunities match this search yet. You can save your route and check back later.'));
  for(const task of tasks){const card=element('article',null,'list-item');card.append(element('span',t(task.businessType||'Business'),'state'),element('h3',task.title||task.businessName||t('Opportunity')),element('p',[task.businessName,task.city,task.country,dateText(task.dateFrom,task.dateTo)].filter(Boolean).join(' · '),'meta'),element('p',t('Work: ')+labelsText(task.categories)),element('p',t('In return: ')+labelsText(task.exchange),'task-return'));if(task.description)card.append(element('p',task.description));const a=element('div',null,'actions');if(task.ownApplication?.applicationId&&statusText[task.ownApplication.status]){card.append(statusBadge(task.ownApplication.status));addAction(a,t('View my application'),()=>showView('applications'),true);}else addAction(a,t('Apply'),()=>openApply(task),true);card.append(a);parent.append(card);}
 }catch(e){if(g===generation)showEmpty($('tasks'),errorMessage(e));}
 try{const r=await api('/marketplace/stats',{privateRequest:true});if(g!==generation)return;const d=r.data;if(Object.keys(d).some(k=>typeof d[k]==='number'&&d[k]>0)){
  const parent=$('market-stats');clear(parent);for(const [k,l] of [['publishedTasks',t('Published requests')],['applications',t('Applications')],['accepted',t('Accepted collaborations')]])if(Number.isInteger(d[k])&&d[k]>=0){const n=element('div',null,'stat');n.append(element('strong',d[k]),element('small',l));parent.append(n);}parent.hidden=!parent.children.length;
 }}catch{/* Never substitute unverified statistics. */}
}
function openApply(task){
 currentTask=task;setText('apply-title',task.title||task.businessName||t('Opportunity'));const f=$('apply-form');f.reset();resetKey(f);clear(f.elements.travelRequestId);status(f.querySelector('[role=status]'),'');
 const same=(a,b)=>String(a||'').trim().toLocaleLowerCase()===String(b||'').trim().toLocaleLowerCase();
 const own=requests.filter(x=>{const d=x.details||{};return d.role==='traveler'&&['submitted','in_review','approved'].includes(x.status)&&same(d.city,task.city)&&same(d.country,task.country)&&Array.isArray(d.skills)&&d.skills.some(v=>(task.categories||[]).includes(v))&&(!d.dateFrom||!d.dateTo||!task.dateFrom||!task.dateTo||(d.dateFrom<=task.dateTo&&task.dateFrom<=d.dateTo));});
 for(const r of own){const o=element('option',[r.details.city||t('Travel route'),r.details.country,dateText(r.details.dateFrom,r.details.dateTo),labelsText(r.details.skills)].filter(Boolean).join(' · '));o.value=r.requestId;f.elements.travelRequestId.append(o);}
 f.querySelector('button[type=submit]').disabled=!own.length;$('create-matching-route').hidden=!!own.length;
 if(!own.length)status(f.querySelector('[role=status]'),t('Submit a matching travel route (city, country, dates and at least one relevant skill) before applying.'));
 $('apply-dialog').showModal();
}
function setupMarket(){
 $('create-matching-route').addEventListener('click',()=>{if(!currentTask)return;const task=currentTask;matchingTask=task;$('apply-dialog').close();showView('my-requests');openEditor('traveler',null,{country:task.country,city:task.city,dateFrom:task.dateFrom||'',dateTo:task.dateTo||''});setText('editor-hint',t('Route suggested from this opportunity: ')+labelsText(task.categories)+t('. Confirm your own dates and choose only skills you can deliver.'));});
 $('market-filter').addEventListener('submit',ev=>{ev.preventDefault();loadMarket();});
 $('market-nav').addEventListener('click',ev=>{ev.preventDefault();showView('market');$('market').scrollIntoView({block:'start'});});
 $('apply-form').addEventListener('submit',withBusy($('apply-form'),async()=>{
 const form=$('apply-form'),body={travelRequestId:value(form,'travelRequestId'),message:value(form,'message'),shareCandidate:form.elements.shareCandidate.checked};if(!currentTask||!body.travelRequestId||!body.message||!body.shareCandidate)return;
 try{const r=await api('/marketplace/tasks/'+encodeURIComponent(currentTask.taskId)+'/apply',{privateRequest:true,method:'POST',body:{...body,idempotencyKey:retryKey(form,body)}});if(!r.data.applicationId)throw new ApiError(502);
 banner(t('Application submitted. Wait for the host to review it.')+(r.data.noticeStatus==='failed'?t(' A notification could not be confirmed.'):''));resetKey(form);$('apply-dialog').close();showView('applications');
 }catch(e){status(form.querySelector('[role=status]'),errorMessage(e),true);}
 }));
}
async function loadApplications(){
 const g=generation;showEmpty($('app-list'),t('Loading applications…'));try{const r=await api('/account/applications',{privateRequest:true});if(g!==generation)return;if(!Array.isArray(r.data.applications))throw new ApiError(502);applications=r.data.applications;renderApplications();}
 catch(e){if(g===generation)showEmpty($('app-list'),errorMessage(e));}
}
function renderApplications(){
 const parent=$('app-list');clear(parent);const own=applications.filter(x=>x.role===activeRole);if(!own.length){showEmpty(parent,activeRole==='host'?t('No incoming applications yet. Publish a task and check back.'):t('No applications yet. Find an opportunity and apply.'));return;}
 for(const app of own){const card=element('article',null,'list-item');card.append(statusBadge(app.status),element('h3',app.taskTitle||t('Application')),element('p',app.role==='host'?t('Applicant: ')+(app.travelerName||t('Traveler')):t('Your application'),'meta'),element('p',app.message||''));
 if(app.role==='host'&&app.candidate&&typeof app.candidate==='object'){const c=app.candidate,summary=element('div',null,'candidate-summary');summary.append(element('strong',t('Shared travel details')),element('p',[c.city,c.country,dateText(c.dateFrom,c.dateTo)].filter(Boolean).join(' · ')),element('p',t('Matching skills: ')+(labelsText(c.skills)||t('Not specified'))),element('p',t('Preferred terms: ')+(labelsText(c.exchange)||t('To agree'))));card.append(summary);}
 if(app.status==='accepted')card.append(element('p',t('Application accepted. Confirm the scope, terms and dates together before arranging your trip.'),'application-note'));
 const a=element('div',null,'actions');
 if(app.status==='pending'&&app.role==='host'){addAction(a,t('Accept'),()=>decide(app,'accepted'),true);addAction(a,t('Decline'),()=>decide(app,'declined'));}
 if(app.status==='pending'&&app.role==='traveler')addAction(a,t('Withdraw'),()=>decide(app,'withdrawn'));
 if(['pending','accepted','declined','withdrawn'].includes(app.status))addAction(a,['declined','withdrawn'].includes(app.status)?t('Read conversation'):t('Open chat'),()=>openChat(app));card.append(a);parent.append(card);
 }
}
async function decide(app,decision){
 if(!confirm((decision==='accepted'?t('Accept this application? This does not confirm a stay or transfer.'):decision==='declined'?t('Decline this application?'):t('Withdraw this application?'))))return;
 try{const result=await api('/account/applications/'+encodeURIComponent(app.applicationId)+'/decision',{method:'POST',privateRequest:true,body:{decision,expectedVersion:app.version}});if(result.data.applicationId!==app.applicationId||result.data.status!==decision)throw new ApiError(502);banner(t('Application updated.')+(result.data.noticeStatus==='failed'?t(' A notification could not be confirmed.'):''));await loadApplications();}
 catch(e){banner(errorMessage(e),true);}
}
function stopChatPolling(){if(chatTimer!==null)clearInterval(chatTimer);chatTimer=null;}
function startChatPolling(){
 stopChatPolling();
 if(!token||document.hidden||!$('chat-dialog').open||!['pending','accepted'].includes(currentApplication?.status))return;
 chatTimer=setInterval(()=>{if(!document.hidden&&$('chat-dialog').open&&token)loadMessages();},20000);
}
async function loadMessages(){
 const app=currentApplication,g=generation,epoch=chatEpoch;if(!app||!token||chatLoadEpoch===epoch||!$('chat-dialog').open)return;
 chatLoadEpoch=epoch;
 try{
  for(let page=0;page<5;page++){
   const r=await api('/account/applications/'+encodeURIComponent(app.applicationId)+'/messages?after='+chatCursor,{privateRequest:true});
   if(g!==generation||epoch!==chatEpoch||currentApplication?.applicationId!==app.applicationId||!$('chat-dialog').open)return;
   const messages=r.data.messages;if(!Array.isArray(messages))throw new ApiError(502);
   const parent=$('messages'), nearEnd=parent.scrollHeight-parent.scrollTop-parent.clientHeight<60;
   if(messages.length){
    parent.querySelector('.empty-state')?.remove();
    for(const m of messages){if(!Number.isSafeInteger(m.seq)||m.seq<=chatCursor)continue;const row=element('article',null,'message');row.dataset.sender=m.from==='me'?'me':'other';row.append(element('small',(m.from==='me'?t('You'):(app.role==='host'?(app.travelerName||t('Traveler')):t('Host')))+(m.createdAt?' · '+String(m.createdAt).slice(0,16).replace('T',' '):'')),element('p',m.text||''));parent.append(row);chatCursor=m.seq;}
    if(nearEnd)parent.scrollTop=parent.scrollHeight;
   }else if(chatCursor===0&&!parent.children.length)showEmpty(parent,t('No messages yet. Start a conversation about the task and terms.'));
   if(messages.length<100)break;
  }
 }catch(e){if(g===generation&&epoch===chatEpoch&&$('chat-dialog').open)status($('chat-form').querySelector('[role=status]'),errorMessage(e),true);}
 finally{if(chatLoadEpoch===epoch)chatLoadEpoch=null;}
}
function openChat(app){
 stopChatPolling();chatEpoch++;chatCursor=0;currentApplication=app;clear($('messages'));$('chat-form').reset();$('chat-form').hidden=!['pending','accepted'].includes(app.status);resetKey($('chat-form'));status($('chat-form').querySelector('[role=status]'),'');setText('chat-title',(app.taskTitle||t('Application'))+' · '+(app.role==='host'?(app.travelerName||t('Traveler')):t('Host')));$('chat-dialog').showModal();loadMessages();startChatPolling();
}
function setupChat(){
 $('chat-dialog').addEventListener('close',()=>{stopChatPolling();chatEpoch++;chatCursor=0;currentApplication=null;});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stopChatPolling();else if($('chat-dialog').open){loadMessages();startChatPolling();}});
 $('refresh-apps').addEventListener('click',()=>loadApplications());$('refresh-chat').addEventListener('click',()=>loadMessages());
 $('chat-form').addEventListener('submit',withBusy($('chat-form'),async()=>{
 const f=$('chat-form'),body={text:value(f,'text')};if(!currentApplication||!body.text||!['pending','accepted'].includes(currentApplication.status))return;
 try{const result=await api('/account/applications/'+encodeURIComponent(currentApplication.applicationId)+'/messages',{method:'POST',privateRequest:true,body:{...body,idempotencyKey:retryKey(f,body)}});if(!Number.isInteger(result.data.seq)||result.data.from!=='me'||result.data.text!==body.text)throw new ApiError(502);resetKey(f);f.reset();status(f.querySelector('[role=status]'),t('Message sent.'));await loadMessages();}catch(e){status(f.querySelector('[role=status]'),errorMessage(e),true);}
 }));
}
for(const link of document.querySelectorAll('.locale-switch')){const next=new URL(link.href,location.origin),params=new URLSearchParams(location.search);if(['host','traveler'].includes(params.get('role')))next.searchParams.set('role',params.get('role'));if(params.get('view')==='market')next.searchParams.set('view','market');if(externalRequested)next.searchParams.set('opportunity',externalId);link.href=next.href;link.addEventListener('click',ev=>{if(token&&!confirm(t('Changing language opens another page. Save changes first; you may need to sign in again.')))ev.preventDefault();});}
for(const b of document.querySelectorAll('.close-dialog'))b.addEventListener('click',()=>b.closest('dialog').close());
if(enabled){$('unavailable').hidden=true;$('auth').hidden=false;clearExternal();$('external-retry')?.addEventListener('click',loadExternal);setupChecks();fillAuth();setupEditor();setupMarket();setupChat();for(const b of document.querySelectorAll('[data-role]'))b.addEventListener('click',()=>selectRole(b.dataset.role));for(const tab of document.querySelectorAll('[data-view]'))tab.addEventListener('click',()=>showView(tab.dataset.view));}
})();
