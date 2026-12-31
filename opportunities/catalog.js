(function(){
"use strict";
const lang=document.documentElement.lang.startsWith("ru")?"ru":"en";
// One shared release switch for EN/RU and home counters. Never derive it from a query,
// storage, or remote override; opt in only after the coherent reader has been verified.
const CATALOG_MODE="static";
const coherent=CATALOG_MODE==="coherent-v2";
const CATALOG_SNAPSHOT_URL="https://clubika-opportunity-links.sheepoff.workers.dev/catalog/v2";
const CATALOG_STATIC_URL="/opportunities/catalog.json";
const L=lang==="ru"?{countries:{LA:"Лаос",TH:"Таиланд",VN:"Вьетнам"},hosted:"Проживание возможно",inquiry:"Медиа-заявка",offer:"Что предлагают",ask:"Что требуется",source:"Войти, чтобы открыть оригинал",verified:"Источник проверен",none:"Нет совпадений. Измените фильтры.",error:"Не удалось загрузить каталог. Попробуйте обновить страницу.",active:"актуальных внешних приглашений",total:"найдено за всё время",unavailable:"Недоступно",resultNo:"Ничего не найдено"}:{countries:{LA:"Laos",TH:"Thailand",VN:"Vietnam"},hosted:"Hosted collaboration",inquiry:"Media enquiry",offer:"What is offered",ask:"What is required",source:"Sign in to open original",verified:"Source checked",none:"No matches. Try different filters.",error:"The directory could not load. Please refresh.",active:"active external invitations",total:"recorded all time",unavailable:"Unavailable",resultNo:"No results"};
const today=new Date(Date.now()+7*60*60*1000).toISOString().slice(0,10); // ICT editorial day
const live=x=>x.status==="open"&&x.lastChecked<=today&&x.reviewBy>=today&&(!x.expiresOn||x.expiresOn>=today);
const category=x=>x.kind==="hosted"?L.hosted:L.inquiry;
function el(tag,text,cl){const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cl)e.className=cl;return e}
function set(key,value){document.querySelectorAll('[data-op-count="'+key+'"]').forEach(e=>{e.textContent=String(value)})}
const PUBLIC_KEYS=new Set(["id","name","country","city","kind","benefit","requirements","firstSeen","lastChecked","reviewBy","status","expiresOn"]);
const PUBLIC_ID=/^[a-z0-9][a-z0-9-]{0,79}$/;
const PUBLIC_CONTACT=/https?:\/\/|www\.|mailto:|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\+\d[\d ()-]{7,20}/i;
function publicText(x){return typeof x==="string"&&x.trim()&&x.length<=1500&&!PUBLIC_CONTACT.test(x)}
function day(x){return typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&!Number.isNaN(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x}
function bilingual(x){return x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===2&&Object.keys(x).every(k=>k==="en"||k==="ru")&&publicText(x.en)&&publicText(x.ru)}
function validateCoherent(data){
 if(!data||data.schemaVersion!==2||Object.keys(data).some(k=>k!=="schemaVersion"&&k!=="entries")||!Array.isArray(data.entries)||data.entries.length>5000)throw Error("catalog schema");
 const ids=new Set();
 for(const x of data.entries){
  if(!x||typeof x!=="object"||Array.isArray(x)||Object.keys(x).some(k=>!PUBLIC_KEYS.has(k))||typeof x.id!=="string"||!PUBLIC_ID.test(x.id)||ids.has(x.id)||!publicText(x.name)||typeof x.country!=="string"||!/^[A-Z]{2}$/.test(x.country)||!bilingual(x.city)||!["hosted","inquiry"].includes(x.kind)||!bilingual(x.benefit)||!bilingual(x.requirements)||!day(x.firstSeen)||!day(x.lastChecked)||!day(x.reviewBy)||!["open","review","closed","expired"].includes(x.status)||!(x.expiresOn==null||day(x.expiresOn)))throw Error("catalog record");
  ids.add(x.id);
 }
 return data;
}
const catalogFetch=coherent
 ? fetch(CATALOG_SNAPSHOT_URL,{method:"GET",headers:{Accept:"application/json"},credentials:"omit",cache:"no-store",redirect:"error"})
 : fetch(CATALOG_STATIC_URL,{credentials:"same-origin",cache:"no-cache"});
catalogFetch.then(r=>{if(!r.ok)throw Error("catalog");if(coherent&&!/^application\/json\b/i.test(r.headers.get("Content-Type")||""))throw Error("catalog MIME");return r.json()}).then(data=>{
 if(coherent)data=validateCoherent(data);
 const seen=new Set(), all=data.entries.filter(x=>{if(!x.id||seen.has(x.id)||!/^[a-z0-9][a-z0-9-]{0,79}$/.test(x.id))return false;seen.add(x.id);return true});
 const active=all.filter(live), hosted=active.filter(x=>x.kind==="hosted").length, inquiry=active.length-hosted;
 set("active",active.length);set("total",all.length);set("hosted",hosted);set("inquiry",inquiry);set("archived",all.length-active.length);
 document.querySelectorAll("[data-op-loaded]").forEach(e=>e.hidden=false);
 const grid=document.getElementById("op-grid");if(!grid)return;
 const country=document.getElementById("op-country"),type=document.getElementById("op-type"),status=document.getElementById("op-results");
 function render(){const matches=active.filter(x=>(!country.value||x.country===country.value)&&(!type.value||x.kind===type.value));grid.replaceChildren();status.textContent=matches.length+" / "+active.length;
 if(!matches.length){grid.append(el("p",L.none,"op-empty"));return}
 for(const x of matches){const card=el("article",null,"op-card");const top=el("div",null,"op-card-top");top.append(el("span",L.countries[x.country]||x.country,"op-country"),el("span",category(x),"op-badge "+x.kind));card.append(top,el("h2",x.name),el("p",x.city[lang],"op-city"));
 const offer=el("div",null,"op-detail");offer.append(el("strong",L.offer),el("p",x.benefit[lang]));const ask=el("div",null,"op-detail");ask.append(el("strong",L.ask),el("p",x.requirements[lang]));card.append(offer,ask);
 const link=el("a",L.source,"button secondary op-source");link.href=(lang==="ru"?"/clubika-hospitality/ru/account/":"/clubika-hospitality/account/")+"?opportunity="+encodeURIComponent(x.id);card.append(el("p",L.verified+" · "+x.lastChecked,"op-date"),link);grid.append(card)}}
 country.addEventListener("change",render);type.addEventListener("change",render);render();
}).catch(()=>{const status=document.getElementById("op-results");if(status)status.textContent=L.error;document.querySelectorAll("[data-op-fallback]").forEach(e=>e.hidden=false);if(coherent){for(const key of ["active","total","hosted","inquiry","archived"])set(key,"—");const grid=document.getElementById("op-grid");if(grid)grid.replaceChildren();document.querySelectorAll("[data-op-loaded]").forEach(e=>e.hidden=true);document.querySelectorAll("[data-op-coherent-error]").forEach(e=>{e.textContent=L.error;e.hidden=false})}});
})();
