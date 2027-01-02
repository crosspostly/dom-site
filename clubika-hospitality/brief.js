(() => {
  'use strict';
  const t=window.ClubikaI18n?.t||((key)=>key);
  const skills = [['photography',t('Photography')],['ugc_content',t('UGC & content')],['social_media',t('Social media')],['website',t('Website')],['booking_schedule',t('Booking & schedules')],['automation',t('Automation')],['other',t('Other useful skill')]];
  const exchange = [['paid',t('Paid work')],['accommodation',t('Accommodation')],['meals',t('Meals')]];
  const config = window.CLUBIKA_PILOT_CONFIG || {};
  const forms = [...document.querySelectorAll('form[data-role]')];
  const serverEnabled = config.mode === 'server' && typeof config.endpoint === 'string' && config.endpoint === '/api/pilot/intake' && typeof config.turnstileSiteKey === 'string' && config.turnstileSiteKey.length > 0;
  const requests = new WeakMap();
  function accountBaseFor(origin, base) {
    if (origin==='https://clubika.online' && base==='https://clubika-hospitality.sheepoff.workers.dev') return base+'/api/pilot';
    if (origin==='https://hospitality-qa-20261225.clubika-hotels.pages.dev' && base==='https://clubika-pilot-accounts.sheepoff.workers.dev') return base+'/api/pilot';
    try { const u=new URL(origin); if (['localhost','127.0.0.1','[::1]'].includes(u.hostname) && base===origin) return base+'/api/pilot'; } catch {}
    return null;
  }
  const securityMode=config.accountSecurity===undefined?'managed':config.accountSecurity;
const emailOtp=securityMode==='email-otp';
const securityConfigured=emailOtp||(securityMode==='managed'&&typeof config.turnstileSiteKey==='string'&&config.turnstileSiteKey.length>0);
  const accountReady=config.accountMode==='enabled'&&config.accountAllowedOrigin===location.origin&&accountBaseFor(location.origin,String(config.accountApiBase||'').replace(/\/$/,''))!==null&&securityConfigured;
  if(accountReady){
    for(const link of document.querySelectorAll('[data-account-role]'))link.href=(document.documentElement.lang==='ru'?'/clubika-hospitality/ru/account/?role=':'/clubika-hospitality/account/?role=')+encodeURIComponent(link.dataset.accountRole);
    for(const node of document.querySelectorAll('[data-account-entry],[data-account-availability]'))node.hidden=false;
    for(const node of document.querySelectorAll('[data-manual-copy],[data-manual-availability]'))node.hidden=true;
  }
  const selected = (form, name) => [...form.querySelectorAll('input[name="'+name+'"]:checked')].map(x=>x.value);
  const value = (form, name) => form.elements.namedItem(name)?.value.trim() || '';
  const labelFor = (name) => Object.fromEntries([...skills,...exchange])[name] || name;
  const setStatus = (form, message, error=false) => {const status=form.querySelector('.form-status');status.textContent=message;status.classList.toggle('error',error);};
  const resetDraft = form => {form.querySelector('.mail').hidden=true;form.querySelector('.copy').hidden=true;requests.delete(form);};
  const prepare = (form) => {
    const role=form.dataset.role;
    const data={role,displayName:value(form,'displayName'),email:value(form,'email'),country:value(form,'country'),city:value(form,'city'),categories:selected(form,'categories'),skills:selected(form,'skills'),exchange:selected(form,'exchange'),details:value(form,'details'),consent:form.elements.namedItem('consent').checked,website:value(form,'website')};
    if(role==='host'){data.businessName=value(form,'businessName');data.businessType=value(form,'businessType');const site=value(form,'officialWebsite');if(site)data.officialWebsite=site;}
    if(role==='traveler'){const from=value(form,'dateFrom');const to=value(form,'dateTo');if(from)data.dateFrom=from;if(to)data.dateTo=to;}
    return data;
  };
  const validate = (data) => {
    if(data.website) return t('Please leave the website check blank.');
    if(!data.consent) return t('Please confirm that we can review your information.');
    if((data.role==='host'?data.categories:data.skills).length===0) return t('Choose at least one ')+(data.role==='host'?t('type of help'):'skill')+'.';
    if(data.role==='host' && data.exchange.length===0) return t('Choose at least one way to agree the project terms.');
    if(data.officialWebsite && !/^https:\/\//i.test(data.officialWebsite))return t('Use an official website address starting with https://, or leave it blank.');
    if((data.dateFrom&&!data.dateTo)||(!data.dateFrom&&data.dateTo))return t('Enter both travel dates, or leave both blank.');
    if(data.dateFrom&&data.dateTo&&data.dateFrom>data.dateTo)return t('The end date must not be before the start date.');
    return '';
  };
  const draftText = data => {
    const lines=['Hello Clubika,','',data.role==='host'?'I would like to discuss a business project.':'I would like to share my travel route and skills.','', 'Name: '+data.displayName,'Email: '+data.email,'City / country: '+data.city+', '+data.country];
    if(data.role==='host')lines.push('Business: '+data.businessName,'Type: '+data.businessType,'Help wanted: '+data.categories.map(labelFor).join(', '));
    else lines.push('Skills: '+data.skills.map(labelFor).join(', '));
    if(data.officialWebsite)lines.push('Business website: '+data.officialWebsite);
    if(data.dateFrom)lines.push('Dates: '+data.dateFrom+' to '+data.dateTo);
    if(data.exchange.length)lines.push(t('Preferred terms: ')+data.exchange.map(labelFor).join(', '));
    if(data.details)lines.push('Details: '+data.details);
    lines.push('','I consent to Clubika reviewing the information and replying to me.','Thank you!');
    return lines.join('\n');
  };
  for(const form of forms) {
    if(accountReady){form.hidden=true;continue;}
    for(const group of form.querySelectorAll('[data-checks]')) {
      const name=group.dataset.checks; for(const [id,label] of (name==='exchange'?exchange:skills)) {
        const el=document.createElement('label'), input=document.createElement('input');input.type='checkbox';input.name=name;input.value=id;el.append(input,document.createTextNode(label));group.append(el);
      }
    }
    form.hidden=false;
    if(serverEnabled)form.querySelector('.submit').textContent=form.dataset.role==='host'?t('Send my request ↗'):t('Send my interest ↗');
    form.addEventListener('input',()=>{resetDraft(form);setStatus(form,'');});
    form.addEventListener('submit',async ev=>{
      ev.preventDefault(); const data=prepare(form), issue=validate(data);
      form.querySelector('.mail').hidden=true;form.querySelector('.copy').hidden=true;
      if(issue){setStatus(form,issue,true);return;}
      if(!serverEnabled){
        const body=draftText(data), subject=data.role==='host'?'Clubika business request':'Clubika traveler interest';
        const link=form.querySelector('.mail');link.href='mailto:ceo@clubika.online?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body);link.hidden=false;form.querySelector('.copy').hidden=false;form.querySelector('.copy').dataset.message=body;
        setStatus(form,t('Your draft is ready. Nothing has been sent yet. Open your email app and send it when you are ready.'));return;
      }
      const challenge=window.turnstile?.getResponse(form.querySelector('[data-challenge]')?.dataset.widget);
      if(!challenge){setStatus(form,t('Complete the security check first.'),true);return;}
      let current=requests.get(form);const signature=JSON.stringify(data);if(!current||current.signature!==signature){current={signature,id:crypto.randomUUID()};requests.set(form,current);}
      const submit=form.querySelector('.submit');submit.disabled=true;setStatus(form,t('Sending your request…'));
      try{
        const response=await fetch(config.endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,turnstileToken:challenge,idempotencyKey:current.id}),credentials:'same-origin'});
        const result=await response.json().catch(()=>null);
        if(response.status===202 && result?.status==='submitted' && /^[0-9a-f-]{36}$/i.test(result.receiptId||'')){setStatus(form,t('Your request was received for review. Receipt: ')+result.receiptId+t('. We will review it and reply by email.'));submit.disabled=true;return;}
        if(response.status===400){setStatus(form,t('Check the highlighted details and try again. ')+(document.documentElement.lang==='ru'?'':Object.values(result?.fields||{}).filter(v=>typeof v==='string').join(' ')),true);}
        else if(response.status===429)setStatus(form,t('Too many attempts. Please wait before trying again.'),true);
        else if(response.status===403)setStatus(form,t('The security check expired. Please complete it again.'),true);
        else setStatus(form,t('We could not confirm receipt. Please try again later; your details are still here.'),true);
      }catch{setStatus(form,t('We could not confirm receipt. Please try again later; your details are still here.'),true);}
      finally{if(!form.querySelector('.form-status').textContent.startsWith(t('Your request was received for review. Receipt: '))){submit.disabled=false;window.turnstile?.reset(form.querySelector('[data-challenge]')?.dataset.widget);}}
    });
    form.querySelector('.copy').addEventListener('click',async ev=>{try{await navigator.clipboard.writeText(ev.currentTarget.dataset.message);setStatus(form,t('Draft copied. Nothing has been sent yet.'));}catch{setStatus(form,t('Copying is unavailable. Open the email draft instead.'),true);}});
  }
  if(serverEnabled&&!accountReady){const script=document.createElement('script');script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';script.async=true;script.onload=()=>{for(const node of document.querySelectorAll('[data-challenge]'))node.dataset.widget=window.turnstile.render(node,{sitekey:config.turnstileSiteKey,theme:'light'});};script.onerror=()=>{for(const form of forms)setStatus(form,t('Security service unavailable. Please try later.'),true);};document.head.append(script);}
  const intakePanel=document.querySelector('details[data-intake-panel]');
  if(intakePanel){
    const revealIntake=()=>{
      const target=document.getElementById(location.hash.slice(1));
      if(target&&intakePanel.contains(target))intakePanel.open=true;
    };
    revealIntake();
    window.addEventListener('hashchange',revealIntake);
  }

  const slides=[...document.querySelectorAll('[data-slide]')], dots=[...document.querySelectorAll('[data-show]')], pause=document.querySelector('#pause');if(!pause||!slides.length||dots.length!==slides.length)return;
  let index=0, paused=matchMedia('(prefers-reduced-motion: reduce)').matches,timer=null;
  const show=i=>{index=i;slides.forEach((el,j)=>el.hidden=i!==j);dots.forEach((el,j)=>el.setAttribute('aria-pressed',String(i===j)));};
  const schedule=()=>{clearInterval(timer);pause.setAttribute('aria-pressed',String(paused));pause.textContent=paused?t('Resume rotation'):t('Pause rotation');if(!paused)timer=setInterval(()=>{if(!document.hidden&&!document.querySelector('.showcase').contains(document.activeElement)&&!document.querySelector('.showcase').matches(':hover'))show((index+1)%slides.length);},6500);};
  dots.forEach((el,i)=>el.addEventListener('click',()=>{paused=true;show(i);schedule();}));pause.addEventListener('click',()=>{paused=!paused;schedule();});schedule();
})();
