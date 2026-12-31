// Server-only source resolution. LINKS_JSON is a private Worker binding, never in GitHub Pages.
const SITE='https://clubika.online';
const AUTH='https://clubika-hospitality.sheepoff.workers.dev/api/pilot/account/me';
const CATALOG=SITE+'/opportunities/catalog.json';
const ID=/^[a-z0-9][a-z0-9-]{0,79}$/;
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const dayValid=v=>typeof v==='string'&&DAY.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const PUBLIC_KEYS=['id','name','country','city','kind','benefit','requirements','firstSeen','lastChecked','reviewBy','status','expiresOn'];
const CONTACT_PATTERN=/https?:\/\/|www\.|mailto:|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\+\d[\d ()-]{7,20}/i;
function cleanText(value){if(typeof value!=='string'||!value.trim()||value.length>1500||CONTACT_PATTERN.test(value))throw new Error('unsafe public metadata');return value;}
function bilingual(value){if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['en','ru'].includes(k)))throw new Error('invalid bilingual metadata');return {en:cleanText(value.en),ru:cleanText(value.ru)};}
function projectPublic(snapshot){
 if(snapshot?.schemaVersion!==1||typeof snapshot.runId!=='string'||snapshot.publicCatalog?.schemaVersion!==2||!Array.isArray(snapshot.publicCatalog.entries)||snapshot.publicCatalog.entries.length>5000)throw new Error('invalid snapshot');
 const seen=new Set(),entries=snapshot.publicCatalog.entries.map(r=>{
  if(!r||Object.keys(r).some(k=>!PUBLIC_KEYS.includes(k))||typeof r.id!=='string'||!ID.test(r.id)||seen.has(r.id)||typeof r.country!=='string'||!/^[A-Z]{2}$/.test(r.country)||!['hosted','inquiry'].includes(r.kind)||!['open','review','closed','expired'].includes(r.status)||!dayValid(r.firstSeen)||!dayValid(r.lastChecked)||!dayValid(r.reviewBy)||!(r.expiresOn==null||dayValid(r.expiresOn)))throw new Error('invalid public metadata');
  seen.add(r.id);return {id:r.id,name:cleanText(r.name),country:r.country,city:bilingual(r.city),kind:r.kind,benefit:bilingual(r.benefit),requirements:bilingual(r.requirements),firstSeen:r.firstSeen,lastChecked:r.lastChecked,reviewBy:r.reviewBy,status:r.status,expiresOn:r.expiresOn??null};
 });return {schemaVersion:2,entries};}
async function currentSnapshot(env){
 if(!env.OPPORTUNITY_STORE||typeof env.OPPORTUNITY_STORE.get!=='function')throw new Error('private snapshot binding missing');
 const s=await env.OPPORTUNITY_STORE.get('current',{type:'json'});
 if(!s||typeof s.privateLinks!=='object'||s.privateLinks===null||Array.isArray(s.privateLinks))throw new Error('private map missing');return s;
}

function headers(origin){
 const h={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store, max-age=0','Vary':'Origin','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
 if(origin===SITE){h['Access-Control-Allow-Origin']=SITE;h['Access-Control-Allow-Methods']='GET, OPTIONS';h['Access-Control-Allow-Headers']='Authorization';}
 return h;
}
function answer(request,status,body){
 return new Response(body===null?null:JSON.stringify(body),{status,headers:headers(request.headers.get('Origin'))});
}
function active(record, today){
 return record && record.status==='open' && /^\d{4}-\d{2}-\d{2}$/.test(record.lastChecked) && /^\d{4}-\d{2}-\d{2}$/.test(record.reviewBy)
 && record.lastChecked<=today && record.reviewBy>=today
 && (!record.expiresOn||(/^\d{4}-\d{2}-\d{2}$/.test(record.expiresOn)&&record.expiresOn>=today));
}
function httpsURL(value){
 if(typeof value!=='string'||value.length>2048)throw new Error('invalid URL');
 const u=new URL(value);
 if(u.protocol!=='https:'||u.username||u.password)throw new Error('invalid URL');
 return u.href;
}
function resolveRecord(record){
 if(!record||typeof record!=='object'||Array.isArray(record)||!['official','directory-discovery'].includes(record.sourceKind))throw new Error('unknown source kind');
 const sourceUrl=httpsURL(record.sourceUrl);
 const raw=record.directContact||{},directContact={};
 if(typeof raw!=='object'||Array.isArray(raw))throw new Error('invalid contact');
 if(raw.website!==undefined)directContact.website=httpsURL(raw.website);
 if(raw.email!==undefined){
  if(typeof raw.email!=='string'||raw.email.length>254||!/^[a-z0-9.!#$%&'*+/=?^_{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(raw.email))throw new Error('invalid email');
  directContact.email=raw.email;
 }
 if(raw.phone!==undefined){
  if(typeof raw.phone!=='string'||!/^\+[1-9][0-9]{7,14}$/.test(raw.phone))throw new Error('invalid phone');
  directContact.phone=raw.phone;
 }
 if(raw.whatsapp!==undefined){
  const wa=new URL(httpsURL(raw.whatsapp));
  if(wa.hostname!=='wa.me'||wa.port||!/^\/[1-9][0-9]{7,14}$/.test(wa.pathname)||wa.search||wa.hash)throw new Error('invalid whatsapp');
  directContact.whatsapp=wa.href;
 }
 // A directory/paid listing is only a discovery source. It cannot substitute a direct business route.
 if(record.sourceKind==='directory-discovery'&&!Object.keys(directContact).length)throw new Error('verified direct route required');
 if(record.sourceKind==='official'&&!Object.keys(directContact).length)directContact.website=sourceUrl;
 return {sourceUrl,sourceKind:record.sourceKind,directContact};
}
export function createWorker({requestFetch=fetch,clock=Date.now}={}){
 return {async fetch(request,env){
  const origin=request.headers.get('Origin');if(origin!==SITE)return answer(request,403,{error:'origin_not_allowed'});
  const url=new URL(request.url),coherent=env.COHERENT_SNAPSHOT_ENABLED==='true';
  // Explicit opt-in after migration; default remains the current production path.
  if(coherent&&url.pathname==='/catalog/v2'&&!url.search){
   if(request.method==='OPTIONS')return answer(request,204,null);
   if(request.method!=='GET')return answer(request,405,{error:'method_not_allowed'});
   try{const snapshot=await currentSnapshot(env);return answer(request,200,projectPublic(snapshot));}catch{return answer(request,503,{error:'catalog_unavailable'});}
  }
  const match=url.pathname.match(/^\/source\/([a-z0-9][a-z0-9-]{0,79})$/);
  if(!match || url.search || !ID.test(match[1]))return answer(request,404,{error:'not_found'});
  if(request.method==='OPTIONS')return answer(request,204,null);
  if(request.method!=='GET')return answer(request,405,{error:'method_not_allowed'});
  const bearer=request.headers.get('Authorization')||'';
  if(!/^Bearer [!-~]{20,2048}$/.test(bearer))return answer(request,401,{error:'sign_in_required'});
  // Authenticate each request against the existing production account API. Never log or save token.
  let auth;
  try{
   if(!env.ACCOUNT_SERVICE||typeof env.ACCOUNT_SERVICE.fetch!=="function")return answer(request,503,{error:"sign_in_unavailable"});
   auth=await env.ACCOUNT_SERVICE.fetch(AUTH,{method:'GET',headers:{Authorization:bearer,Origin:SITE,Accept:'application/json','Cache-Control':'no-store'},redirect:'error',cache:'no-store'});
   if(auth.status===401||auth.status===403)return answer(request,401,{error:'sign_in_required'});
   if(auth.status!==200||!/^application\/json\b/i.test(auth.headers.get('Content-Type')||''))return answer(request,503,{error:'sign_in_unavailable'});
   const identity=await auth.json();
   if(typeof identity.email!=='string'||!identity.email.trim())return answer(request,503,{error:'sign_in_unavailable'});
  }catch{return answer(request,503,{error:'sign_in_unavailable'});}
  // Look up source server-side only; fresh catalogue metadata independently determines availability.
  try{
   const snapshot=coherent?await currentSnapshot(env):null;
   const map=coherent?snapshot.privateLinks:JSON.parse(env.LINKS_JSON||'{}');
   const id=match[1];
   if(!map || !Object.hasOwn(map,id))return answer(request,404,{error:'source_unavailable'});
   const record=resolveRecord(map[id]);
   let catalogue;
   if(coherent){catalogue=projectPublic(snapshot);}else{
    const publicData=await requestFetch(CATALOG,{method:'GET',headers:{Accept:'application/json','Cache-Control':'no-store'},redirect:'error',cache:'no-store'});
    if(publicData.status!==200)return answer(request,503,{error:'catalog_unavailable'});
    catalogue=await publicData.json();
   }
   if(!Array.isArray(catalogue.entries))return answer(request,503,{error:'catalog_unavailable'});
   const entries=catalogue.entries.filter(x=>x?.id===id);
   const today=new Date(clock()+7*60*60*1000).toISOString().slice(0,10);
   if(entries.length!==1||!active(entries[0],today))return answer(request,404,{error:'source_unavailable'});
   return answer(request,200,record);
  }catch{return answer(request,503,{error:'source_unavailable'});}
 }};
}
export default createWorker();
