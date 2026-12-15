/* ระบบสลับภาษา ไทย/English — ต้นฉบับใน source เป็นภาษาไทยทั้งหมด ส่วน English เป็นชั้นแปลตอนแสดงผล
   - window.__EN = { "ข้อความไทย": "English", ... } (ไฟล์ lang-en.js)
   - แปลเฉพาะข้อความที่ "แสดง" (text node และ title/placeholder/aria-label/alt) ไม่แตะตรรกะของโปรแกรม
   - ข้อความมีตัวแปรแทรก (เช่น 'ทุก '+n+' วินาที') แปลเป็นท่อน ๆ จากยาวไปสั้น */
(function(){
  const DICT=window.__EN||{};
  const keys=Object.keys(DICT).filter(k=>k.length>0).sort((a,b)=>b.length-a.length);
  const TH=/[฀-๿]/;
  const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  let RX=null;
  function rx(){ if(!RX&&keys.length) RX=new RegExp(keys.map(esc).join('|'),'g'); return RX; }
  const cache=new Map();
  function tr(s){
    if(!s||!TH.test(s)) return s;
    if(cache.has(s)) return cache.get(s);
    let out;
    const t=s.trim();
    if(DICT[s]!==undefined) out=DICT[s];
    else if(t&&DICT[t]!==undefined) out=s.replace(t,()=>DICT[t]);
    else { const r=rx(); out=r?s.replace(r,m=>DICT[m]):s; }
    if(cache.size>4000) cache.clear();
    cache.set(s,out); return out;
  }
  const ATTRS=['title','placeholder','aria-label','alt'];
  const origT=new WeakMap(), origA=new WeakMap();
  let lang='th', obs=null, busy=false;
  function doText(n){
    const v=n.nodeValue; if(!TH.test(v)) return;
    const o=tr(v); if(o!==v){ origT.set(n,{o:v,t:o}); n.nodeValue=o; }
  }
  function doEl(e){
    for(const a of ATTRS){
      const v=e.getAttribute&&e.getAttribute(a);
      if(v&&TH.test(v)){ const o=tr(v); if(o!==v){ let m=origA.get(e); if(!m){m={};origA.set(e,m);} m[a]={o:v,t:o}; e.setAttribute(a,o); } }
    }
  }
  function walk(root){
    if(!root) return;
    if(root.nodeType===3){ doText(root); return; }
    if(root.nodeType!==1) return;
    const tag=root.tagName; if(tag==='SCRIPT'||tag==='STYLE') return;
    doEl(root);
    const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT,{acceptNode:n=>(n.nodeType===1&&(n.tagName==='SCRIPT'||n.tagName==='STYLE'))?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});
    let n; while((n=w.nextNode())){ if(n.nodeType===3) doText(n); else doEl(n); }
  }
  function restore(root){
    const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT);
    let n; while((n=w.nextNode())){
      if(n.nodeType===3){ const m=origT.get(n); if(m&&n.nodeValue===m.t) n.nodeValue=m.o; origT.delete(n); }
      else { const m=origA.get(n); if(m){ for(const a in m) if(n.getAttribute(a)===m[a].t) n.setAttribute(a,m[a].o); origA.delete(n); } }
    }
  }
  function start(){
    if(obs) return;
    obs=new MutationObserver(list=>{
      if(busy) return; busy=true;
      try{
        for(const r of list){
          if(r.type==='childList') r.addedNodes.forEach(walk);
          else if(r.type==='characterData') doText(r.target);
          else if(r.type==='attributes') doEl(r.target);
        }
      }finally{ busy=false; }
      // ค่าที่เรา set เองจะสร้าง record ใหม่ แต่ไม่มีภาษาไทยเหลือจึงไม่วนซ้ำ
    });
    obs.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:ATTRS});
  }
  function stop(){ if(obs){ obs.disconnect(); obs=null; } }
  function apply(l){
    lang=(l==='en')?'en':'th';
    document.documentElement.lang=lang;
    stop();
    if(lang==='en'){ walk(document.body); if(document.title) document.title=tr(document.title); start(); }
    else { restore(document.documentElement); }
  }
  const P=window.__prefs||{};
  let saved=P.lang; if(!saved){ try{ if(window.Native&&Native.lang) saved=Native.lang(); }catch(e){} }
  if(!saved){ try{ saved=localStorage.getItem('lang'); }catch(e){} }
  window.I18N={
    get lang(){ return lang; },
    tr:s=>lang==='en'?tr(s):s,
    set(l,persist){
      apply(l);
      if(persist!==false){
        try{ window.__prefs&&(window.__prefs.lang=lang); localStorage.setItem('lang',lang); }catch(e){}
        try{ const h=window.chrome&&window.chrome.webview; if(h) h.postMessage(JSON.stringify({cmd:'pref',key:'lang',val:lang})); }catch(e){}
        if(window.__afterLang) try{ window.__afterLang(lang); }catch(e){}
      }
    }
  };
  function boot(){ if(saved==='en') apply('en'); }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot); else boot();
})();
