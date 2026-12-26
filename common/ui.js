/* ตัวช่วยร่วมของ UI ทั้งคอมและมือถือ
   ข้อความทุกอย่างใส่ผ่าน textContent เท่านั้น เพราะชื่อ Wi-Fi/แอป เป็นข้อมูลจากภายนอก */
const ICONS = {
  users:'M16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M8 12a3 3 0 1 0 0-6 3 3 0 0 0 0 6M2 20c0-3 3-5 6-5s6 2 6 5M14 15c3 0 8 1 8 5', edit:'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  wifi:'M2.5 9a14 14 0 0 1 19 0M5.8 12.6a9.2 9.2 0 0 1 12.4 0M9.2 16.1a4.4 4.4 0 0 1 5.6 0M12 19.6h.01',
  bolt:'M13 2 4 14h7l-1 8 9-12h-7z', globe:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  sliders:'M4 6h10M18 6h2M4 12h2M10 12h10M4 18h12M16 4v4M8 10v4M18 16v4', chip:'M7 7h10v10H7zM10 2v3M14 2v3M10 19v3M14 19v3M2 10h3M2 14h3M19 10h3M19 14h3',
  bookmark:'M6 3h12v18l-6-4-6 4z', hash:'M5 9h14M4 15h14M10 4 8 20M16 4l-2 16', pulse:'M3 12h4l3-8 4 16 3-8h4',
  tool:'M14.5 6.5a4 4 0 0 0-5 5L3 18l3 3 6.5-6.5a4 4 0 0 0 5-5L15 12l-3-3z', game:'M7 8h10a5 5 0 0 1 4.6 7c-1 2.5-3 2.500-5 0H7.4c-2 2.500-4 2.500-5 0A5 5 0 0 1 7 8M7 11v3M5.5 12.500h3M16 12h.01',
  shield:'M12 3 4 6v6c0 5 3.500 8 8 9 4.500-1 8-4 8-9V6z', leaf:'M5 19C4 9 10 4 20 4c0 10-6 16-15 15M5 19l8-8',
  refresh:'M20 11a8 8 0 0 0-14-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14 4l2-2M20 20v-5h-5', undo:'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  plus:'M12 5v14M5 12h14', x:'M6 6l12 12M18 6 6 18', plug:'M9 2v6M15 2v6M7 8h10v4a5 5 0 0 1-10 0zM12 17v5', clock:'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18', info:'M12 11v6M12 7.500v.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18',
  trash:'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14', check:'M5 12.500 10 17l9-10', chevron:'M9 5l7 7-7 7', search:'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M21 21l-5-5',
  gauge:'M4 18a9 9 0 1 1 16 0M12 14l4-5', download:'M12 3v12M7 11l5 5 5-5M5 21h14', block:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M5.700 5.700l12.600 12.600',
  apps:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', gear:'M12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2',
  phone:'M8 2h8a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1M11 18h2',
  file:'M6 3h8l5 5v13H6zM14 3v5h5', power:'M12 3v9M7 6a8 8 0 1 0 10 0', copy:'M9 9h11v11H9zM5 15H4V4h11v1', list:'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  more:'M12 5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3M12 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3M12 16a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3',
  image:'M4 4h16v16H4zM4 16l5-5 4 4 3-3 4 4M9 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3',
  mouse:'M12 3a6 6 0 0 0-6 6v6a6 6 0 0 0 12 0V9a6 6 0 0 0-6-6zM12 6v4'
};
function icon(name){
  const ns='http://www.w3.org/2000/svg', s=document.createElementNS(ns,'svg'), p=document.createElementNS(ns,'path');
  s.setAttribute('viewBox','0 0 24 24'); s.setAttribute('class','i'); s.setAttribute('aria-hidden','true');
  p.setAttribute('d',ICONS[name]||ICONS.wifi); s.appendChild(p); return s;
}
/* h('div.a.b', {onclick}, child, 'text') */
function h(tag, props, ...kids){
  const [name,...cls]=tag.split('.'), e=document.createElement(name||'div');
  if(cls.length) e.className=cls.join(' ');
  for(const k in props||{}){
    const v=props[k];
    if(v==null||v===false) continue;
    if(k.startsWith('on')) e.addEventListener(k.slice(2),v);
    else if(k in e) e[k]=v; else e.setAttribute(k,v);
  }
  for(const k of kids.flat(Infinity)) if(k!=null&&k!==false) e.append(k.nodeType?k:String(k));
  return e;
}
const btn=(label,fn,kind='',ico)=>h('button.btn'+(kind?'.'+kind.split(' ').join('.'):''),{onclick:fn},ico&&icon(ico),label);
const row=(ico,title,desc,fn,tone)=>h('button.row',{onclick:fn},h('span.ico'+(tone?'.'+tone:''),null,icon(ico)),h('span.grow',null,h('b',null,title),h('small',null,desc)),h('span.chev',null,icon('chevron')));
const tile=(ico,title,desc,fn,tone)=>h('button.tile',{onclick:fn},h('span.ico'+(tone?'.'+tone:''),null,icon(ico)),h('b',null,title),h('small',null,desc));
const radar=ico=>h('div.radar',null,h('i'),h('i'),h('i'),h('span',null,icon(ico||'wifi')));

function toast(text,tone){
  document.querySelectorAll('.toast').forEach(t=>t.remove());
  const t=h('div.toast'+(tone?'.'+tone:''),{role:'status'},text);
  document.body.append(t); setTimeout(()=>t.remove(),2800);
}
function confirmBox(title,message,okText){
  return new Promise(done=>{
    const close=v=>{shade.remove();done(v)};
    const cancel=btn('ยกเลิก',()=>close(false));
    const shade=h('div.shade',{onclick:e=>{if(e.target===shade)close(false)},onkeydown:e=>{if(e.key==='Escape')close(false)}},
      h('div.modal',{role:'dialog'},h('h1',null,title),h('p',null,message),h('div.bar',null,cancel,btn(okText||'ดำเนินการ',()=>close(true),'primary'))));
    document.body.append(shade); cancel.focus();
  });
}
/* ป๊อปอัปติ๊กเลือกหลายรายการ items:[{id,label,checked}] -> คืน array ของ id ที่ติ๊ก หรือ null ถ้ายกเลิก */
function checklistBox(title,message,items,okText){
  return new Promise(done=>{
    const close=v=>{shade.remove();done(v)};
    const boxes=items.map(it=>h('input',{type:'checkbox',checked:it.checked!==false}));
    const rows=items.map((it,i)=>h('label.clrow',{style:'display:flex;align-items:center;gap:10px;padding:9px 2px;cursor:pointer'},boxes[i],h('span',null,it.label)));
    const cancel=btn('ยกเลิก',()=>close(null));
    const ok=btn(okText||'ดำเนินการ',()=>close(items.filter((it,i)=>boxes[i].checked).map(it=>it.id)),'primary');
    const shade=h('div.shade',{onclick:e=>{if(e.target===shade)close(null)},onkeydown:e=>{if(e.key==='Escape')close(null)}},
      h('div.modal',{role:'dialog'},h('h1',null,title),message&&h('p',null,message),h('div.cllist',null,rows.length?rows:h('p.sub',null,'ไม่มีอะไรทำงานเบื้องหลังอยู่ตอนนี้')),h('div.bar',null,cancel,rows.length?ok:null)));
    document.body.append(shade);
  });
}
document.addEventListener('pointerdown',e=>{
  const t=e.target.closest('.btn,.tile,button.row'); if(!t) return;
  const r=t.getBoundingClientRect(), d=Math.max(r.width,r.height)*2, s=h('span.ripple');
  s.style.cssText=`width:${d}px;height:${d}px;left:${e.clientX-r.left-d/2}px;top:${e.clientY-r.top-d/2}px`;
  t.append(s); setTimeout(()=>s.remove(),600);
});

/* แสงตามเมาส์ */
document.addEventListener('pointermove',e=>{
  const t=e.target.closest&&e.target.closest('.tile,button.row'); if(!t) return;
  const r=t.getBoundingClientRect(); t.style.setProperty('--mx',(e.clientX-r.left)+'px'); t.style.setProperty('--my',(e.clientY-r.top)+'px');
});

/* ธีม สว่าง/มืด (ใช้ร่วมกันทั้งคอมและมือถือ) */
function getTheme(){
  let t=(window.__prefs&&window.__prefs.theme)||null;
  if(!t){ try{ t=localStorage.getItem('theme'); }catch(e){} }
  if(t) return t;
  return (window.matchMedia&&matchMedia('(prefers-color-scheme: light)').matches)?'light':'dark';
}
/* ภาพเคลื่อนไหวพื้นหลังจริง ๆ (วาดด้วย canvas ไม่ใช่แค่ไล่สีนิ่ง ๆ) ลอยไหวให้เห็นชัดภายในไม่กี่วินาที
   ใช้สีของธีมที่เลือกอยู่ (--blue/--cyan/--ok) เป็นก้อนแสงลอยตัวเบลอ ๆ หลายก้อน */
let ambCanvas=null, ambCtx=null, ambRAF=null, ambBlobs=null, ambT0=0, ambStatic=false;
function ambColor(name,fallback){ const v=getComputedStyle(document.documentElement).getPropertyValue(name).trim(); return v||fallback; }
function ambBuildBlobs(){
  const cols=[ambColor('--blue','#4c7dff'),ambColor('--cyan','#35d0e0'),ambColor('--ok','#43d69a')];
  return cols.map((c,i)=>({color:c,phase:i*2.3,speed:.5+i*.17,rx:.22+i*.05,ry:.17+i*.06,baseX:.22+i*.3,baseY:.28+(i%2)*.4}));
}
function ambResize(){ if(!ambCanvas) return; ambCanvas.width=innerWidth; ambCanvas.height=innerHeight; }
function ambDraw(ts){
  if(!ambCanvas||!ambCtx) return;
  if(!ambT0) ambT0=ts;
  const t=(ts-ambT0)/1000, w=ambCanvas.width, hgt=ambCanvas.height;
  ambCtx.clearRect(0,0,w,hgt);
  ambCtx.filter='blur(60px)';
  ambBlobs.forEach(b=>{
    const x=(b.baseX+Math.sin(t*b.speed+b.phase)*b.rx)*w;
    const y=(b.baseY+Math.cos(t*b.speed*.82+b.phase)*b.ry)*hgt;
    const r=Math.min(w,hgt)*.34;
    const g=ambCtx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,b.color+'59'); g.addColorStop(1,b.color+'00');
    ambCtx.fillStyle=g; ambCtx.beginPath(); ambCtx.arc(x,y,r,0,Math.PI*2); ambCtx.fill();
  });
  if(!ambStatic) ambRAF=requestAnimationFrame(ambDraw);
}
function ambStop(){
  if(ambRAF){ cancelAnimationFrame(ambRAF); ambRAF=null; }
  if(ambCanvas){ ambCanvas.remove(); ambCanvas=null; ambCtx=null; }
  window.removeEventListener('resize',ambResize);
  ambT0=0;
}
function ambStart_(){
  if(ambCanvas) return;
  ambCanvas=document.createElement('canvas');
  ambCanvas.id='ambCanvas';
  ambCanvas.style.cssText='position:fixed;inset:0;z-index:-1;pointer-events:none';
  document.body.prepend(ambCanvas);
  ambCtx=ambCanvas.getContext('2d');
  ambResize(); window.addEventListener('resize',ambResize);
  ambBlobs=ambBuildBlobs();
  ambStatic=document.documentElement.classList.contains('reduce-motion');
  ambT0=0;
  ambRAF=requestAnimationFrame(ambDraw);
}
function ambApply(){
  const P=window.__prefs||{};
  const hasBg=P['bg.on']==='1';
  let themeHasAmb=true, themeAmbOn=true;
  if(window.THEMES){
    const t=window.THEMES.find(x=>x.id===currentTheme());
    themeHasAmb=!!(t&&t.a);
    themeAmbOn=P['amb.'+currentTheme()]!=='0';
  }
  const on=(!hasBg&&P['fx.amb']!=='0'&&themeHasAmb&&themeAmbOn);
  document.documentElement.dataset.amb=on?'glow':'';
  ambStop();
  if(on) ambStart_();
}
document.addEventListener('visibilitychange',()=>{
  if(!ambCanvas) return;
  if(document.hidden){ if(ambRAF){ cancelAnimationFrame(ambRAF); ambRAF=null; } }
  else if(!ambStatic&&!ambRAF){ ambRAF=requestAnimationFrame(ambDraw); }
});
function setTheme(t){
  document.documentElement.dataset.theme=t;
  ambApply();
  if(window.__prefs) window.__prefs.theme=t;
  try{ localStorage.setItem('theme',t); }catch(e){}
  try{ if(window.chrome&&chrome.webview) chrome.webview.postMessage(JSON.stringify({cmd:'pref',key:'theme',val:t})); }catch(e){}
}
function currentTheme(){ return document.documentElement.dataset.theme||getTheme(); }
document.documentElement.dataset.theme=getTheme();
ambApply();
ICONS.sun='M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500 19 19M19 5l-1.500 1.500M6.500 17.500 5 19';
ICONS.moon='M20 14.500A8.500 8.500 0 1 1 9.500 4a7 7 0 0 0 10.500 10.500';
ICONS.history='M3 12a9 9 0 1 0 3-6.700L3 8M3 3v5h5M12 7v5l3 2';

/* กราฟเส้นแบบง่าย: series=[{pts:[ตัวเลข|null],color,label}] , bad=[index ที่หลุด] */
function lineChart(series,o={}){
  const ns='http://www.w3.org/2000/svg', W=640, H=o.h||190, L=38, R=10, T=10, B=22;
  const svg=document.createElementNS(ns,'svg'); svg.setAttribute('viewBox',`0 0 ${W} ${H}`); svg.setAttribute('class','chart'); svg.setAttribute('role','img');
  if(o.label) svg.setAttribute('aria-label',o.label);
  const add=(tag,at,txt)=>{ const e=document.createElementNS(ns,tag); for(const k in at) e.setAttribute(k,at[k]); if(txt!=null) e.textContent=txt; svg.appendChild(e); return e; };
  const n=Math.max(2,...series.map(s=>s.pts.length));
  let max=o.max||Math.max(10,...series.flatMap(s=>s.pts.filter(v=>v!=null)));
  if(!o.max) max=Math.ceil(max/10)*10;
  const x=i=>L+(W-L-R)*i/(n-1), y=v=>T+(H-T-B)*(1-Math.min(v,max)/max);
  for(let k=0;k<=4;k++){ const v=max*k/4, yy=y(v); add('line',{x1:L,x2:W-R,y1:yy,y2:yy,class:'grid'}); add('text',{x:L-6,y:yy+4,'text-anchor':'end'},String(Math.round(v))); }
  (o.bad||[]).forEach(i=>add('rect',{x:x(i)-2,y:T,width:4,height:H-T-B,fill:'var(--bad)',opacity:.28}));
  for(const s of series){
    let d='', pen=false;
    s.pts.forEach((v,i)=>{ if(v==null){ pen=false; return; } d+=(pen?'L':'M')+x(i).toFixed(1)+' '+y(v).toFixed(1)+' '; pen=true; });
    add('path',{d,class:'ln',stroke:s.color});
  }
  (o.xlabels||[]).forEach(([i,t])=>add('text',{x:x(i),y:H-6,'text-anchor':i===0?'start':i===n-1?'end':'middle'},t));
  return svg;
}


/* เมนูเลือกแบบเลื่อนไหล (แทน <select> ของระบบ) opts=[[ค่า,ข้อความ],...] */
function dropdown(opts,value,onchange,label){
  let cur=value, pop=null, act=-1;
  const el=h('button.dd',{type:'button','aria-label':label||'','aria-haspopup':'listbox','aria-expanded':'false'});
  const text=()=>{ const o=opts.find(x=>String(x[0])===String(cur)); return o?o[1]:String(cur); };
  const ico=o=>o&&o.length>2?h('span.ddico',null,o[2]?h('img',{src:'data:image/png;base64,'+o[2],alt:''}):String(o[1]||'?').charAt(0).toUpperCase()):null;
  const paint=()=>{ const o=opts.find(x=>String(x[0])===String(cur)); el.replaceChildren(...[ico(o),h('span.ddtx',null,text()),icon('chevron')].filter(Boolean)); };
  Object.defineProperty(el,'value',{get:()=>cur,set:v=>{cur=v;paint();}});
  const close=()=>{
    if(!pop) return; const p=pop; pop=null; p.classList.remove('in'); setTimeout(()=>p.remove(),170);
    document.removeEventListener('pointerdown',away,true); document.removeEventListener('keydown',key,true); el.setAttribute('aria-expanded','false');
  };
  const away=e=>{ if(pop&&!pop.contains(e.target)&&!el.contains(e.target)) close(); };
  const mark=()=>{ [...pop.children].forEach((c,i)=>c.classList.toggle('act',i===act)); if(pop.children[act]) pop.children[act].scrollIntoView({block:'nearest'}); };
  const pick=i=>{ cur=opts[i][0]; paint(); close(); el.focus(); if(onchange) onchange(cur); };
  const key=e=>{
    if(e.key==='Escape'){ e.preventDefault(); close(); el.focus(); }
    else if(e.key==='ArrowDown'){ e.preventDefault(); act=Math.min(opts.length-1,act+1); mark(); }
    else if(e.key==='ArrowUp'){ e.preventDefault(); act=Math.max(0,act-1); mark(); }
    else if(e.key==='Enter'&&act>=0){ e.preventDefault(); pick(act); }
  };
  const open=()=>{
    document.querySelectorAll('.ddpop').forEach(x=>x.remove());
    act=Math.max(0,opts.findIndex(x=>String(x[0])===String(cur)));
    pop=h('div.ddpop',{role:'listbox'},opts.map((o,i)=>h('button.ddopt'+(String(o[0])===String(cur)?'.on':''),{type:'button',role:'option',onclick:()=>pick(i)},ico(o),h('span.ddtx',null,o[1]),String(o[0])===String(cur)?icon('check'):null)));
    document.body.append(pop);
    const r=el.getBoundingClientRect(), w=Math.max(r.width,170);
    pop.style.minWidth=w+'px';
    const ph=Math.min(pop.scrollHeight,320), below=innerHeight-r.bottom-10, up=below<ph&&r.top>below;
    pop.style.left=Math.max(8,Math.min(r.left,innerWidth-w-8))+'px';
    if(up){ pop.style.bottom=(innerHeight-r.top+6)+'px'; pop.style.transformOrigin='bottom'; } else pop.style.top=(r.bottom+6)+'px';
    pop.style.maxHeight=Math.max(120,up?r.top-16:below)+'px';
    requestAnimationFrame(()=>pop.classList.add('in'));
    el.setAttribute('aria-expanded','true'); mark();
    document.addEventListener('pointerdown',away,true); document.addEventListener('keydown',key,true);
  };
  el.addEventListener('click',()=>pop?close():open());
  paint();
  return el;
}

/* ปุ่มเมนูเพิ่มเติม (⋮) แบบเลื่อนไหล items=[{label,fn,danger}] ใช้ยุบปุ่มรองที่รกจอให้เป็นระเบียบ */
function menuButton(items,label){
  let pop=null;
  const el=h('button.btn.small.icon-only',{type:'button','aria-label':label||'เพิ่มเติม','aria-haspopup':'menu','aria-expanded':'false'},icon('more'));
  const close=()=>{
    if(!pop) return; const p=pop; pop=null; p.classList.remove('in'); setTimeout(()=>p.remove(),170);
    document.removeEventListener('pointerdown',away,true); document.removeEventListener('keydown',key,true); el.setAttribute('aria-expanded','false');
  };
  const away=e=>{ if(pop&&!pop.contains(e.target)&&!el.contains(e.target)) close(); };
  const key=e=>{ if(e.key==='Escape'){ e.preventDefault(); close(); el.focus(); } };
  const open=()=>{
    document.querySelectorAll('.ddpop').forEach(x=>x.remove());
    pop=h('div.ddpop',{role:'menu'},items.map(it=>h('button.ddopt'+(it.danger?'.danger':''),{type:'button',role:'menuitem',onclick:()=>{close();it.fn();}},h('span.ddtx',null,it.label))));
    document.body.append(pop);
    const r=el.getBoundingClientRect(), w=Math.max(r.width,180);
    pop.style.minWidth=w+'px';
    const ph=Math.min(pop.scrollHeight,320), below=innerHeight-r.bottom-10, up=below<ph&&r.top>below;
    pop.style.left=Math.max(8,Math.min(r.right-w,innerWidth-w-8))+'px';
    if(up){ pop.style.bottom=(innerHeight-r.top+6)+'px'; pop.style.transformOrigin='bottom'; } else pop.style.top=(r.bottom+6)+'px';
    pop.style.maxHeight=Math.max(120,up?r.top-16:below)+'px';
    requestAnimationFrame(()=>pop.classList.add('in'));
    el.setAttribute('aria-expanded','true');
    document.addEventListener('pointerdown',away,true); document.addEventListener('keydown',key,true);
  };
  el.addEventListener('click',()=>pop?close():open());
  return el;
}
