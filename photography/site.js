(()=>{
  const dialog=document.querySelector("dialog");
  if(!dialog||typeof dialog.showModal!=="function")return;
  const items=[...document.querySelectorAll("[data-lightbox]")], picture=dialog.querySelector("img");
  const count=dialog.querySelector("[data-count]"), prev=dialog.querySelector("[data-prev]"), next=dialog.querySelector("[data-next]");
  let index=0, origin;
  const show=(n)=>{index=(n+items.length)%items.length;const item=items[index];
    picture.src=item.href; picture.alt=item.querySelector('img').alt;
    count.textContent=(index+1)+" / "+items.length;};
  if(items.length<2){prev.hidden=true;next.hidden=true}
  items.forEach((el,n)=>el.addEventListener("click",e=>{
    if(e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return;
    e.preventDefault();origin=el;show(n);dialog.showModal();dialog.querySelector("[data-close]").focus();
  }));
  dialog.querySelector("[data-close]").addEventListener("click",()=>dialog.close());
  prev.addEventListener("click",()=>show(index-1)); next.addEventListener("click",()=>show(index+1));
  dialog.addEventListener("keydown",e=>{if(e.key==="ArrowLeft"){e.preventDefault();show(index-1)}
    if(e.key==="ArrowRight"){e.preventDefault();show(index+1)}});
  dialog.addEventListener("click",e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
  dialog.addEventListener("close",()=>origin?.focus());
})();
