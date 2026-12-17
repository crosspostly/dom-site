"use strict";
(() => {
  const M = globalThis.HotelInventory;
  const ru = document.documentElement.lang === "ru";
  const t = ru ? {
    room:"Номер", garden:"Сад", terrace:"Терраса", family:"Семейный",
    free:"Свободно", direct:"Прямая бронь", block:"Закрыто", directShort:"П", blockShort:"×",
    add:"Добавлено",change:"Перенесено",cancel:"Отменено",
    invalid:"Проверьте даты: выезд должен быть позже заезда.", overlap:"Даты пересекаются с существующей бронью или блокировкой. Ничего не изменилось.", missing:"Сначала добавьте пробную бронь для этой площадки.",
    duplicate:"Это событие уже обработано.", already:"Пробная бронь этой площадки уже есть. Попробуйте перенести или отменить её.",
    reset:"Восстановлены исходные данные демо.", unchanged:"Доступность по датам не изменилась.",
    opened:"открыть", closed:"закрыть", inbound:"Входящее с", out:"Предпросмотр для Booking.com и Agoda", own:"Внесено отелем"
  } : {
    room:"Room",garden:"Garden",terrace:"Terrace",family:"Family",
    free:"Available",direct:"Direct booking",block:"Blocked",directShort:"D",blockShort:"×",
    add:"Added",change:"Moved",cancel:"Cancelled",
    invalid:"Check your dates: checkout must be after check-in.",overlap:"Those nights overlap an existing reservation or block. Nothing changed.",missing:"Add a sample reservation for this channel first.",
    duplicate:"This event was already applied.",already:"This channel's sample reservation already exists. Try moving or cancelling it.",
    reset:"The demo has been reset.",unchanged:"No change in availability.",
    opened:"open",closed:"close",inbound:"Incoming from",out:"Preview for Booking.com and Agoda",own:"Entered by the hotel"
  };
  const labels={booking:"Booking.com",agoda:"Agoda",direct:t.direct,block:t.block};
  const byId=id=>document.getElementById(id), date = day => new Date(Date.UTC(2027, 6, 12 + day));
  const formatter=new Intl.DateTimeFormat(ru?"ru-RU":"en-GB",{day:"numeric",month:"short",timeZone:"UTC"});
  const labelDay=d=>formatter.format(date(d));
  let state=M.create(), seq=0;
  function el(tag,text,cls) {
    const node=document.createElement(tag);
    if(text!==undefined)node.textContent=text;
    if(cls)node.className=cls;
    return node;
  }
  function option(value,label){const o=el("option",label);o.value=value;return o;}
  for(const room of M.ROOMS)byId("room").append(option(room,t[room]));
  for(let d=0;d<=M.DAYS;d++) {
    if(d<M.DAYS)byId("arrival").append(option(d,labelDay(d)));
    if(d>0)byId("checkout").append(option(d,labelDay(d)));
  }
  byId("room").value="family";byId("arrival").value="3";byId("checkout").value="4";
  function draw(){
    const head=el("thead"), header=el("tr"), roomHeader=el("th",t.room);
    roomHeader.scope="col";header.append(roomHeader);head.append(header);
    for(let d=0;d<M.DAYS;d++){const h=el("th",String(date(d).getUTCDate()));h.scope="col";h.setAttribute("aria-label",labelDay(d));header.append(h);}
    const body=el("tbody");
    for(const room of M.ROOMS){
      const tr=el("tr");const h=el("th",t[room]);h.scope="row";tr.append(h);
      for(let d=0;d<M.DAYS;d++){
        const booking=state.rows.find(b=>b.room===room&&b.start<=d&&b.end>d);
        const kind=booking?.kind||"free";
        const short={booking:"B",agoda:"A",direct:t.directShort,block:t.blockShort,free:"·"};
        const td=el("td",short[kind],kind);
        td.title=labels[kind]||t.free;td.setAttribute("aria-label",td.title);
        td.dataset.room=room;td.dataset.day=String(d);td.dataset.kind=kind;tr.append(td);
      }
      body.append(tr);
    }
    byId("grid").replaceChildren(head,body);
    const events=byId("events");events.replaceChildren();byId("empty").hidden=state.events.length>0;
    for(const e of state.events){
      const node=el("li",undefined,"event"), src=M.OTA.includes(e.kind)?t.inbound+" "+labels[e.kind]:t.own+" ("+labels[e.kind]+")";
      const delta=e.changed.map(x=>labelDay(x.day)+" "+(x.available?t.opened:t.closed)).join("; ");
      node.append(el("strong",t[e.action]+" · "+src+" · "+t[e.room]+" · "+labelDay(e.start)+" → "+labelDay(e.end)));
      node.append(el("span",delta?t.out+": "+delta:t.unchanged));
      events.append(node);
    }
  }
  function feedback(msg,status){const target=byId("feedback");target.textContent=msg;target.dataset.result=status;}
  function submit(event){
    const result=M.apply(state,event);
    if(result.code!=="ok")return feedback(t[result.code],"error");
    state=result.state;draw();
    const e=state.events[0];
    feedback(t[e.action]+": "+t[e.room]+", "+labelDay(e.start)+" → "+labelDay(e.end)+".","success");
  }
  function incoming(action){
    const kind=byId("channel").value;
    const id="try-"+kind, current=state.rows.find(b=>b.id===id), version=(state.versions[id]||0)+1;
    const room=kind==="booking"?"garden":"terrace";
    if(action==="add"){
      if(current)return feedback(t.already,"error");
      const start=kind==="booking"?2:1;
      return submit({id,version,op:"upsert",room,kind,start,end:start+1});
    }
    if(!current)return feedback(t.missing,"error");
    if(action==="cancel")return submit({id,version,op:"cancel"});
    const initial=kind==="booking"?2:1, alternate=kind==="booking"?4:5;
    const start=current.start===initial?alternate:initial;
    return submit({id,version,op:"upsert",room,kind,start,end:start+1});
  }
  for(const action of ["add","move","cancel"])byId(action).addEventListener("click",()=>incoming(action));
  byId("manual").addEventListener("submit",e=>{
    e.preventDefault();
    submit({id:"local-"+(++seq),version:1,op:"upsert",room:byId("room").value,kind:byId("kind").value,start:+byId("arrival").value,end:+byId("checkout").value});
  });
  byId("reset").addEventListener("click",()=>{state=M.create();seq=0;byId("channel").value="booking";byId("room").value="family";byId("kind").value="direct";byId("arrival").value="3";byId("checkout").value="4";draw();feedback(t.reset,"success");});
  draw();
})();
