import {readFile,writeFile} from "node:fs/promises";
const base=new URL("./",import.meta.url),origin="https://clubika.online", section="/portfolio/articles/";
const xml=s=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const decode=s=>s.replace(/&(amp|lt|gt|quot|apos|nbsp);/g,(_,n)=>({amp:"&",lt:"<",gt:">",quot:'"',apos:"'",nbsp:"\u00a0"})[n]);
const entries=JSON.parse(await readFile(new URL("feed-manifest.json",base),"utf8"));
if(!Array.isArray(entries)||!entries.length||new Set(entries.map(e=>e.slug)).size!==entries.length) throw Error("Invalid or duplicate manifest entries");
const items=[];
for(const {slug,published,language,tags} of entries){
 if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)||language!=="ru"||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(published)||!Array.isArray(tags))throw Error("Invalid article metadata");
 const date=new Date(published);
 if(!Number.isFinite(+date)||date.toISOString().slice(0,19)+"Z"!==published)throw Error("Invalid article date");
 const link=origin+section+slug+"/", page=await readFile(new URL(slug+"/index.html",base),"utf8");
 if(!page.includes('<link rel="canonical" href="'+link+'">'))throw Error("Canonical mismatch: "+slug);
 const title=page.match(/<h1>([^<]+)<\/h1>/)?.[1], description=page.match(/<meta name="description" content="([^"]+)">/)?.[1];
 let body=page.match(/<div class="journal-body">([\s\S]+)<\/div><\/article><\/main>/)?.[1];
 if(!body||!title||decode(title).length>200||!description)throw Error("Missing article fields: "+slug);
 body=body.replaceAll(/<aside class="practical">[\s\S]+?<\/aside>/g,"")
   .replaceAll(/(href|src)="(\/(?!\/)[^"]*)"/g,(_,attr,path)=>attr+'="'+origin+path+'"')
   .replaceAll(/\s(?:loading|decoding|tabindex)="[^"]*"/g,"");
 if(/<script|<iframe|\son\w+=|javascript:|(?:href|src)="\//i.test(body)||body.length<500||body.includes("]]>"))throw Error("Unsafe or short article: "+slug);
 const sample=page.match(/<a class="btn ghost" href="(\/portfolio\/articles\/files\/[a-z0-9-]+\.csv)" download>/)?.[1];
 if(sample)body+='<p><a href="'+origin+sample+'">Скачать учебный CSV</a></p>';
 items.push({date,link,title:decode(title),description:decode(description),body,tags});
}
items.sort((a,b)=>b.date-a.date||a.link.localeCompare(b.link));
const channel=origin+section, rss=channel+"rss.xml";
const itemsXML=items.slice(0,50).map(e=>
 '<item><title>'+xml(e.title)+'</title><link>'+e.link+'</link><guid isPermaLink="true">'+e.link+
 '</guid><pubDate>'+e.date.toUTCString()+'</pubDate><description>'+xml(e.description)+'</description>'+
 e.tags.map(t=>'<category>'+xml(t)+'</category>').join("")+'<content:encoded><![CDATA['+e.body+
 ']]></content:encoded></item>').join("\n");
const output='<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom">\n'+
 '<channel><title>Clubika: практические статьи для отелей и бизнеса</title><link>'+channel+'</link>'+
 '<description>Инструкции и учебные примеры по сверке, записи и автоматизации.</description><language>ru</language>'+
 '<lastBuildDate>'+items[0].date.toUTCString()+'</lastBuildDate><atom:link href="'+rss+'" rel="self" type="application/rss+xml" />\n'+itemsXML+'\n</channel></rss>\n';
if(Buffer.byteLength(output)>1000000)throw Error("Feed exceeds 1 MB");
const dest=new URL("rss.xml",base);
if(process.argv.includes("--check")){
 if(await readFile(dest,"utf8")!==output)throw Error("Feed is out of date; regenerate it");
}else await writeFile(dest,output);
console.log("RSS: "+Math.min(items.length,50)+" items");
