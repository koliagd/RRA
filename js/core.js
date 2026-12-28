(() => {
  'use strict';
  const RRA = window.RRA = window.RRA || {};
  let gl=null;try{const probe=document.createElement('canvas');gl=probe.getContext('webgl2')||probe.getContext('webgl');if(gl){const ext=gl.getExtension('WEBGL_lose_context');if(ext)ext.loseContext();}}catch(_){}
  const forcedCanvas=new URLSearchParams(window.location.search).get('renderer')==='canvas';
  RRA.useThree=!!(window.THREE&&gl&&!forcedCanvas);
  RRA.$ = id => document.getElementById(id);
  RRA.clamp = (v,min,max) => Math.max(min,Math.min(max,v));
  RRA.smooth5 = t => t*t*t*(t*(t*6-15)+10);
  let toastTimer, bannerTimer, seed = Date.now();
  RRA.showToast = text => {
    const el=RRA.$('toast'); el.textContent=text; el.style.opacity='1';
    clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.style.opacity='0',1900);
  };
  RRA.showBanner = (text,graze=false,duration=1000) => {
    const el=RRA.$('event-banner'); el.textContent=text; el.classList.toggle('graze',graze); el.classList.add('vis');
    clearTimeout(bannerTimer); if(duration>0) bannerTimer=setTimeout(()=>el.classList.remove('vis'),duration);
  };
  RRA.hideBanner = () => {clearTimeout(bannerTimer);RRA.$('event-banner').classList.remove('vis');};
  RRA.setSeed = value => {seed=value>>>0;};
  RRA.rnd = () => {seed+=0x6D2B79F5;let t=Math.imul(seed^(seed>>>15),1|seed);t^=t+Math.imul(t^(t>>>7),61|t);return((t^(t>>>14))>>>0)/4294967296;};
  RRA.copyBox = async id => {
    const el=RRA.$(id); if(!el.value){RRA.showToast('Код ещё не готов');return;}
    try{if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(el.value);RRA.showToast('Скопировано!');return;}}catch(_){ }
    el.focus();el.select();el.setSelectionRange(0,99999);
    try{if(document.execCommand('copy')){RRA.showToast('Скопировано!');return;}}catch(_){ }
    RRA.showToast('Код выделен — скопируй вручную');
  };
})();
