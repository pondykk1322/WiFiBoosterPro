const native = window.Native;
window.__afterLang=l=>{ try{ native&&native.post(JSON.stringify({cmd:'lang',arg:l})); }catch(e){} };
const call = (cmd,arg) => native && native.post(JSON.stringify({cmd,arg:arg===undefined?'':arg}));
const state = {tab:'boost', seg:'signal', vpn:{direct:false,active:-1,blocking:false,queries:0,sdk:0}, net:null, scan:null, apps:null, extras:null,
  caps:null, usage:null, range:7, blocked:new Set(), filter:'', result:'', testing:false, finding:false, live:false, samples:[]};
const TABS=[['boost','bolt','เร่งเน็ต'],['block','block','บล็อกแอป'],['check','pulse','ตรวจสอบ'],['extras','apps','แอปเสริม'],['settings','gear','ตั้งค่า']];
const PROVIDERS=[['bolt','Cloudflare','เร็ว เน้นความเป็นส่วนตัว'],['globe','Google','เสถียร'],['shield','Quad9','บล็อกเว็บอันตราย'],['block','AdGuard','บล็อกโฆษณาและตัวติดตามบางส่วน']];
const $ = id => document.getElementById(id);
const head=(title,sub)=>h('header',null,h('h1',null,title),sub&&h('p.sub',null,sub));
const wide=(label,fn,kind,ico)=>btn(label,fn,'wide'+(kind?' '+kind:''),ico);
const empty=text=>h('div.list',null,h('div.empty',null,text));

function go(tab){
  if(state.live){ state.live=false; call('liveStop'); }
  state.tab=tab; renderNav(); render(true); load();
}
function load(){
  if(state.tab==='boost'||state.tab==='settings') call('state');
  if(state.tab==='boost'||state.tab==='settings') call('caps');
  if(state.tab==='check'&&state.seg==='usage') call('usage',state.range);
  if(state.tab==='block'){ call('state'); if(!state.apps) call('apps'); }
  if(state.tab==='check'&&(state.seg==='signal'||state.seg==='diag')) call('net');
  if(state.tab==='check'&&state.seg==='channels') call('scanResults');
  if(state.tab==='extras') call('extras');
}

function boostView(){
  const v=state.vpn, on=v.active>=0, name=on?PROVIDERS[v.active][1]:'';
  const title=state.finding?'กำลังหา DNS ที่เร็วสุด':on?'เปิดใช้ '+name+' อยู่':v.blocking&&!v.direct?'กำลังบล็อกแอปอยู่':'พร้อมเร่งการเปิดเว็บ';
  const sub=v.direct?(on?'ตั้งในระบบโดยตรง ไม่ใช้ VPN':'โหมดตั้งค่าตรง กดแล้วเปลี่ยนในระบบให้เลย')
    :on?'ส่งคำถาม DNS แล้ว '+v.queries+' ครั้ง':v.blocking?'เปิด DNS จะหยุดการบล็อกแอป':'ครั้งแรก Android จะขออนุญาต VPN';
  const stop=on?()=>call('dnsOff'):v.blocking&&!v.direct?()=>call('stop'):null;
  return [head('WiFi Booster Pro'),
    h('div.hero'+(on?'.on':'')+(state.finding?'.working':''),null,radar(on?'check':'wifi'),
      h('div.grow',null,h('h1',null,title),h('p.sub',null,sub),
        stop?wide('ปิด',stop,'','power'):wide('หาตัวเร็วสุดแล้วเปิด',()=>{if(state.finding)return;state.finding=true;render();call('fastest')},'primary','bolt'))),
    h('h2',null,'เลือก DNS เอง'),
    h('div.list',null,PROVIDERS.map((p,i)=>row(p[0],p[1],p[2],()=>call('dns',i),v.active===i?'ok':''))),
    h('h2',null,'ตั้งเวลาเปิดอัตโนมัติ'),scheduleView(),
    h('h2',null,'ควรรู้'),
    h('div.list',null,h('div.result.sub',null,'DNS ช่วยให้เริ่มเปิดเว็บและแอปเร็วขึ้น แต่ไม่เพิ่มความเร็วดาวน์โหลด'+(v.direct?'\nปิดแล้วแอปจะคืนค่า DNS ส่วนตัวเดิมให้':'\nVPN นี้ทำงานในเครื่อง ส่งออกเฉพาะคำถาม DNS\nถ้าตั้ง DNS ส่วนตัวของระบบไว้ ให้ปรับเป็นอัตโนมัติหรือปิดก่อน')))];
}
const fmt=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const parse=t=>{const x=/^(\d\d):(\d\d)$/.exec(t);return x?Math.min(1439,(+x[1])*60+(+x[2])):0};
function scheduleView(){
  const c=state.caps, sch=c&&c.sch||{on:false,start:1200,end:1380}, ok=!!(c&&c.direct);
  const t1=h('input',{type:'time',value:fmt(sch.start),'aria-label':'เวลาเริ่ม'}), t2=h('input',{type:'time',value:fmt(sch.end),'aria-label':'เวลาจบ'});
  const save=on=>call('sched',{on,start:parse(t1.value),end:parse(t2.value)});
  const sw=h('input.switch',{type:'checkbox',checked:sch.on&&ok,'aria-label':'เปิดการตั้งเวลา',disabled:!ok,onchange:()=>save(sw.checked)});
  [t1,t2].forEach(t=>{t.disabled=!ok;t.onchange=()=>{if(sw.checked)save(true)}});
  return h('div.list',null,
    h('label.row'+(ok?'':'.off'),null,h('span.ico',null,icon('pulse')),h('span.grow',null,h('b',null,'เปิด DNS ตามช่วงเวลา'),
      h('small',null,ok?'ถึงเวลาเริ่มจะเปิด DNS ที่เลือกล่าสุด ถึงเวลาจบจะคืนค่าเดิม':'ไม่รองรับ'),ok?null:h('small.why',null,'ต้องปลดสิทธิ์โหมดตั้งค่าตรงก่อน (ดูในแท็บตั้งค่า) เพราะการเปิด VPN เบื้องหลังทำไม่ได้')),sw),
    h('div.row',null,h('span.grow',null,h('small',null,'เริ่ม'),t1),h('span.grow',null,h('small',null,'จบ'),t2)));
}
const MB=b=>b>=1073741824?(b/1073741824).toFixed(2)+' GB':b>=1048576?(b/1048576).toFixed(b>=104857600?0:1)+' MB':Math.round(b/1024)+' KB';
function usage(){
  const u=state.usage, c=state.caps;
  const range=h('div.seg.mini',null,[[1,'วันนี้'],[7,'7 วัน'],[30,'30 วัน']].map(o=>h('button'+(state.range===o[0]?'.on':''),{onclick:()=>{state.range=o[0];state.usage=null;render();call('usage',o[0])}},o[1])));
  if(c&&!c.usage) return [h('div.list',null,h('div.result',null,'ดูว่าแต่ละแอปใช้เน็ตไปเท่าไหร่ ต้องเปิดสิทธิ์ "การเข้าถึงข้อมูลการใช้งาน" ให้แอปนี้ก่อน (ระบบไม่มีทางเปิดให้อัตโนมัติ)\nหน้าถัดไปให้หา WiFi Booster Pro แล้วกดเปิด')),wide('เปิดหน้าสิทธิ์',()=>call('open','usage'),'primary','gear')];
  if(!u) return [range,empty('กำลังอ่านข้อมูล…')];
  if(!u.apps) return [range,empty('อ่านข้อมูลไม่ได้ ลองเปิดสิทธิ์ใหม่')];
  const d=u.daily, max=Math.max(1,...d.map(x=>x.wifi+x.mobile));
  const tw=d.reduce((a,x)=>a+x.wifi,0), tm=d.reduce((a,x)=>a+x.mobile,0);
  const bars=h('div.dbars',null,d.map(x=>h('div.dcol',{title:x.d},h('div.dstack',null,h('i.m',{style:'height:'+(x.mobile/max*100)+'%'}),h('i.w',{style:'height:'+(x.wifi/max*100)+'%'})),h('small',null,x.d))));
  const appMax=Math.max(1,...u.apps.map(a=>a.wifi+a.mobile));
  return [range,h('div.stats',null,stat('Wi-Fi รวม',MB(tw)),stat(u.mobileOk?'เน็ตมือถือรวม':'เน็ตมือถือ',u.mobileOk?MB(tm):'อ่านไม่ได้')),
    h('h2',null,'รายวัน (ฟ้า = Wi-Fi, น้ำเงิน = มือถือ)'),bars,
    h('h2',null,'แอปที่ใช้มากสุด'),
    h('div.list',null,u.apps.length?u.apps.map(a=>{const bar=h('i');bar.style.width=Math.max(3,(a.wifi+a.mobile)/appMax*100)+'%';
      return h('div.row',null,h('span.grow',null,h('b',null,a.name),h('small',null,'Wi-Fi '+MB(a.wifi)+(u.mobileOk?'  ·  มือถือ '+MB(a.mobile):'')),h('div.meter',null,bar)),h('span.badge',null,MB(a.wifi+a.mobile)))}):[h('div.empty',null,'ยังไม่มีข้อมูล')])];
}
function capsView(){
  const c=state.caps;
  if(!c) return h('div.list',null,h('div.empty',null,'กำลังตรวจเครื่อง…'));
  const items=[
    ['wifi','Wi-Fi',c.wifi,'เครื่องนี้ไม่มีฮาร์ดแวร์ Wi-Fi'],
    ['shield','DNS ผ่าน VPN',true,''],
    ['bolt','DNS ตั้งตรงในระบบ',c.sdk>=28&&c.direct,c.sdk<28?'ต้องใช้ Android 9 ขึ้นไป':'ยังไม่ได้ปลดสิทธิ์ (ทำครั้งเดียวผ่านคอม)'],
    ['pulse','ตั้งเวลาอัตโนมัติ',c.direct,'ต้องปลดสิทธิ์โหมดตั้งค่าตรงก่อน'],
    ['search','สแกนช่อง Wi-Fi',c.loc,'ยังไม่ได้อนุญาตตำแหน่งแบบแม่นยำ'],
    ['leaf','ประวัติการใช้ข้อมูล',c.usage,'ยังไม่ได้เปิดสิทธิ์เข้าถึงข้อมูลการใช้งาน'],
    ['sliders','แผงอินเทอร์เน็ตด่วน',c.sdk>=29,'ต้องใช้ Android 10 ขึ้นไป']];
  return [h('h2',null,'เครื่องนี้ทำอะไรได้บ้าง'),h('div.list',null,
    h('div.row',null,h('span.ico',null,icon('phone')),h('span.grow',null,h('b',null,c.model),h('small',null,c.brand+' · Android SDK '+c.sdk))),
    items.map(i=>h('div.row'+(i[2]?'':'.off'),null,h('span.ico'+(i[2]?'.ok':''),null,icon(i[2]?'check':i[0])),
      h('span.grow',null,h('b',null,i[1]),i[2]?null:h('small.why',null,i[3])),h('span.badge'+(i[2]?'.ok':'.na'),null,i[2]?'พร้อม':'ไม่รองรับ'))))];
}
function themeView(){
  const cur=currentTheme(), mk=(v,t)=>h('button'+(cur===v?'.on':''),{onclick:()=>{setTheme(v);call('pref',v);render()}},t);
  return [h('h2',null,'หน้าตา'),h('div.list',null,h('div.row',null,h('span.ico',null,icon(cur==='light'?'sun':'moon')),h('span.grow',null,h('b',null,'ธีม')),
    h('div.seg.two',null,mk('light','สว่าง'),mk('dark','มืด'))),
    h('div.row',null,h('span.ico',null,icon('globe')),h('span.grow',null,h('b',null,'ภาษา / Language')),
      h('div.seg.two',null,...[['th','ไทย'],['en','English']].map(o=>h('button'+((window.I18N?I18N.lang:'th')===o[0]?'.on':''),{onclick:()=>{ if(window.I18N){ I18N.set(o[0]); render(); renderNav&&renderNav(); } }},o[1])))))];
}
const BRANDS={
  realme:['Realme / Oppo / OnePlus (ColorOS)',['เปิดตัวเลือกนักพัฒนา แล้วเปิด "การแก้ไขข้อบกพร่อง USB"','เลื่อนลงหา "ปิดการตรวจสอบสิทธิ์" (Disable permission monitoring) แล้วเปิดสวิตช์ ถ้าไม่ปิด คำสั่งปลดสิทธิ์จะขึ้น SecurityException','ต่อสาย เลือกโหมดถ่ายโอนไฟล์ แล้วกดอนุญาตบนหน้าจอเมื่อถามคีย์ RSA','รัน GRANT-PERMISSION.bat'],'ตั้งเวลา: ตั้งแอปนี้เป็น "อนุญาตเริ่มอัตโนมัติ" และแบตเตอรี่ "ไม่จำกัด"'],
  xiaomi:['Xiaomi / Redmi / POCO (HyperOS, MIUI)',['เปิดตัวเลือกนักพัฒนา แล้วเปิด "การแก้ไขข้อบกพร่อง USB"','เปิด "การแก้ไขข้อบกพร่อง USB (การตั้งค่าความปลอดภัย)" ด้วย (อาจต้องล็อกอิน Mi Account)','ต่อสายแล้วกดอนุญาตคีย์ RSA','รัน GRANT-PERMISSION.bat'],'ตั้งเวลา: เปิด "เริ่มอัตโนมัติ" ให้แอปนี้ และตั้งประหยัดแบตเป็น "ไม่มีข้อจำกัด"'],
  samsung:['Samsung (One UI)',['เปิดตัวเลือกนักพัฒนา แล้วเปิด "การแก้ไขข้อบกพร่อง USB"','ถ้ามี "Auto Blocker" ให้ปิดชั่วคราว เพราะบล็อกคำสั่งผ่านสาย USB','ต่อสายแล้วกดอนุญาตคีย์ RSA','รัน GRANT-PERMISSION.bat'],'ตั้งเวลา: เพิ่มแอปนี้ใน "แอปที่ไม่เข้าสู่โหมดสลีป" (การดูแลแบตเตอรี่)'],
  vivo:['Vivo / iQOO (Funtouch, OriginOS)',['เปิดตัวเลือกนักพัฒนา แล้วเปิด "การแก้ไขข้อบกพร่อง USB"','ต่อสาย เลือกโหมดถ่ายโอนไฟล์ แล้วกดอนุญาตคีย์ RSA','รัน GRANT-PERMISSION.bat'],'ตั้งเวลา: อนุญาต "เริ่มอัตโนมัติ" และการทำงานเบื้องหลังให้แอปนี้'],
  huawei:['Huawei / Honor',['เปิดตัวเลือกนักพัฒนา แล้วเปิด "การแก้ไขข้อบกพร่อง USB"','เปิด "อนุญาต ADB แม้ในโหมดชาร์จอย่างเดียว" ถ้ามี','ต่อสายแล้วกดอนุญาตคีย์ RSA','รัน GRANT-PERMISSION.bat'],'ตั้งเวลา: ตั้งการเปิดแอปเป็น "จัดการด้วยตนเอง" แล้วเปิดเริ่มอัตโนมัติ'],
  other:['ขั้นตอนทั่วไป',['เปิดตัวเลือกนักพัฒนา (แตะหมายเลขบิลด์ 7 ครั้ง) แล้วเปิด "การแก้ไขข้อบกพร่อง USB"','ต่อสายเข้าคอม เลือกโหมดถ่ายโอนไฟล์ แล้วกดอนุญาตคีย์ RSA','รัน GRANT-PERMISSION.bat','ถ้ายังไม่ผ่าน มองหาตัวเลือกความปลอดภัยของ USB debugging ในตัวเลือกนักพัฒนาของยี่ห้อนั้น'],'ตั้งเวลา: อนุญาตให้แอปนี้ทำงานเบื้องหลังและไม่ถูกจำกัดแบตเตอรี่']
};
function brandView(){
  const c=state.caps, b=c?c.brand:'';
  const key=/realme|oppo|oneplus/.test(b)?'realme':/xiaomi|redmi|poco/.test(b)?'xiaomi':/samsung/.test(b)?'samsung':/vivo|iqoo/.test(b)?'vivo':/huawei|honor/.test(b)?'huawei':'other';
  const g=BRANDS[key];
  return h('div.list',null,h('div.result',null,g[0]+(c?'\nเครื่องของคุณ: '+c.model:'')+'\n\n'+g[1].map((t,i)=>(i+1)+'. '+t).join('\n')+'\n\n'+g[2]));
}
const VIEWS={
  boost(){
    return boostView();
  },
  block(){
    const on=state.vpn.blocking;
    const count=h('span.sub'), update=()=>count.textContent='เลือกแล้ว '+state.blocked.size+' แอป';
    update();
    const list=h('div.list');
    const fill=()=>{
      const q=state.filter.toLowerCase(), items=(state.apps||[]).filter(a=>a.name.toLowerCase().includes(q));
      list.replaceChildren(...(items.length?items.map(a=>{
        const sw=h('input.switch',{type:'checkbox',checked:state.blocked.has(a.pkg),'aria-label':a.name,onchange:()=>{
          sw.checked?state.blocked.add(a.pkg):state.blocked.delete(a.pkg); call('saveBlocked',[...state.blocked]); update();}});
        return h('label.row',null,a.icon?h('img.appicon',{src:'data:image/png;base64,'+a.icon,alt:''}):h('span.ico',null,icon('apps')),h('span.grow',null,h('b',null,a.name)),sw);
      }):[h('div.empty',null,state.apps?'ไม่พบแอป':'กำลังโหลดรายชื่อแอป…')]));
    };
    fill();
    return [head('บล็อกเน็ตรายแอป',state.vpn.direct?'เปิดสวิตช์แอปที่ไม่ให้ใช้เน็ต ใช้พร้อม DNS ของระบบได้':'เปิดสวิตช์แอปที่ไม่ให้ใช้เน็ต ใช้พร้อมโหมด DNS ผ่าน VPN ไม่ได้'),
      h('div.sticky',null,
        h('div.bar',null,btn(on?'ใช้รายการใหม่':'เริ่มบล็อก',()=>state.blocked.size?call('block'):toast('เลือกแอปก่อน'),'primary','block'),on&&btn('หยุด',()=>call('stop')),count),
        h('input',{type:'search',placeholder:'ค้นหาแอป',value:state.filter,style:'margin-top:10px',oninput:e=>{state.filter=e.target.value;fill()}})),
      list];
  },
  check(){
    const seg=h('div.seg.five',null,[['signal','สัญญาณ'],['diag','วินิจฉัย'],['channels','ช่อง'],['test','ทดสอบ'],['usage','ข้อมูล']].map(s=>h('button'+(state.seg===s[0]?'.on':''),{onclick:()=>{
      if(state.live){state.live=false;call('liveStop')} state.seg=s[0];render(true);load();}},s[1])));
    return [head('ตรวจสอบเครือข่าย'),seg,({signal,diag:diagv,channels,test,usage})[state.seg]()];
  },
  extras(){
    return [head('แอปเสริม','แอปเครือข่ายที่แนะนำ ไม่จำเป็นต้องติดตั้งทุกตัว'),
      state.extras?h('div.list',null,state.extras.map((a,i)=>h('div.row',null,h('span.ico'+(a.installed?'.ok':''),null,icon(a.installed?'check':'download')),
        h('span.grow',null,h('b',null,a.name),h('small',null,a.desc)),btn(a.installed?'เปิด':'โหลด',()=>call('extra',i),'small'+(a.installed?'':' primary'))))):empty('กำลังโหลด…')];
  },
  settings(){
    const copy=(n,host)=>row('copy',n,host,()=>call('copy',host));
    const link=(ico,t,d,k)=>row(ico,t,d,()=>call('open',k));
    const CMD='adb shell pm grant com.wifibooster.pro android.permission.WRITE_SECURE_SETTINGS';
    const direct=state.vpn.direct
      ? [h('div.row',null,h('span.ico.ok',null,icon('check')),h('span.grow',null,h('b',null,'ปลดสิทธิ์แล้ว'),h('small',null,'แอปตั้ง DNS ส่วนตัวของระบบได้เอง')))]
      : state.vpn.sdk&&state.vpn.sdk<28
        ? [h('div.result',null,'ต้องเป็น Android 9 ขึ้นไป เครื่องนี้ใช้โหมด VPN ได้ตามปกติ')]
        : [h('div.result',null,'ทำครั้งเดียว ไม่ต้อง root\n1. เปิดตัวเลือกนักพัฒนา (แตะ หมายเลขบิลด์ 7 ครั้ง)\n2. เปิดการแก้ไขข้อบกพร่อง USB แล้วต่อสายเข้าคอม\n3. ดับเบิลคลิก GRANT-PERMISSION.bat ในคอม'),
           row('gear','เปิดตัวเลือกนักพัฒนา','ถ้ายังไม่เปิด จะเข้าหน้านี้ไม่ได้',()=>call('open','developer')),
           row('copy','คัดลอกคำสั่ง','สำหรับพิมพ์เองในคอม',()=>call('copy',CMD))];
    const U=state.upd;
    const updRow=row('refresh',U&&U.newer?'มีเวอร์ชันใหม่ '+U.name:'อัปเดตแอป',U?'ล่าสุดบนเซิร์ฟเวอร์ '+U.name+' · ของคุณ '+U.cur+(U.newer?' · แตะเพื่ออัปเดต':' · ล่าสุดแล้ว'):'แตะเพื่อตรวจอัปเดต',()=>{ if(U&&U.newer) askUpdate(); else { toast('กำลังตรวจ…'); state.updAsked=true; call('updCheck'); } });
    return [head('ตั้งค่าระบบ'),capsView(),themeView(),h('h2',null,'อัปเดต'),h('div.list',null,updRow),
      h('h2',null,'วิธีให้สิทธิ์ตามยี่ห้อ'),brandView(),
      h('h2',null,'โหมดตั้งค่าตรง'),h('div.list',null,direct),
      h('h2',null,'ปุ่มลัดและการเปิดอัตโนมัติ'),
      h('div.list',null,
        h('div.result',null,'ปุ่มลัด: ดึงแผงตั้งค่าด่วนลงมา กดแก้ไข แล้วลากปุ่ม DNS ของแอปนี้ขึ้นไป\nเปิดเองหลังรีบูต: '+(state.vpn.direct?'DNS ของระบบคงอยู่หลังรีบูตอยู่แล้ว':'ในหน้า VPN ของระบบ กดรูปเฟืองของ WiFi Booster แล้วเปิด VPN แบบเปิดตลอด')),
        !state.vpn.direct&&row('shield','เปิดหน้า VPN ของระบบ','อย่าเปิดตัวเลือกบล็อกการเชื่อมต่อที่ไม่ใช้ VPN',()=>call('open','vpn'))),
      h('h2',null,'DNS ส่วนตัว (ทางเลือกแทน VPN)'),
      h('div.list',null,copy('Cloudflare','one.one.one.one'),copy('Google','dns.google'),copy('Quad9','dns.quad9.net'),link('globe','เครือข่ายและอินเทอร์เน็ต','คัดลอกชื่อแล้วนำไปวางที่ DNS ส่วนตัว','wireless')),
      h('h2',null,'Wi-Fi และข้อมูล'),
      h('div.list',null,link('wifi','หน้า Wi-Fi','ลืมเครือข่าย ตั้ง IP หรือ DHCP','wifi'),link('sliders','แผงอินเทอร์เน็ตด่วน','สำหรับ Android 10 ขึ้นไป','panel'),
        link('leaf','การใช้ข้อมูล','จำกัดเน็ตเบื้องหลัง','data'),link('bolt','การเพิ่มประสิทธิภาพแบตเตอรี่','ดูแอปที่ถูกจำกัดพลังงาน','battery'),link('gear','ตั้งค่าหลัก','เมนูตั้งค่าของเครื่อง','settings')),
      h('h2',null,'ถ้ายังช้าหรือหลุดบ่อย'),
      h('div.list',null,h('div.result',null,'1. ปิดแล้วเปิดโหมดเครื่องบิน\n2. ลืมเครือข่ายแล้วเชื่อมต่อใหม่\n3. รีสตาร์ทเราท์เตอร์และมือถือ\n4. รีเซ็ตการตั้งค่าเครือข่าย (รหัส Wi-Fi ที่บันทึกไว้จะหายทั้งหมด)'))];
  }
};

/* ---------- แท็บตรวจสอบ ---------- */
const toneOf=r=>r>=-67?['ดี','var(--ok)']:r>=-75?['พอใช้','var(--warn)']:['อ่อน','var(--bad)'];
function gauge(rssi){
  const ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg'); svg.setAttribute('viewBox','0 0 200 200');
  const R=86, C=2*Math.PI*R, arc=C*.75, pct=rssi==null?0:Math.max(0,Math.min(1,(rssi+100)/50));
  const ring=(cls,len)=>{const c=document.createElementNS(ns,'circle');for(const[k,v]of Object.entries({cx:100,cy:100,r:R,class:cls,'stroke-dasharray':len+' '+C}))c.setAttribute(k,v);svg.append(c);return c};
  ring('track',arc); const v=ring('value',arc);
  v.style.stroke=rssi==null?'transparent':toneOf(rssi)[1];
  v.style.strokeDashoffset=state.live?arc*(1-pct):arc;
  requestAnimationFrame(()=>requestAnimationFrame(()=>v.style.strokeDashoffset=arc*(1-pct)));
  return h('div.gauge',null,svg,h('div',null,h('b',null,rssi==null?'-':String(rssi)),h('span.sub',null,rssi==null?'ไม่มีสัญญาณ':'dBm  '+toneOf(rssi)[0])));
}
const stat=(k,v)=>h('div',null,h('small',null,k),h('b',null,v));
function signal(){
  const n=state.net;
  if(!n) return empty('กำลังอ่านค่า…');
  if(!n.connected) return [empty('ยังไม่ได้เชื่อมต่อ Wi-Fi'),wide('ลองอีกครั้ง',()=>call('net'),'primary','refresh')];
  const out=[gauge(n.rssi)];
  if(state.live){
    const s=state.samples, pts=s.map((v,i)=>(i*100/59).toFixed(1)+','+(100-Math.max(0,Math.min(1,(v+95)/60))*100).toFixed(1)).join(' ');
    const ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg'), line=document.createElementNS(ns,'polyline');
    svg.setAttribute('viewBox','0 0 100 100'); svg.setAttribute('preserveAspectRatio','none'); svg.setAttribute('class','chart'); line.setAttribute('points',pts); svg.append(line);
    out.push(h('div.stats',null,stat('ความเร็วลิงก์',n.link+' Mbps'),stat('Ping เราท์เตอร์',n.ping||'-'),stat('ดีสุด',Math.max(...s)+' dBm'),stat('แย่สุด',Math.min(...s)+' dBm')),svg,
      wide('หยุดวัด',()=>{state.live=false;call('liveStop');render()},'','power'));
  }else{
    out.push(h('div.stats',null,stat('ชื่อเครือข่าย',n.ssid),stat('ย่านและช่อง',n.band+' ช่อง '+n.channel),stat('ความเร็วลิงก์',n.link+' Mbps'),stat('IP เครื่อง',n.ip),stat('เราท์เตอร์',n.gateway),stat('DNS',n.dns)),
      wide('วัดสดหาจุดสัญญาณดี',()=>{state.live=true;state.samples=[n.rssi];call('liveStart');render()},'primary','pulse'),wide('รีเฟรช',()=>call('net'),'','refresh'));
  }
  return out;
}
function channels(){
  const s=state.scan, again=wide('สแกนใหม่',()=>{toast('กำลังสแกน…');call('scan')},'primary','search');
  if(!s) return empty('กำลังอ่านผลสแกน…');
  if(s.needPermission) return [empty('Android ต้องใช้สิทธิ์ตำแหน่งแบบแม่นยำจึงจะสแกน Wi-Fi ได้'),wide('เปิดหน้าสิทธิ์ของแอป',()=>call('open','app'),'primary')];
  if(!s.items.length) return [empty('ยังไม่มีผลสแกน เปิด Wi-Fi และตำแหน่ง (GPS) แล้วสแกนใหม่'),again];
  return [h('div.hero',null,h('div.grow',null,h('h1',null,'ช่อง 2.4GHz ที่โล่งสุด: '+s.best),h('p.sub',null,'มี '+s.crowd+' สัญญาณทับซ้อน เปลี่ยนได้ที่เราท์เตอร์'))),again,
    h('h2',null,'เครือข่ายรอบข้าง '+s.items.length+' รายการ'),
    h('div.list',null,s.items.map(i=>{const bar=h('i');bar.style.width=Math.max(4,Math.min(100,2*(i.level+100)))+'%';
      return h('div.row',null,h('span.grow',null,h('b',null,i.ssid),h('small',null,i.band+' ช่อง '+i.channel),h('div.meter',null,bar)),h('span.badge',null,i.level+' dBm'))}))];
}
/* ---------- v3.7: วินิจฉัย + Bufferbloat ---------- */
function findings(){
  const n=state.net, d=state.dg, L=[];
  if(!n||!n.connected) L.push({st:'bad',t:'ยังไม่ได้เชื่อมต่อ Wi-Fi',d:'ต่อ Wi-Fi ก่อนแล้ววินิจฉัยอีกครั้ง',fix:['เปิดตั้งค่า Wi-Fi',()=>call('open','wifi')]});
  else if(n.rssi<=-80) L.push({st:'bad',t:'สัญญาณอ่อนมาก ('+n.rssi+' dBm)',d:'ขยับเข้าใกล้เราท์เตอร์ หรือวัดสดเพื่อหาจุดที่สัญญาณดี',fix:['วัดสดหาจุดสัญญาณดี',()=>{state.seg='signal';state.live=true;state.samples=[n.rssi];call('liveStart');render(true);}]});
  else if(n.rssi<=-70) L.push({st:'warn',t:'สัญญาณปานกลาง ('+n.rssi+' dBm)',d:'อาจทำให้ปิงสูงและหลุดง่าย ลองย้ายช่องที่โล่งกว่า',fix:['ดูช่องที่โล่งสุด',()=>{state.seg='channels';render(true);load();}]});
  else L.push({st:'ok',t:'สัญญาณดี ('+n.rssi+' dBm)',d:(n.band||'')+' ช่อง '+(n.channel||'-')});
  if(d){
    if(d.gwAvg!==undefined){
      if(d.gwLoss>=50||d.gwAvg<0) L.push({st:'bad',t:'ติดต่อเราท์เตอร์ไม่ค่อยได้',d:'แพ็กเก็ตหาย '+d.gwLoss+'% ปัญหาอยู่ที่สัญญาณ Wi-Fi ระหว่างมือถือกับเราท์เตอร์',fix:['ดูช่องที่โล่งสุด',()=>{state.seg='channels';render(true);load();}]});
      else if(d.gwLoss>0||d.gwAvg>30) L.push({st:'warn',t:'ปิงถึงเราท์เตอร์ไม่นิ่ง ('+Math.round(d.gwAvg)+' ms, หาย '+d.gwLoss+'%)',d:'ปกติควรต่ำกว่า 10 ms มักเกิดจากสัญญาณรบกวนหรือช่องแออัด',fix:['ดูช่องที่โล่งสุด',()=>{state.seg='channels';render(true);load();}]});
      else L.push({st:'ok',t:'ถึงเราท์เตอร์ได้ดี ('+Math.round(d.gwAvg)+' ms)',d:''});
    }
    if(d.netAvg<0) L.push({st:'bad',t:'ออกอินเทอร์เน็ตไม่ได้',d:'ลองปิดเปิด Wi-Fi หรือรีสตาร์ทเราท์เตอร์',fix:['เปิดตั้งค่า Wi-Fi',()=>call('open','wifi')]});
    else if(d.netLoss>=25||d.netAvg>80) L.push({st:'warn',t:'ปิงไปอินเทอร์เน็ตสูง ('+Math.round(d.netAvg)+' ms, หาย '+d.netLoss+'%)',d:'ถ้าถึงเราท์เตอร์ปกติ ปัญหามักอยู่ที่ผู้ให้บริการเน็ต หรือมีคนในบ้านโหลดหนัก',fix:['ใช้ DNS ที่เร็วสุด',()=>call('fastest')]});
    else L.push({st:'ok',t:'ออกอินเทอร์เน็ตได้ ('+Math.round(d.netAvg)+' ms)',d:''});
    if(d.dnsMs<0) L.push({st:'bad',t:'แปลงชื่อเว็บไม่ได้',d:'DNS ของเครือข่ายไม่ตอบ',fix:['ใช้ DNS ที่เร็วสุด',()=>call('fastest')]});
    else if(d.dnsMs>250) L.push({st:'warn',t:'DNS ตอบช้า ('+d.dnsMs+' ms)',d:'เว็บจะเริ่มโหลดช้า เปลี่ยนไปใช้ DNS ที่เร็วกว่าได้',fix:['ใช้ DNS ที่เร็วสุด',()=>call('fastest')]});
    else L.push({st:'ok',t:'DNS ตอบเร็ว ('+d.dnsMs+' ms)',d:''});
  }
  const b=state.bb;
  if(b){ const bad=b.grade==='D'||b.grade==='F';
    if(b.grade==='A'||b.grade==='B') L.push({st:'ok',t:'Bufferbloat เกรด '+b.grade,d:'ปิงเพิ่ม '+Math.round(b.inc)+' ms ตอนโหลดเต็มท่อ ถือว่าดี'});
    else L.push({st:bad?'bad':'warn',t:'Bufferbloat เกรด '+b.grade+' (ปิงเพิ่ม '+Math.round(b.inc)+' ms ตอนโหลดเต็มท่อ)',d:'ตอนมีคนโหลดไฟล์/ดูวิดีโอ ปิงเกมจะพุ่ง แก้ที่เราท์เตอร์: เปิด QoS/Smart Queue (SQM) หรือจำกัดความเร็วรวมให้ต่ำกว่าที่ได้จริงประมาณ 10%'});
  }
  return L;
}
function diagv(){
  const L=findings(), bad=L.filter(x=>x.st==='bad').length, warn=L.filter(x=>x.st==='warn').length, busy=state.testing;
  const title=busy?'กำลังวินิจฉัย…':!state.dg?'ตรวจปัญหาเครือข่ายอัตโนมัติ':bad?'พบปัญหา: '+bad:warn?'ใช้งานได้ แต่มี '+warn+' เรื่องที่ควรปรับ':'เครือข่ายปกติดี';
  const sub=busy?'ตรวจสัญญาณ ปิง และ DNS ใช้เวลาไม่กี่วินาที':!state.dg?'กดวินิจฉัย แอปจะบอกว่าอะไรผิดและมีปุ่มแก้ให้':'กดปุ่มแก้ในแต่ละรายการได้เลย';
  const cards=L.sort((a,b)=>({bad:0,warn:1,ok:2}[a.st]-{bad:0,warn:1,ok:2}[b.st])).map(x=>h('div.row.chk.'+x.st,null,h('span.ico',null,icon(x.st==='ok'?'check':x.st==='bad'?'x':'info')),
    h('span.grow',null,h('b',null,x.t),x.d?h('small',null,x.d):null),x.fix?btn(x.fix[0],x.fix[1],'small primary'):null));
  return [h('div.hero',null,h('div.grow',null,h('h1',null,title),h('p.sub',null,sub),
    h('div.bar',{style:'margin-top:12px'},btn(busy?'กำลังตรวจ…':'วินิจฉัยตอนนี้',()=>{ if(state.testing) return toast('กำลังทดสอบอยู่'); state.testing=true; state.dg=null; call('diag'); render(); },'primary','pulse'),
      btn('ทดสอบ Bufferbloat',()=>{ if(state.testing) return toast('กำลังทดสอบอยู่'); state.testing=true; state.result=''; call('bloat'); render(); },'','gauge')))),
    cards.length?h('div.list',{style:'margin-top:14px'},...cards):null,
    h('p.sub',{style:'margin-top:12px'},'Bufferbloat คือปิงที่พุ่งตอนเน็ตถูกใช้เต็มท่อ ทำให้เกมกระตุกทั้งที่ความเร็วสูง')];
}
function test(){
  const start=k=>{ if(state.testing) return toast('กำลังทดสอบอยู่'); state.testing=true; state.result=''; call(k); render(); };
  return [h('div.list',null,row('gauge','ทดสอบ Ping','เราท์เตอร์ Cloudflare และ Google',()=>start('ping')),row('download','ทดสอบความเร็ว','ดาวน์โหลดประมาณ 10 MB',()=>start('speed')),row('globe','เทียบความเร็ว DNS','หาเจ้าที่ตอบเร็วสุด',()=>start('dnsbench'))),
    h('h2',null,state.testing?'กำลังทดสอบ…':'ผลการทดสอบ'),h('div.list',null,h('div.result',null,state.result||(state.testing?'รอสักครู่':'เลือกการทดสอบด้านบน')))];
}

function render(animate){
  const main=$('main'), top=main.scrollTop;
  $('view').replaceChildren(h('div'+(animate?'.page':''),null,VIEWS[state.tab]()));
  main.scrollTop=animate?0:top;
}
function renderNav(){
  $('nav').replaceChildren(...TABS.map(t=>h('button'+(state.tab===t[0]?'.on':''),{onclick:()=>go(t[0])},h('span',null,icon(t[1])),t[2])));
}
/* ---------- ข้อมูลจากฝั่ง Android ---------- */
const WB={back(){
  const shade=document.querySelector('.shade');
  if(shade){shade.click();return true;}
  if(state.tab==='check'&&state.seg!=='signal'){state.seg='signal';render(true);load();return true;}
  if(state.tab!=='boost'){go('boost');return true;}
  return false;
},recv(m){
  const d=m.data, here=t=>state.tab===t;
  if(m.t==='state'){ const changed=JSON.stringify(state.vpn)!==JSON.stringify(d); state.vpn=d; if(changed&&(here('boost')||here('block')||here('settings'))) render(); }
  else if(m.t==='net'){ state.net=d; if(here('check')&&state.seg==='signal') render(); }
  else if(m.t==='live'){ if(!state.live) return; state.net=Object.assign({},state.net,d); if(d.connected){state.samples.push(d.rssi); if(state.samples.length>60) state.samples.shift();} else state.live=false; render(); }
  else if(m.t==='scan'){ state.scan=d; if(here('check')&&state.seg==='channels') render(); }
  else if(m.t==='apps'){ state.apps=d.apps; state.blocked=new Set(d.blocked); if(here('block')) render(); }
  else if(m.t==='caps'){ state.caps=d; if(here('boost')||here('settings')) render(); }
  else if(m.t==='usage'){ state.usage=d; if(here('check')&&state.seg==='usage') render(); }
  else if(m.t==='extras'){ state.extras=d; if(here('extras')) render(); }
  else if(m.t==='diag'){ state.dg=d; if(here('check')&&state.seg==='diag') render(); }
  else if(m.t==='bloat'){ state.bb=d; if(here('check')&&state.seg==='diag') render(); }
  else if(m.t==='line'){ state.result+=(state.result?'\n':'')+d; if(here('check')&&state.seg==='test') render(); }
  else if(m.t==='testDone'){ state.testing=false; if(here('check')&&(state.seg==='test'||state.seg==='diag')) render(); }
  else if(m.t==='found'){ state.finding=false; if(here('boost')) render(); }
  else if(m.t==='upd'){ state.upd=d; if(here('settings')) render(); if(d.newer&&!state.updAsked&&!state.updBusy){ state.updAsked=true; askUpdate(); } }
  else if(m.t==='updp'){ state.updp=d; paintUpd(); }
  else if(m.t==='updfail'){ state.updBusy=false; state.updp=null; paintUpd(); toast(d); }
  else if(m.t==='toast') toast(d);
  else if(m.t==='resume'){ if(state.live){state.live=false;render();} load(); }
}};
window.WB=WB;
function paintUpd(){
  let o=document.getElementById('updov');
  if(!state.updBusy||state.updp==null){ if(o) o.remove(); return; }
  if(!o){ o=h('div.shade',{id:'updov'},h('div.modal',null,h('h1',null,'กำลังอัปเดต'),h('p',{id:'updtx'},''),h('div',{style:'height:8px;background:var(--meterbg);border-radius:6px;overflow:hidden'},h('div',{id:'updbar',style:'height:100%;width:0;background:var(--grad);transition:width .3s'})))); document.body.append(o); }
  document.getElementById('updbar').style.width=state.updp+'%';
  document.getElementById('updtx').textContent=state.updp<100?'ดาวน์โหลด '+state.updp+'% ห้ามปิดแอป':'ตรวจไฟล์แล้ว กำลังส่งให้ระบบติดตั้ง ถ้าระบบถามให้กด "อัปเดต" แล้วเปิดแอปใหม่อีกครั้ง';
}
function askUpdate(){
  const U=state.upd; if(!U||!U.newer||state.updBusy) return;
  confirmBox('มีเวอร์ชันใหม่ '+U.name,'เวอร์ชันของคุณคือ '+U.cur+' กดอัปเดตแล้วแอปจะดาวน์โหลด ตรวจความถูกต้อง และติดตั้งทับตัวเก่าให้ ข้อมูลและการตั้งค่าไม่หาย (ระบบ Android อาจถามยืนยันอีกครั้ง)','อัปเดตเลย').then(ok=>{ if(!ok) return; state.updBusy=true; state.updp=0; paintUpd(); call('updInstall'); });
}
try{const th=native&&native.theme&&native.theme(); if(th) setTheme(th);}catch(e){}
renderNav(); render(true); load(); setTimeout(()=>call('updCheck'),2500);
