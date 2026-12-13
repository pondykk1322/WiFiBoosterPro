const host = window.chrome && window.chrome.webview;
const send = m => host && host.postMessage(JSON.stringify(m));
const PREFS = window.__prefs || {};
const store = {
  get(k,d){ if(PREFS[k]!==undefined) return PREFS[k]; try{ return localStorage.getItem(k) ?? d; }catch(e){ return d; } },
  set(k,v){ PREFS[k]=String(v); send({cmd:'pref',key:k,val:String(v)}); try{ localStorage.setItem(k,v); }catch(e){} }
};
const state = {
  page:'quick', busy:false, queue:[], adapter:null, up:false, current:null, failed:false,
  tweaks:[], status:{}, picked:new Set(), support:{}, caps:{}, presets:{}, chk:{},
  drivers:[], drvFilter:'', profiles:[], wlan:null, rec:null, ipInput:'',
  chkMode:'balanced', steps:[], last:null, res:null,
  vpn:{env:null,ping:{},geo:{},cf:'',sort:'name',profiles:[],st:'idle',ip:'',msg:'',pub:'',name:''}, link:{mode:'auto',kind:'wifi',name:''}, ladp:{}, upd:null, pre:[], preFresh:false,
  wd:{on:false, state:'off', msg:'ปิดอยู่', interval:store.get('wd.iv','10')},
  games:[], gping:{}, gsum:null, gpid:null, phone:null, ipchk:null,
  rules:[], ruleState:{}, rulesOn:false, ruleDraft:'', ruleMode:'game', autostart:null,
  nets:[], cur:null, chrec:{}, hist:[], hsum:null, histHours:store.get('hist.h','6'), mon:{on:false, last:null, err:''}
};

const PAGES = [
  ['vpn','shield','VPN (OpenVPN)','นำเข้าไฟล์ .ovpn แล้วเชื่อมต่อจากในแอปนี้ ใช้ OpenVPN ที่ติดตั้งไว้ในเครื่อง'],
  ['lan','plug','สาย LAN','ตรวจสายและการ์ด LAN เฝ้าสายอัตโนมัติ เลือกว่าจะปรับ Wi-Fi หรือ LAN'],
  ['quick','bolt','โหมดด่วน','เลือกสิ่งที่ต้องการ โปรแกรมจัดการให้ พร้อมเช็คลิสต์ว่าทำครบหรือยัง'],
  ['dns','globe','DNS','เลือกผู้ให้บริการแปลงชื่อเว็บ'],
  ['tweaks','sliders','ปรับแต่งขั้นสูง','รายการที่เครื่องนี้ไม่รองรับจะกดไม่ได้ สำรองค่าเดิมก่อนปรับทุกครั้ง'],
  ['driver','chip','ตั้งค่าการ์ด','ปรับได้ทุกตัวเลือกที่ไดรเวอร์ของการ์ดคุณมี'],
  ['profiles','bookmark','โปรไฟล์ Wi-Fi','จัดการเครือข่าย และให้โปรแกรมต่อใหม่เมื่อหลุด'],
  ['ipv4','hash','IPv4','ตรวจละเอียดก่อนตั้ง IP ทุกครั้ง'],
  ['health','check','ตรวจระบบ','เช็กว่าเครื่องพร้อมใช้โปรแกรมไหม พร้อมสร้างไฟล์รายงานปัญหาให้ส่งต่อได้'],
  ['diag','pulse','วินิจฉัย','หาสาเหตุที่เน็ตช้า สแกนช่องสัญญาณและดูคำแนะนำ'],
  ['quality','history','คุณภาพเน็ต','บันทึกปิงและสัญญาณเป็นระยะ ดูย้อนหลังว่าหลุดหรือช้าตอนไหน'],
  ['rules','game','โปรไฟล์ตามโปรแกรม','เปิดโปรแกรมที่กำหนด แล้วสลับโหมดให้เอง ปิดแล้วคืนค่า'],
  ['phone','phone','ต่อมือถือ (USB)','ตั้งค่าแอปมือถือผ่านสาย USB พร้อมเช็คสถานะ'],
  ['tools','tool','เครื่องมือ','สำรอง คืนค่า และเครื่องมือของ Windows'],
  ['settings','gear','ตั้งค่า','ธีม การทำงานเบื้องหลัง และข้อมูลโปรแกรม']
];
const NAVGROUPS = [['ใช้งาน',['quick']],['เครือข่าย',['dns','vpn','ipv4','profiles']],['ปรับแต่ง',['tweaks','driver','rules']],['ตรวจสอบ',['health','lan','diag','quality']],['อุปกรณ์',['phone']],['ระบบ',['tools','settings']]];
const MODES = [['balanced','สมดุล'],['game','เล่นเกม'],['stable','แก้หลุดบ่อย'],['save','ประหยัดเน็ต']];
/* [action, icon, ชื่อ, คำอธิบาย, ข้อความยืนยัน(ถ้ามี)] */
const QUICK = [
  ['quick','refresh','ด่วน','ล้างแคชทั้งหมด แล้วขอ IP ใหม่'],
  ['game','game','เล่นเกม / วิดีโอคอล','ปรับเพื่อลด ping และดีเลย์'],
  ['stable','shield','แก้หลุดบ่อย','ปิดประหยัดพลังงาน และตั้งค่าไดรเวอร์'],
  ['save','leaf','ประหยัดเน็ต','จำกัดอัปเดตและแอปเบื้องหลัง','โหมดนี้จะปิดการซิงก์ OneDrive และการอัปเดตแอปอัตโนมัติ'],
  ['allsafe','check','ทำทุกอย่างที่ปลอดภัย','สมดุล แก้ไม่เสถียร และรีสตาร์ท Wi-Fi'],
  ['restartwifi','power','รีสตาร์ทการ์ด Wi-Fi','เน็ตจะหลุดชั่วครู่']
];
const RECOVER = [
  ['deep','trash','ล้างลึก','รีเซ็ต Winsock / TCP-IP / พร็อกซี ต้องรีสตาร์ทเครื่อง','ค่า IP และพร็อกซีที่ตั้งเองจะหายไป'],
  ['revertall','undo','ยกเลิกการปรับแต่งทั้งหมด','คืนค่าที่ปรับไว้ และตั้ง DNS เป็นอัตโนมัติ','คืนค่าการปรับแต่งทั้งหมดที่ใช้อยู่ และตั้ง DNS เป็นอัตโนมัติ']
];
const DNS = [
  ['dns_cf','bolt','Cloudflare','1.1.1.1 เร็ว เน้นความเป็นส่วนตัว'],['dns_google','globe','Google','8.8.8.8 เสถียร'],
  ['dns_quad9','shield','Quad9','9.9.9.9 บล็อกเว็บอันตราย'],['dns_doh','shield','Cloudflare แบบเข้ารหัส','DNS over HTTPS สำหรับ Windows ที่รองรับ'],
  ['dns_auto','undo','อัตโนมัติ','ใช้ DNS จากเราท์เตอร์หรือผู้ให้บริการ']
];
const DNSTOOLS = [['dns_bench','gauge','เทียบความเร็ว DNS','ใช้เวลา 20-40 วินาที'],['dns_flush','refresh','ล้างแคช DNS','แก้เว็บเข้าไม่ได้ชั่วคราว'],['dns_show','search','ดู DNS ปัจจุบัน','แสดงค่าที่ใช้อยู่']];
const DIAG = [
  ['conn','wifi','สถานะการเชื่อมต่อ','สัญญาณ ช่อง และความเร็วลิงก์'],['channels','pulse','สแกนช่องสัญญาณ','หาช่องที่โล่งสำหรับตั้งในเราท์เตอร์'],
  ['ping','gauge','ทดสอบ Ping','เราท์เตอร์ Cloudflare และ Google'],['speed','download','ทดสอบความเร็ว','ดาวน์โหลด 25 MB จาก Cloudflare'],
  ['wlanreport','file','รายงาน WLAN','ประวัติการหลุดและสาเหตุ'],['adapter','chip','ข้อมูลการ์ด','รุ่นและเวอร์ชันไดรเวอร์'],
  ['proxy','search','ตรวจพร็อกซี','หาพร็อกซีที่ไม่ได้ตั้งเอง'],['proxyreset','undo','รีเซ็ตพร็อกซี','รีเซ็ต WinHTTP proxy','ถ้าอยู่ในเครือข่ายองค์กร อาจทำให้เน็ตใช้ไม่ได้']
];
const BACKUP = [['restorepoint','shield','สร้างจุดคืนค่าระบบ','แนะนำให้ทำก่อนปรับแต่ง'],['backupdir','file','โฟลเดอร์ไฟล์สำรอง','ที่เก็บค่า registry เดิม'],['restorebackup','undo','นำค่าสำรองกลับ','ใช้ไฟล์สำรองล่าสุด','นำ registry ที่สำรองไว้ล่าสุดกลับมาใช้']];
const WINTOOLS = [['wifisettings','wifi','หน้าตั้งค่า Wi-Fi','การตั้งค่าของ Windows'],['devmgmt','chip','Device Manager','ดูการ์ดและอัปเดตไดรเวอร์'],['ncpa','globe','Network Connections','ncpa.cpl'],['services','gear','Services','services.msc'],['gpedit','list','Group Policy Editor','ไม่มีใน Windows Home'],['reg_tcpip','sliders','Regedit: Tcpip','ค่า TCP/IP'],['reg_policy','sliders','Regedit: Policies','ค่าที่ตั้งผ่านนโยบาย']];

const ALL = [...QUICK,...RECOVER,...DNS,...DNSTOOLS,...DIAG,...BACKUP,...WINTOOLS,['balanced','bolt','โหมดสมดุล'],
  ['game_list','game','รายการโปรแกรม'],['game_ping','game','เช็คปิงเกม'],['ip_precheck','search','ตรวจ IP'],['ip_static','hash','ตั้ง IP'],['ip_all','refresh','ตั้งอัตโนมัติและตรวจครบ'],
  ['ip_check','search','ตรวจ IPv4'],['ip_scan','pulse','สแกนหา IP ว่าง'],['ip_auto','undo','กลับเป็นอัตโนมัติ'],
  ['hist_load','history','โหลดประวัติ'],['hist_clear','trash','ล้างประวัติ'],['phone_status','phone','ตรวจการเชื่อมต่อมือถือ'],['phone_install','download','ติดตั้งแอปบนมือถือ'],['phone_grant','shield','ให้สิทธิ์แอปบนมือถือ'],['phone_all','check','ตั้งค่ามือถือ'],['phone_launch','phone','เปิดแอปบนมือถือ'],
  ['tw_apply','sliders','ใช้การปรับแต่ง'],['tw_revert','undo','ยกเลิกการปรับแต่ง'],['drv_set','chip','ตั้งค่าการ์ด'],['drv_rec','chip','ตั้งค่าการ์ดตามที่แนะนำ'],['drv_reset','undo','คืนค่าการ์ด']];
ALL.push(['lan_info','plug','ตรวจสาย LAN']);
const nameOf = a => (ALL.find(x=>x[0]===a)||[0,0,'งาน'])[2];
const NOOVERLAY = ['game_ping'];
const SILENT = ['vpn_geo','vpn_ping','vpn_env','vpn_list','vpn_del','link_get','link_set','upd_check','preflight','rules_load','rules_save','rules_pref','hist_load','mon_pref','info','tweaks','tw_status','checks','caps','drv_load','prof_load','wd_pref','game_list','phone_status','ip_precheck'];
const SHOW_RESULT = ['quick','balanced','game','stable','save','allsafe','restartwifi','tw_apply','tw_revert','drv_set','drv_rec','drv_reset','revertall','dns_doh','ip_static','ip_auto','ip_all','phone_install','phone_grant','phone_all','phone_launch','phone_status','ip_precheck','lan_info'];

/* ---------- เช็คว่าทำสิ่งนั้นได้ในเครื่องนี้ไหม (null = ได้) ---------- */
const NEEDS_WIFI = a => !['info','caps','checks','tweaks','wd_pref','wd_run','restorepoint','backupdir','restorebackup','deep','proxy','proxyreset','gpedit','devmgmt','ncpa','services','wifisettings','reg_tcpip','reg_policy','revertall'].includes(a) && !a.startsWith('phone_') && !a.startsWith('game_');
function unsupported(a){
  const c=state.caps; if(!Object.keys(c).length) return null;
  const no=k=>c[k]&&!c[k].ok&&c[k].note;
  if(a.startsWith('phone_')) return null;
  if(no('wifi') && NEEDS_WIFI(a)) return no('wifi');
  if(a==='dns_doh' && no('doh')) return no('doh');
  if(a.startsWith('drv_') && no('driver')) return no('driver');
  if(a.startsWith('game_') && no('conn')) return no('conn');
  if((a.startsWith('prof_')||a==='wlansvc'||a==='channels') && no('wlan')) return no('wlan');
  return null;
}

/* ---------- สั่งงาน ---------- */
function run(action,a1,a2){
  if(state.busy){ state.queue.push([action,a1,a2]); return; }
  state.busy=true; state.current=action; state.failed=false; state.steps=[]; state.res=null;
  if(action.startsWith('drv_')) state.drivers=[];
  if(['prof_load','prof_top','prof_del'].includes(action)) state.profiles=[];
  if(action==='tweaks'){ state.tweaks=[]; state.support={}; }
  if(action==='game_list') state.games=[];
  if(action==='rules_load'){ state.rulesLoaded=0; state.rules=[]; }
  if(action==='channels'){ state.nets=[]; state.cur=null; state.chrec={}; }
  if(action==='hist_load'){ state.hist=[]; state.hsum=null; }
  if(action==='game_ping'){ state.gping={}; state.gsum=null; state.gpid=a1; }
  if(action==='ip_precheck'||action==='ip_static') state.ipchk=null;
  state.curArg=a1||''; if(!SILENT.includes(action)&&!NOOVERLAY.includes(action)) showProgress(action);
  paintBusy(); drawerHead();
  send({cmd:'run',action,a1:a1||'',a2:a2||''});
}
async function ask(item){
  const [action,,title,,warning]=item;
  if(unsupported(action)) return;
  if(warning && !await confirmBox(title,warning)) return;
  run(action);
}
function paintBusy(){
  document.getElementById('app').classList.toggle('busy',state.busy);
  document.querySelectorAll('#view button,#view input').forEach(e=>{ e.disabled = state.busy || e.dataset.off==='1'; });
}

/* ---------- หน้าต่างความคืบหน้ากลางจอ ---------- */
const prog={el:null,timer:null,t0:0,action:'',line:'',pct:0,real:-1};
function expectedSteps(a,a1){
  const n=id=>(state.presets[id]||[]).length;
  if(a==='tw_apply'||a==='tw_revert') return a1?a1.split(',').length:0;
  if(['balanced','game','stable','save'].includes(a)) return n(a)+(a==='stable'?2:a==='save'?0:1);
  if(a==='allsafe') return n('balanced')+n('stable')+4;
  return 0;
}
function progEl(){
  if(prog.el) return prog.el;
  const ns='http://www.w3.org/2000/svg';
  const R=64, C=2*Math.PI*R;
  const svg=document.createElementNS(ns,'svg'); svg.setAttribute('viewBox','0 0 150 150');
  svg.innerHTML='<defs><linearGradient id="pgrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4c7dff"/><stop offset="1" stop-color="#35d0e0"/></linearGradient></defs>'
    +'<circle class="tr" cx="75" cy="75" r="'+R+'"/><circle class="pg" cx="75" cy="75" r="'+R+'" stroke-dasharray="'+C+'" stroke-dashoffset="'+C+'"/>';
  const pct=h('b',null,'0%'), title=h('h3'), line=h('div.line'), ring=h('div.ring',null,svg,pct);
  prog.C=C; prog.pg=svg.querySelector('.pg'); prog.pct=pct; prog.title=title; prog.lineEl=line; prog.ring=ring;
  prog.el=h('div.prog',{role:'alertdialog','aria-live':'polite','aria-label':'กำลังทำงาน'},h('div.card',null,ring,title,line));
  document.body.append(prog.el);
  return prog.el;
}
function progPaint(p){
  p=Math.max(0,Math.min(100,Math.round(p)));
  prog.pct.textContent=p+'%'; prog.pg.style.strokeDashoffset=String(prog.C*(1-p/100));
}
function progTick(){
  const exp=expectedSteps(prog.action,state.curArg);
  let p;
  if(prog.real>=0) p=prog.real*100;
  else if(exp>0) p=Math.min(95,100*state.steps.length/exp);
  else { const t=(Date.now()-prog.t0)/1000; p=92*(1-Math.exp(-t/7)); }
  prog.shown=Math.max(prog.shown||0,Math.min(p,99));
  progPaint(prog.shown);
  prog.lineEl.textContent=prog.line||'กำลังเริ่มทำงาน…';
}
function showProgress(action){
  progEl(); prog.action=action; prog.t0=Date.now(); prog.line=''; prog.real=-1; prog.shown=0;
  prog.ring.classList.remove('done'); prog.title.textContent='กำลังทำงาน: '+nameOf(action);
  progPaint(0); prog.lineEl.textContent='กำลังเริ่มทำงาน…';
  prog.el.classList.add('on'); clearInterval(prog.timer); prog.timer=setInterval(progTick,250);
}
function hideProgress(ok){
  if(!prog.el||!prog.el.classList.contains('on')) return;
  clearInterval(prog.timer); progPaint(100); prog.ring.classList.add('done');
  const r=state.res; prog.title.textContent=(ok?'เสร็จแล้ว':'เสร็จแล้ว (มีบางอย่างไม่สำเร็จ)');
  prog.lineEl.textContent=r&&(r.ok+r.skip+r.fail)?`สำเร็จ ${r.ok} · ข้าม ${r.skip} · ล้มเหลว ${r.fail}`:'';
  setTimeout(()=>prog.el.classList.remove('on'),ok?650:1400);
}

/* ---------- บันทึกการทำงาน ---------- */
const lines=[];
function log(text){
  lines.push(text);
  const box=document.getElementById('log');
  const c=text[0];
  const cls=c==='✘'?'bad':c==='✔'?'ok':c==='⚠'?'warnc':c==='='&&text[1]==='='?'head2':'';
  box.append(h('div'+(cls?'.'+cls:''),null,text));
  while(box.childNodes.length>1000) box.firstChild.remove();
  box.scrollTop=box.scrollHeight;
  drawerHead();
}
function drawerHead(){
  const d=document.getElementById('drawer'), head=document.getElementById('drawerHead');
  head.replaceChildren(
    btn(d.classList.contains('open')?'ซ่อนบันทึก':'แสดงบันทึก',()=>{d.classList.toggle('open');drawerHead()},'small','list'),
    h('span.last',null,state.busy?'กำลังทำงาน: '+nameOf(state.current):(lines[lines.length-1]||'พร้อมใช้งาน')),
    btn('บันทึกเป็นไฟล์',()=>send({cmd:'savelog',text:lines.join('\r\n')}),'small'),
    btn('ล้าง',()=>{lines.length=0;document.getElementById('log').replaceChildren();drawerHead()},'small')
  );
}

/* ---------- ชิ้นส่วน UI ---------- */
function offAttrs(reason){ return reason?{'data-off':'1',title:'ไม่รองรับ: '+reason,'aria-disabled':'true'}:{}; }
function tileX(i){
  const why=unsupported(i[0]);
  const t=h('button.tile'+(why?'.off':''),{onclick:()=>ask(i),...offAttrs(why)},
    h('span.ico'+(i[4]&&!why?'.warn':''),null,icon(i[1])),
    h('b',null,i[2],why&&h('span.badge.na',{style:'margin-left:8px'},'ไม่รองรับ')),h('small',null,i[3]),why&&h('span.why',null,why));
  return t;
}
function rowX(i){
  const why=unsupported(i[0]);
  return h('button.row'+(why?'.off':''),{onclick:()=>ask(i),...offAttrs(why)},
    h('span.ico'+(i[4]&&!why?'.warn':''),null,icon(i[1])),
    h('span.grow',null,h('b',null,i[2]),h('small',null,i[3]),why&&h('span.why',null,'ไม่รองรับ: '+why)),
    why?h('span.badge.na',null,'ไม่รองรับ'):h('span.chev',null,icon('chevron')));
}
const linkWord=()=>state.link.kind==='lan'?'LAN':'Wi-Fi';
const tiles = list => h('div.grid',null,list.map(t=>tileX(t.map(x=>typeof x==='string'?x.replace(/Wi-Fi/g,linkWord()):x))));
const rows = list => h('div.list',null,list.map(rowX));
const empty = text => h('div.list',null,h('div.empty',null,text));
const ICON_S={ok:'✓',bad:'✕',warn:'!',skip:'–',todo:''};
const stepEl=(st,title,detail,tag)=>h('div.step.'+st,null,h('span.s',null,ICON_S[st]||''),h('span.grow',{style:'min-width:0;flex:1'},h('b',null,title),detail&&h('small',null,detail)),tag);
function resultCard(groups){
  const list=state.last&&state.last.steps.filter(s=>!groups||groups.includes(s.group));
  if(!list||!list.length) return null;
  const r=state.last.res||{ok:0,skip:0,fail:0};
  const tone=r.fail?'bad':r.skip?'warn':'good';
  return h('div',null,
    h('h2',null,'ผลการทำงานล่าสุด: '+state.last.name),
    h('div.panel.'+tone,{style:'margin-bottom:10px'},h('div.bar',null,
      h('span.pill.ok',null,h('i'),'สำเร็จ '+r.ok),h('span.pill.warn',null,h('i'),'ข้าม (ไม่รองรับ) '+r.skip),h('span.pill.bad',null,h('i'),'ล้มเหลว '+r.fail),
      h('span.grow',{style:'flex:1'}),btn('ปิด',()=>{state.last=null;render()},'small'))),
    h('div.steps',null,list.map(s=>stepEl(s.state,s.label,s.detail))));
}

/* ---------- เช็คลิสต์ตามโหมด ---------- */
function checklist(mode){
  const ids=state.presets[mode]||[]; const items=[];
  for(const id of ids){
    const t=state.tweaks.find(x=>x.id===id); if(!t) continue;
    const sp=state.support[id];
    if(sp&&!sp.ok) items.push({st:'skip',title:t.name,detail:'ไม่รองรับ: '+sp.why});
    else items.push({st:state.status[id]?'ok':'todo',title:t.name,detail:state.status[id]?'ทำแล้ว':'ยังไม่ได้ทำ'});
  }
  if(mode==='balanced'||mode==='game') items.push(state.chk.dns===1?{st:'ok',title:'ตั้ง DNS เป็น Cloudflare',detail:'ทำแล้ว'}:{st:'todo',title:'ตั้ง DNS เป็น Cloudflare',detail:'ยังไม่ได้ทำ'});
  if(mode==='stable'){
    const d=state.chk.driver;
    items.push(d===1?{st:'ok',title:'ตั้งค่าการ์ดตามที่แนะนำ',detail:'ทำแล้ว'}:d===-1?{st:'skip',title:'ตั้งค่าการ์ดตามที่แนะนำ',detail:'ไม่รองรับ: การ์ดนี้ไม่มีตัวเลือกที่ตรงกับค่าแนะนำ (ปรับเองได้ที่หน้า "ตั้งค่าการ์ด")'}:{st:'todo',title:'ตั้งค่าการ์ดตามที่แนะนำ',detail:'ยังไม่ได้ทำ'});
  }
  const usable=items.filter(i=>i.st!=='skip'), done=usable.filter(i=>i.st==='ok').length;
  return {items,done,total:usable.length};
}
function checklistView(){
  if(!state.tweaks.length) return empty('กำลังตรวจสถานะ…');
  const c=checklist(state.chkMode), pct=c.total?Math.round(100*c.done/c.total):0;
  const act=QUICK.find(x=>x[0]===state.chkMode);
  return [
    h('div.seg',{role:'tablist'},MODES.map(m=>h('button'+(m[0]===state.chkMode?'.on':''),{role:'tab',onclick:()=>{state.chkMode=m[0];render()}},m[1]))),
    h('div.panel'+(pct===100?'.good':''),{style:'margin:12px 0'},
      h('div.bar',null,h('div.big',null,pct+'%'),h('div',{style:'flex:1;min-width:140px'},h('b',null,c.done+' จาก '+c.total+' รายการที่เครื่องนี้ทำได้'),
        h('div.sub',{style:'font-size:13px'},pct===100?'ครบแล้ว เยี่ยมเลย':'ที่ยังไม่ครบกด "ทำที่เหลือ" ได้เลย')),
        btn(pct===100?'ทำซ้ำอีกครั้ง':'ทำที่เหลือ',()=>ask(act||[state.chkMode,'bolt',nameOf(state.chkMode)]),'primary','check')),
      h('div.meter'+(pct===100?'.ok':''),null,h('i',{style:'width:'+pct+'%'}))),
    h('div.steps',null,c.items.map(i=>stepEl(i.st,i.title,i.detail,i.st==='skip'?h('span.badge.na.t',null,'ไม่รองรับ'):null)))
  ];
}

/* ---------- เช็คปิงเกม ---------- */
function gameView(){
  const back=btn('กลับโหมดด่วน',()=>{state.page='quick';renderNav();render(true)},'small','undo');
  const why=unsupported('game_list');
  const list=state.games.length?h('div.list',null,state.games.map(g=>{
    const on=state.gpid===g.pid;
    return h('div.row',null,h('span.ico'+(g.n?'.ok':''),null,icon('game')),
      h('span.grow',null,h('b',null,g.name),h('small',null,g.title)),
      g.n?h('span.badge.ok',null,'เห็นเซิร์ฟเวอร์ '+g.n):h('span.badge.na',null,'ไม่เห็นเซิร์ฟเวอร์'),
      btn(on&&state.busy?'กำลังวัด…':'เช็คปิง',()=>run('game_ping',g.pid),'small primary'));
  })):empty(state.busy?'กำลังอ่านรายการ…':'ไม่พบโปรแกรมที่เปิดหน้าต่างอยู่ เปิดเกมก่อนแล้วกดรีเฟรช');
  const targets=Object.entries(state.gping);
  const result=targets.length?h('div',null,h('h2',null,'ผลปิง'+(state.gpid?'':'')),
    h('div.list',null,targets.map(([ip,g])=>{
      const ok=g.s.filter(x=>x>=0), last=g.s[g.s.length-1];
      const avg=ok.length?Math.round(ok.reduce((a,b)=>a+b,0)/ok.length):null, mx=Math.max(50,...ok);
      return h('div.row',null,h('span.grow',null,h('b',null,g.label),h('small',null,ok.length?'เฉลี่ย '+avg+' ms · ล่าสุด '+(last>=0?last+' ms':'ไม่ตอบ')+' · สูญหาย '+Math.round(100*(g.s.length-ok.length)/g.s.length)+'%':'ไม่ตอบกลับ')),
        h('div.spark',null,g.s.slice(-20).map(v=>v<0?h('i.x'):h('i',{style:'height:'+Math.max(8,Math.round(100*v/mx))+'%'}))),
        h('span.big',{style:'font-size:20px;min-width:68px;text-align:right'},avg!=null?avg+'':'–',h('small',{style:'display:inline;font-size:12px;margin-left:3px'},'ms')));
    })),
    state.gsum&&h('div.panel.'+(state.gsum.worst<=80?'good':state.gsum.worst<=150?'warn':'bad'),{style:'margin-top:12px'},h('b',null,'สรุป: '+state.gsum.verdict),
      state.gsum.mode==='fallback'&&h('small',{style:'display:block;color:var(--muted)'},'เกมนี้ซ่อนที่อยู่เซิร์ฟเวอร์ (ใช้ UDP) จึงวัดถึงเราท์เตอร์และอินเทอร์เน็ตแทน'))):null;
  return [
    h('div.bar',null,back,btn('รีเฟรชรายการ',()=>run('game_list'),'small','refresh')),
    h('div.note.info',null,'เปิดเกมค้างไว้ แล้วเลือกจากรายการเหมือน Task Manager โปรแกรมจะดูว่าเกมต่อกับเซิร์ฟเวอร์ตัวไหน แล้ววัดปิงไปที่เซิร์ฟเวอร์นั้นโดยตรง ถ้าเซิร์ฟเวอร์ไม่ตอบ ping จะลองวัดผ่านพอร์ตที่เกมใช้แทน'),
    why&&h('div.note',null,'ไม่รองรับ: '+why),
    h('h2',null,'โปรแกรมที่เปิดอยู่'), list, result];
}

/* ---------- Watchdog ---------- */
const WD_LABEL={off:['ปิดอยู่',''],start:['เริ่มทำงาน','ok'],ok:['เชื่อมต่อปกติ','ok'],down:['หลุด กำลังซ่อม','bad'],isp:['เราท์เตอร์ปกติ แต่ออกเน็ตไม่ได้','warn'],fixing:['กำลังต่อใหม่','warn'],noadapter:['ไม่พบการ์ด Wi-Fi','bad'],error:['มีข้อผิดพลาด','bad']};
function setWatchdog(on){
  state.wd.on=on;
  if(on){ state.wd.state='start'; state.wd.msg='เริ่มทำงาน'; send({cmd:'wd_start',a1:state.wd.interval}); run('wd_pref','on'); }
  else { state.wd.state='off'; state.wd.msg='ปิดอยู่'; send({cmd:'wd_stop'}); run('wd_pref','off'); }
  renderNav(); render();
}
function watchdogCard(lan){
  const why=lan?null:unsupported('prof_load')||(state.caps.wifi&&!state.caps.wifi.ok&&state.caps.wifi.note)||null;
  const lab=WD_LABEL[state.wd.state]||['',''];
  const sw=h('input.switch',{type:'checkbox',checked:state.wd.on,onchange:()=>setWatchdog(sw.checked),'aria-label':'เปิดหรือปิดระบบต่อเน็ตอัตโนมัติ',...offAttrs(why)});
  const iv=dropdown([['5','ทุก 5 วินาที'],['10','ทุก 10 วินาที'],['20','ทุก 20 วินาที'],['30','ทุก 30 วินาที']],state.wd.interval,v=>{state.wd.interval=v;store.set('wd.iv',v);if(state.wd.on){send({cmd:'wd_stop'});setTimeout(()=>send({cmd:'wd_start',a1:v}),400);}},'ความถี่ในการตรวจ');
  return h('div.panel'+(state.wd.on&&lab[1]==='ok'?'.good':''),null,
    h('div.bar',null,h('span.ico',null,icon('shield')),
      h('div',{style:'flex:1;min-width:200px'},h('b',null,'ต่อเน็ตให้อัตโนมัติเมื่อหลุด'),
        h('div.sub',{style:'font-size:13px'},'คอยตรวจเน็ต ถ้าหลุดหรือเชื่อมต่อไม่ได้ จะสั่งต่อใหม่ทันที (ต่อ Wi-Fi เดิม → ขอ IP ใหม่ → เปิดการ์ดใหม่ ตามลำดับ)'),
        why&&h('span.why',null,'ไม่รองรับ: '+why)),
      state.wd.on&&h('span.pill.'+lab[1],null,h('i'),state.wd.msg||lab[0]),iv,sw),
    h('small',{style:'display:block;color:var(--muted);margin-top:8px'},'โปรแกรมต้องเปิดค้างไว้ (ย่อหน้าต่างได้) ระบบจะทำงานเฉพาะตอนเปิดโปรแกรม'));
}

/* ---------- ช่องสัญญาณ Wi-Fi ---------- */
function channelView(){
  if(!state.nets.length) return null;
  const cur=state.cur||{}, my=Number(cur.channel)||null;
  const sect=(band,title,chs)=>{
    const rec=state.chrec[band]; if(!rec) return null;
    const w={}, cnt={};
    for(const n of state.nets){ if(!chs.includes(n.ch)) continue; w[n.ch]=(w[n.ch]||0)+n.sig/100; cnt[n.ch]=(cnt[n.ch]||0)+1; }
    const mx=Math.max(1,...Object.values(w));
    const rows=chs.map(c=>h('div.barrow'+(c===my?'.me':'')+(c===Number(rec.best)?'.best':''),null,
      h('span',null,'ช่อง '+c),h('div.track',null,h('i',{style:'width:'+Math.round(100*(w[c]||0)/mx)+'%'})),
      h('b',null,(cnt[c]||0)+(c===my?' ★':'')+(c===Number(rec.best)?' ✓':''))));
    const better=rec.curScore!==''&&Number(rec.curScore)>Number(rec.score)+0.15;
    return h('div.panel'+(better?'.warn':rec.cur!==''?'.good':''),{style:'margin-bottom:12px'},
      h('b',null,title),
      h('div.sub',{style:'font-size:13.5px;margin:4px 0 12px'},
        rec.cur===''?'แนะนำช่อง '+rec.best+' (รบกวนน้อยที่สุดจากเครือข่ายรอบข้าง)'
        :better?'ตอนนี้ใช้ช่อง '+rec.cur+' ซึ่งมีสัญญาณอื่นรบกวนมากกว่า แนะนำให้ตั้งเราท์เตอร์เป็นช่อง '+rec.best
        :'ช่อง '+rec.cur+' ที่ใช้อยู่ดีอยู่แล้ว (ช่องที่ดีที่สุดคือ '+rec.best+')'),
      h('div.bars',null,rows));
  };
  const c24=[1,2,3,4,5,6,7,8,9,10,11,12,13];
  const c5=[...new Set([36,40,44,48,149,153,157,161,...state.nets.filter(n=>n.ch>14).map(n=>n.ch),...(my>14?[my]:[])])].sort((a,b)=>a-b);
  return h('div',null,h('h2',null,'ช่องสัญญาณรอบตัว'+(cur.ssid?' (ตอนนี้ต่อ '+cur.ssid+')':'')),
    sect('2.4','ย่าน 2.4GHz',c24),sect('5','ย่าน 5GHz',c5),
    h('div.note.info',null,'★ = ช่องที่คุณใช้อยู่  ✓ = ช่องที่แนะนำ  ความยาวแท่งคือความแรงรวมของเครือข่ายอื่นที่ใช้ช่องนั้น การเปลี่ยนช่องต้องเข้าหน้าตั้งค่าของเราท์เตอร์ (ตัวอย่าง 192.168.0.1 แล้วหาเมนู Wireless > Channel) ทำจากคอมไม่ได้'));
}

/* ---------- คุณภาพเน็ต (ประวัติ) ---------- */
const fmtT=ts=>{ const d=new Date(ts*1000); return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'); };
function setMonitor(on){
  state.mon.on=on;
  if(on){ send({cmd:'mon_start',a1:'30'}); run('mon_pref','on'); } else { send({cmd:'mon_stop'}); run('mon_pref','off'); }
  render();
}
function qualityView(){
  const m=state.mon, sw=h('input.switch',{type:'checkbox',checked:m.on,onchange:()=>setMonitor(sw.checked),'aria-label':'เปิดหรือปิดการบันทึกคุณภาพเน็ต'});
  const last=m.last;
  const card=h('div.panel'+(m.on?'.good':''),null,h('div.bar',null,h('span.ico',null,icon('history')),
    h('div',{style:'flex:1;min-width:200px'},h('b',null,'บันทึกคุณภาพเน็ตอัตโนมัติ'),
      h('div.sub',{style:'font-size:13px'},'ตรวจปิงไปเราท์เตอร์และอินเทอร์เน็ต พร้อมความแรงสัญญาณทุก 30 วินาที เก็บเฉพาะในเครื่องนี้ ไม่ส่งออกไปไหน (ต้องเปิดโปรแกรมค้างไว้)')),
    m.on&&last&&h('span.pill.'+(last.net<0?'bad':last.net>150?'warn':'ok'),null,h('i'),last.net<0?'ออกเน็ตไม่ได้':'ล่าสุด '+last.net+' ms'),sw));
  const seg=h('div.seg',null,[['1','1 ชม.'],['6','6 ชม.'],['24','24 ชม.'],['168','7 วัน']].map(o=>h('button'+(o[0]===state.histHours?'.on':''),{onclick:()=>{state.histHours=o[0];store.set('hist.h',o[0]);run('hist_load',o[0])}},o[1])));
  const S=state.hsum, H=state.hist;
  if(!S||!S.n) return [card,h('div.bar',{style:'margin:14px 0'},seg,btn('โหลดใหม่',()=>run('hist_load',state.histHours),'small','refresh')),
    empty(state.busy?'กำลังโหลด…':m.on?'เปิดบันทึกแล้ว รอสักครู่ให้มีข้อมูลสักสองสามรอบ แล้วกด "โหลดใหม่"':'ยังไม่มีข้อมูล เปิดสวิตช์ด้านบนเพื่อเริ่มบันทึก')];
  const nz=v=>v<0?null:v, dropIdx=H.map((x,i)=>x.drops>0?i:-1).filter(i=>i>=0);
  const xl=[[0,fmtT(H[0].ts)],[Math.floor((H.length-1)/2),fmtT(H[Math.floor((H.length-1)/2)].ts)],[H.length-1,fmtT(H[H.length-1].ts)]];
  const up=Math.round(100*(S.n-S.drops)/S.n);
  const stat=(t,v,sub,tone)=>h('div.stat',null,h('div',null,h('b',{style:'font-size:20px'+(tone?';color:var(--'+tone+')':'')},v),h('small',null,t+(sub?' · '+sub:''))));
  const verdict=S.drops===0&&S.p95<=80?['good','คุณภาพดีตลอดช่วงนี้']:S.drops>0&&up<95?['bad','มีช่วงที่ออกเน็ตไม่ได้บ่อย ('+S.drops+' ครั้ง) ดูแท่งสีแดงบนกราฟว่าเกิดเวลาไหน']:['warn','ใช้ได้ แต่มีช่วงที่ช้าหรือแกว่ง (ปิงช่วงแย่ 5% สูงสุด '+S.p95+' ms)'];
  return [card,h('div.bar',{style:'margin:14px 0'},seg,btn('โหลดใหม่',()=>run('hist_load',state.histHours),'small','refresh'),
      btn('ล้างประวัติ',async()=>{if(await confirmBox('ล้างประวัติ','ลบข้อมูลที่บันทึกไว้ทั้งหมด')){run('hist_clear');run('hist_load',state.histHours)}},'small danger','trash')),
    h('div.panel.'+verdict[0],null,h('b',null,verdict[1])),
    h('div.stats',null,stat('ออนไลน์',up+'%',S.n+' ตัวอย่าง',up>=99?'ok':up>=95?'warn':'bad'),stat('ปิงเฉลี่ย',S.avg+' ms',''),stat('ปิงช่วงแย่ (95%)',S.p95+' ms','สูงสุด '+S.max,S.p95>100?'warn':''),stat('สัญญาณเฉลี่ย',S.sig>=0?S.sig+'%':'–','',S.sig>=0&&S.sig<50?'warn':'')),
    h('h2',null,'ปิง (ms)'),h('div.panel',null,lineChart([{pts:H.map(x=>nz(x.gw)),color:'#35d0e0'},{pts:H.map(x=>nz(x.net)),color:'#6c9bff'}],{bad:dropIdx,xlabels:xl,label:'กราฟปิง'}),
      h('div.bar',{style:'margin-top:8px;font-size:13px'},h('span.pill',null,h('i',{style:'background:#35d0e0'}),'ไปเราท์เตอร์'),h('span.pill',null,h('i',{style:'background:#6c9bff'}),'ไปอินเทอร์เน็ต'),dropIdx.length?h('span.pill.bad',null,h('i'),'แท่งแดง = ออกเน็ตไม่ได้'):null)),
    S.sig>=0?h('h2',null,'ความแรงสัญญาณ (%)'):null,S.sig>=0?h('div.panel',null,lineChart([{pts:H.map(x=>nz(x.sig)),color:'#43d69a'}],{max:100,xlabels:xl,h:150,label:'กราฟสัญญาณ'})):null,
    h('div.note.info',null,'ถ้าปิงไปเราท์เตอร์สูงหรือสัญญาณต่ำเป็นช่วงๆ ปัญหาอยู่ที่ Wi-Fi (ลองย่าน 5GHz หรือขยับเข้าใกล้เราท์เตอร์) แต่ถ้าปิงไปเราท์เตอร์ปกติและปิงไปอินเทอร์เน็ตสูงหรือหลุด ปัญหาอยู่ที่ผู้ให้บริการอินเทอร์เน็ต')];
}

/* ---------- โปรไฟล์ตามโปรแกรม ---------- */
const MODENAME=Object.fromEntries(MODES);
function saveRules(){ run('rules_save',state.rules.map(r=>r.name+':'+r.mode).join(',')); }
function setRules(on){
  state.rulesOn=on;
  if(on){ send({cmd:'rules_start'}); run('rules_pref','on'); } else { send({cmd:'rules_stop'}); run('rules_pref','off'); }
  renderNav(); render();
}
function rulesView(){
  const sw=h('input.switch',{type:'checkbox',checked:state.rulesOn,onchange:()=>setRules(sw.checked),'aria-label':'เปิดหรือปิดโปรไฟล์ตามโปรแกรม'});
  const card=h('div.panel'+(state.rulesOn?'.good':''),null,h('div.bar',null,h('span.ico',null,icon('game')),
    h('div',{style:'flex:1;min-width:200px'},h('b',null,'สลับโหมดอัตโนมัติตามโปรแกรมที่เปิด'),
      h('div.sub',{style:'font-size:13px'},'ตรวจทุก 5 วินาที เมื่อเจอโปรแกรมในรายการจะใช้โหมดที่กำหนด เมื่อปิดโปรแกรมจะคืนเฉพาะค่าที่โปรแกรมนี้เปลี่ยนให้ ไม่แตะค่าที่คุณตั้งไว้เอง')),sw));
  const name=h('input',{type:'text',placeholder:'ชื่อโปรแกรม เช่น valorant','aria-label':'ชื่อโปรแกรม',value:state.ruleDraft,oninput:e=>{state.ruleDraft=e.target.value}});
  const mode=dropdown(MODES,state.ruleMode,v=>{state.ruleMode=v},'โหมด');
  const add=()=>{
    const n=state.ruleDraft.trim().replace(/\.exe$/i,'');
    if(!/^[A-Za-z0-9._ -]{1,40}$/.test(n)){ toast('ชื่อโปรแกรมใช้ได้เฉพาะ a-z ตัวเลข จุด ขีด และเว้นวรรค','bad'); return; }
    if(state.rules.some(r=>r.name.toLowerCase()===n.toLowerCase())){ toast('มีโปรแกรมนี้ในรายการแล้ว','bad'); return; }
    state.rules.push({name:n,mode:state.ruleMode}); state.ruleDraft=''; saveRules(); render();
  };
  const running=state.games.filter(g=>!state.rules.some(r=>r.name.toLowerCase()===g.name.toLowerCase()));
  return [card,
    h('h2',null,'เพิ่มโปรแกรม'),
    h('div.panel',null,h('div.bar',null,name,mode,btn('เพิ่ม',add,'primary','check')),
      h('div.bar',{style:'margin-top:12px'},btn('เลือกจากโปรแกรมที่เปิดอยู่',()=>run('game_list'),'small','refresh'),
        ...running.slice(0,12).map(g=>btn(g.name,()=>{state.ruleDraft=g.name;render()},'small')))),
    h('h2',null,'รายการ ('+state.rules.length+')'),
    state.rules.length?h('div.list',null,state.rules.map((r,i)=>{
      const st=state.ruleState[r.name.toLowerCase()];
      const sel=dropdown(MODES,r.mode,v=>{r.mode=v;saveRules();render()},'โหมดของ '+r.name);
      return h('div.row',null,h('span.ico'+(st==='active'?'.ok':''),null,icon('game')),
        h('span.grow',null,h('b',null,r.name),h('small',null,st==='active'?'กำลังใช้โหมด '+MODENAME[r.mode]+' อยู่':'รอให้เปิดโปรแกรมนี้')),
        sel,btn('ลบ',()=>{state.rules.splice(i,1);saveRules();render()},'small danger','trash'));
    })):empty('ยังไม่มีโปรแกรมในรายการ'),
    h('div.note.info',null,'โปรไฟล์ทำงานเมื่อโปรแกรมนี้เปิดค้างไว้ (ย่อเก็บที่ถาดระบบได้) ถ้าปิดโปรแกรมนี้ขณะที่เกมยังเปิดอยู่ ค่าที่ปรับไว้จะคงอยู่จนกว่าจะเปิดใหม่และปิดเกม')];
}

/* ---------- ตั้งค่า ---------- */
function setLink(m){
  if(state.link.mode===m) return;
  state.link.mode=m; render();
  run('link_set',m);
  state.queue.push(['info'],['tweaks'],['caps'],['drv_load'],['checks']);
  state.lastFixed=null; toast('เปลี่ยนการ์ดที่ใช้แล้ว');
}
function vpnLoad(){ state.vpnFresh=true; run('vpn_list'); run('vpn_geo'); setTimeout(()=>{ if(state.vpnFresh){ state.vpnFresh=false; state.vpn.profiles=[]; if(state.page==='vpn') render(); } },2500); }
function askCreds(name){
  return new Promise(res=>{
    const u=h('input',{type:'text',placeholder:'ชื่อผู้ใช้','aria-label':'ชื่อผู้ใช้',autocomplete:'off'}), pw=h('input',{type:'password',placeholder:'รหัสผ่าน','aria-label':'รหัสผ่าน',autocomplete:'off'});
    const done=v=>{ ov.classList.remove('on'); setTimeout(()=>ov.remove(),250); res(v); };
    const ok=btn('เชื่อมต่อ',()=>{ if(!u.value) return u.focus(); done({user:u.value,pass:pw.value}); },'primary');
    pw.addEventListener('keydown',e=>{ if(e.key==='Enter') ok.click(); });
    const ov=h('div.prog',{role:'dialog','aria-label':'ข้อมูลเข้าสู่ระบบ VPN'},h('div.card',{style:'text-align:left'},
      h('h3',null,'เข้าสู่ระบบ '+name),h('p',{style:'color:var(--muted);font-size:13px;margin:0 0 12px'},'ไม่บันทึกรหัสผ่านไว้ ใช้เฉพาะตอนเชื่อมต่อนี้'),
      h('div',{style:'display:grid;gap:10px;margin-bottom:16px'},u,pw),
      h('div.bar',{style:'justify-content:flex-end'},btn('ยกเลิก',()=>done(null)),ok)));
    document.body.append(ov); requestAnimationFrame(()=>{ ov.classList.add('on'); u.focus(); });
  });
}
async function vpnConnect(pf){
  let c={};
  if(pf.auth){ c=await askCreds(pf.name); if(!c) return; }
  state.vpn={...state.vpn,st:'connecting',msg:'กำลังเริ่ม…',name:pf.name,ip:'',pub:''}; renderNav(); render();
  send({cmd:'vpn_start',name:pf.name,user:c.user||'',pass:c.pass||''});
}
const pingClass=p=>!p||p.ms<0?'na':p.ms<80?'ok':p.ms<200?'':'na';
function pingBadge(p){
  if(!p) return null;
  if(p.ms<0) return h('span.badge.na',{title:p.how==='dns'?'หา IP ของเซิร์ฟเวอร์ไม่เจอ':'เซิร์ฟเวอร์ไม่ตอบปิง (อาจบล็อก ICMP แต่ VPN แบบ UDP ยังใช้ได้)'},p.how==='dns'?'หา IP ไม่ได้':'ไม่ตอบปิง');
  return h('span.badge.'+pingClass(p),{title:'วิธีวัด: '+({tcp:'เชื่อมต่อ TCP',ovpn:'ส่งแพ็กเก็ตเริ่มต้นของ OpenVPN (UDP)'}[p.how]||'ICMP ping')+(p.loss?' · แพ็กเก็ตหาย '+p.loss+'%':'')},p.ms+' ms'+(p.loss?' · หาย '+p.loss+'%':''));
}
function vpnSorted(){
  const v=state.vpn, P=v.ping, G=v.geo, ms=n=>{const p=P[n];return p&&p.ms>=0?p.ms:1e9};
  const a=v.profiles.filter(x=>!v.cf||(G[x.name]||{}).cc===v.cf);
  if(v.sort==='ping') a.sort((x,y)=>ms(x.name)-ms(y.name));
  else if(v.sort==='country') a.sort((x,y)=>((G[x.name]||{}).country||'zzz').localeCompare((G[y.name]||{}).country||'zzz')||ms(x.name)-ms(y.name));
  return a;
}
function vpnView(){
  const v=state.vpn, e=v.env, live=v.st==='connecting'||v.st==='connected';
  const file=h('input',{type:'file',accept:'.ovpn',multiple:true,style:'display:none','aria-label':'เลือกไฟล์ .ovpn'});
  file.onchange=()=>{ const fs=[...file.files]; let left=fs.length; if(!left) return;
    fs.forEach(f=>{ if(f.size>262144){ toast(f.name+' ใหญ่เกินไป','bad'); if(--left===0) setTimeout(vpnLoad,400); return; }
      const name=f.name.replace(/\.ovpn$/i,'').replace(/[^A-Za-z0-9._ -]/g,'_').slice(0,40)||'vpn';
      const rd=new FileReader(); rd.onload=()=>{ send({cmd:'vpn_save',name,text:String(rd.result)}); if(--left===0) setTimeout(vpnLoad,500); }; rd.readAsText(f); });
    file.value=''; };
  const stTxt={idle:'ยังไม่ได้เชื่อมต่อ',connecting:'กำลังเชื่อมต่อ…',connected:'เชื่อมต่อ VPN แล้ว',autherr:'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง',ended:'VPN ถูกตัดการเชื่อมต่อ',error:'เชื่อมต่อไม่ได้'}[v.st]||v.st;
  const hero=h('div.hero',null,radar(v.st==='connected'?'check':'shield'),h('div.grow',null,h('h1',null,stTxt),
    h('p.sub',null,v.st==='connected'?(v.name+(v.ip?' · IP ใน VPN '+v.ip:'')+(v.pub?' · IP ออกเน็ต '+v.pub:'')):(v.msg||'เลือกโปรไฟล์ด้านล่างแล้วกดเชื่อมต่อ')),
    live?h('div.bar',{style:'margin-top:14px'},btn('ตัดการเชื่อมต่อ',()=>{send({cmd:'vpn_stop'});v.st='idle';v.pub='';v.ip='';renderNav();render()},'danger','x')):null));
  const envCard=!e?null:!e.path?h('div.note.warn',null,h('div',null,'ต้องมี OpenVPN Community ก่อนจึงจะเชื่อมต่อ VPN ได้'),h('div.bar',{style:'margin:10px 0'},btn('ติดตั้ง OpenVPN ที่มากับโปรแกรม',()=>send({cmd:'vpn_install'}),'primary','download')),(e.conn?'พบแอป OpenVPN Connect แต่ใช้ควบคุมจากแอปนี้ไม่ได้ เพราะไม่มีตัวเชื่อมต่อ (openvpn.exe) ให้เรียก ':'ไม่พบ OpenVPN ในเครื่อง ')+'ให้ติดตั้ง "OpenVPN Community" เพิ่ม (openvpn.net/community-downloads) ติดตั้งคู่กับ Connect ได้ ไม่ต้องถอนของเดิม แล้วกด "ตรวจ OpenVPN ใหม่"'):
    h('div.note.info',null,'พบ '+(e.ver||'OpenVPN')+' ที่ '+e.path);
  const cnt={}; v.profiles.forEach(x=>{const g=v.geo[x.name]; if(g&&g.cc){ cnt[g.cc]=cnt[g.cc]||{n:0,name:g.country}; cnt[g.cc].n++; }});
  const countryOpts=[['','ทุกประเทศ ('+v.profiles.length+')'],...Object.keys(cnt).sort((a,b)=>cnt[a].name.localeCompare(cnt[b].name)).map(k=>[k,cnt[k].name+' ('+cnt[k].n+')'])];
  if(v.cf&&!cnt[v.cf]) v.cf='';
  const rows=vpnSorted().map(pf=>{
    const bad=pf.ext.length>0, badges=[];
    if(pf.auth) badges.push(h('span.badge',null,'ใช้รหัสผ่าน'));
    if(pf.blocked.length) badges.push(h('span.badge.na',{title:pf.blocked.join(', ')},'ตัดคำสั่งอันตราย '+pf.blocked.length));
    if(bad) badges.push(h('span.badge.na',{title:pf.ext.join(', ')},'อ้างไฟล์ภายนอก'));
    const act=v.st!=='idle'&&v.name===pf.name&&live;
    return h('div.row'+(bad?'.off':''),null,h('span.ico',null,icon('shield')),
      h('span.grow',null,h('b',null,pf.name+(v.geo[pf.name]&&v.geo[pf.name].country?'  ·  '+v.geo[pf.name].country+(v.geo[pf.name].cc?' ('+v.geo[pf.name].cc+')':''):'')),h('small',null,(pf.remote||'ไม่พบที่อยู่เซิร์ฟเวอร์')+(bad?' · ใช้ไม่ได้: ต้องฝังใบรับรองในไฟล์เดียว':'')),badges.length?h('div.bar',{style:'margin-top:6px'},badges):null),
      pingBadge(v.ping[pf.name]),
      btn('ปิง',()=>run('vpn_ping',pf.name),'small','pulse'),
      act?h('span.badge.ok',null,v.st==='connected'?'เชื่อมอยู่':'กำลังต่อ'):btn('เชื่อมต่อ',()=>vpnConnect(pf),'small primary','shield'),
      btn('ลบ',async()=>{ if(await confirmBox('ลบโปรไฟล์','ลบ '+pf.name+' ออกจากแอป (ไฟล์ต้นฉบับของคุณไม่ถูกลบ)')){ if(act) send({cmd:'vpn_stop'}); state.vpnFresh=true; run('vpn_del',pf.name); } },'small','trash'));
  });
  return [hero,envCard,
    h('div.bar',{style:'margin:16px 0 8px'},btn('นำเข้าไฟล์ .ovpn',()=>file.click(),'primary','plus'),file,btn('ตรวจ OpenVPN ใหม่',()=>run('vpn_env'),'','refresh')),
    h('div.bar',{style:'justify-content:space-between;margin:6px 0 10px'},h('h2',{style:'margin:0'},'โปรไฟล์ VPN'),
      h('div.bar',null,btn(v.cf?'วัดปิงเฉพาะ '+countryOpts.find(o=>o[0]===v.cf)[1].replace(/ \(\d+\)$/,''):'วัดปิงทั้งหมด',()=>run('vpn_ping',vpnSorted().map(x=>x.name).join(',')),'small primary','pulse'),
        countryOpts.length>1?dropdown(countryOpts,v.cf,x=>{v.cf=x;render()},'ประเทศ'):null,
        dropdown([['name','เรียงตามชื่อ'],['ping','ปิงน้อยสุดก่อน'],['country','จัดกลุ่มตามประเทศ']],v.sort,x=>{v.sort=x;render()},'เรียงโปรไฟล์'))),
    h('div.list',null,rows.length?rows:[h('div.empty',null,'ยังไม่มีโปรไฟล์ กด "นำเข้าไฟล์ .ovpn"')]),
    h('div.note.info',null,'โปรแกรมตัดคำสั่งที่สั่งรันโปรแกรมหรือสคริปต์ภายนอกออกจากไฟล์ .ovpn ก่อนเชื่อมต่อ ไม่บันทึกรหัสผ่าน และโปรไฟล์เก็บในเครื่องนี้เท่านั้น เมื่อเชื่อมต่อแล้วแอปจะเช็ก IP ออกเน็ตผ่านบริการ api.ipify.org การวัดปิงจะหาประเทศจาก IP ของเซิร์ฟเวอร์ผ่านบริการ ipwho.is (ส่งเฉพาะ IP เซิร์ฟเวอร์ ไม่ส่ง IP ของคุณ)')];
}
function lanView(){
  const a=state.ladp.lan||{}, has=a.name&&a.status!=='none', onLan=state.link.kind==='lan';
  const hero=h('div.hero',null,radar(has&&a.status==='Up'?'check':'wifi'),
    h('div.grow',null,h('h1',null,has?(a.status==='Up'?'สาย LAN เชื่อมต่ออยู่':'สาย LAN ไม่เชื่อมต่อ'):'ไม่พบการ์ด LAN'),
      h('p.sub',null,has?a.desc+(a.status==='Up'?' · '+(a.speed||'')+(a.duplex==='False'?' · Half Duplex':''):''):'เครื่องนี้ไม่มีการ์ด LAN หรือไดรเวอร์ยังไม่ได้ติดตั้ง'),
      h('div.bar',{style:'margin-top:14px'},btn('ตรวจสาย LAN',()=>{run('lan_info')},'primary','pulse'),
        !onLan&&has&&btn('ให้โปรแกรมปรับสาย LAN',()=>setLink('lan'),'','plug'))));
  return [resultCard(['lan']),hero,
    !onLan&&has?h('div.note.info',null,'ตอนนี้โปรแกรมกำลังปรับ '+(state.link.kind==='wifi'?'Wi-Fi':'การ์ดที่ไม่ใช่ LAN')+' ถ้าต้องการให้ DNS, IPv4 และการตั้งค่าการ์ดทำกับสาย LAN ให้กดปุ่มด้านบน หรือเลือกในหน้าตั้งค่า'):null,
    h('h2',null,'เฝ้าสาย LAN อัตโนมัติ'),watchdogCard(true),
    h('h2',null,'ปรับแต่งการ์ด LAN'),h('div.list',null,
      h('button.row',{onclick:()=>goPage('driver')},h('span.ico',null,icon('chip')),h('span.grow',null,h('b',null,'ตั้งค่าการ์ด'),h('small',null,'ปิด Green Ethernet / EEE / ประหยัดพลังงาน ตั้ง Speed & Duplex เป็น Auto ได้ที่นี่ (เมื่อเลือกการ์ด LAN)')),h('span.chev',null,icon('chevron')))),
    h('div.note.info',null,'ถ้าลิงก์ได้แค่ 100 Mbps ทั้งที่ควรได้ 1 Gbps ส่วนมากเป็นที่สายหรือหัวสาย ลองเปลี่ยนสาย Cat5e/Cat6 หรือเปลี่ยนพอร์ตเราท์เตอร์ก่อน')];
}
function settingsView(){
  const th=currentTheme();
  const themeSeg=h('div.seg',null,[['light','สว่าง'],['dark','มืด']].map(o=>h('button'+(o[0]===th?'.on':''),{onclick:()=>{setTheme(o[0]);render();renderNav()}},o[1])));
  const auto=h('input.switch',{type:'checkbox',checked:state.autostart===true,disabled:state.autostart===null,onchange:()=>{send({cmd:'autostart',a1:auto.checked?'on':'off'});state.autostart=null;render()},'aria-label':'เปิดโปรแกรมอัตโนมัติ'});
  const row=(ic,t,sub,ctl)=>h('div.row',null,h('span.ico',null,icon(ic)),h('span.grow',null,h('b',null,t),h('small',null,sub)),ctl);
  const ivSel=dropdown([['5','ทุก 5 วินาที'],['10','ทุก 10 วินาที'],['20','ทุก 20 วินาที'],['30','ทุก 30 วินาที']],state.wd.interval,v=>{state.wd.interval=v;store.set('wd.iv',v);if(state.wd.on){send({cmd:'wd_stop'});setTimeout(()=>send({cmd:'wd_start',a1:v}),400)}},'ความถี่ตรวจ Watchdog');
  const P=window.__prefs||(window.__prefs={});
  const REPO='pondykk1322/WiFiBoosterPro';
  const updAuto=h('input.switch',{type:'checkbox',checked:P['update.auto']!=='0','aria-label':'ตรวจอัปเดตอัตโนมัติ',onchange:()=>{send({cmd:'pref',key:'update.auto',val:updAuto.checked?'1':'0'});P['update.auto']=updAuto.checked?'1':'0'}});
  const U=state.upd;
  const updRow=U?(U.err?row('info','ตรวจไม่สำเร็จ',U.err,null):U.newer?row('download','มีเวอร์ชันใหม่ '+U.latest,'เวอร์ชันของคุณ '+U.cur,btn('เปิดหน้าดาวน์โหลด',()=>send({cmd:'openurl',url:U.url}),'small primary','download')):row('check','เป็นเวอร์ชันล่าสุดแล้ว','ตอนนี้ '+U.cur+' ล่าสุด '+U.latest,null)):null;
  const modeSeg=h('div.seg',null,[['auto','อัตโนมัติ'],['wifi','Wi-Fi'],['lan','สาย LAN']].map(o=>h('button'+(o[0]===state.link.mode?'.on':''),{onclick:()=>setLink(o[0])},o[1])));
  const adp=k=>{const a=state.ladp[k]||{};return row(k==='lan'?'plug':'wifi',k==='lan'?'การ์ด LAN':'การ์ด Wi-Fi',a.status==='none'||!a.name?'ไม่พบการ์ดนี้ในเครื่อง':a.desc+' · '+(a.status==='Up'?'เชื่อมต่อ '+(a.speed||''):a.status),a.status==='Up'?h('span.badge.ok',null,'ใช้งานได้'):h('span.badge.na',null,a.status==='none'||!a.name?'ไม่มี':'ไม่เชื่อมต่อ'))};
  return [
    h('h2',null,'การ์ดเครือข่ายที่ให้โปรแกรมปรับ'),h('div.list',null,row('plug','เลือกการ์ด','อัตโนมัติ = ใช้สาย LAN ถ้าเสียบอยู่ ไม่งั้นใช้ Wi-Fi ผลกับ DNS, IPv4, ตั้งค่าการ์ด, ปรับแต่งขั้นสูง และการเฝ้าเน็ต',modeSeg),adp('lan'),adp('wifi')),
    h('h2',null,'อัปเดตโปรแกรม'),h('div.list',null,
      row('globe','แหล่งอัปเดต','github.com/'+REPO+' · โปรแกรมดูแค่เลขเวอร์ชันล่าสุด ไม่ดาวน์โหลดหรือติดตั้งเอง',btn('เปิดหน้า GitHub',()=>send({cmd:'openurl',url:'https://github.com/'+REPO}),'small','globe')),
      row('refresh','ตรวจอัปเดตตอนนี้',(state.upd?'':'ยังไม่ได้ตรวจ'),btn('ตรวจ',()=>run('upd_check',REPO),'small','refresh')),
      updRow,
      row('clock','ตรวจอัตโนมัติตอนเปิดโปรแกรม','ตรวจวันละครั้งตอนเปิดโปรแกรม ไม่ต้องกดเอง',updAuto)),
    h('h2',null,'หน้าตา'),h('div.list',null,row('sun','ธีม','เลือกโทนสว่างหรือมืด โปรแกรมจำค่าที่เลือกไว้',themeSeg)),
    h('h2',null,'การทำงานเบื้องหลัง'),h('div.list',null,
      row('power','เปิดโปรแกรมอัตโนมัติเมื่อเข้า Windows','เริ่มแบบซ่อนที่ถาดระบบ ไม่ต้องกดยืนยันสิทธิ์ผู้ดูแลทุกครั้ง และเปิดฟีเจอร์เบื้องหลังที่เปิดไว้ให้เอง',auto),
      row('shield','ความถี่ตรวจของ "ต่อเน็ตอัตโนมัติ"','ถี่ขึ้นหายหลุดเร็วขึ้น แต่ใช้ทรัพยากรมากขึ้นเล็กน้อย',ivSel)),
    h('div.note.info',null,'เมื่อมีฟีเจอร์เบื้องหลังเปิดอยู่ (ต่อเน็ตอัตโนมัติ, บันทึกคุณภาพเน็ต, โปรไฟล์ตามโปรแกรม) การกดปิดหน้าต่างจะย่อไปอยู่ที่ถาดระบบแทน คลิกขวาที่ไอคอนเพื่อเปิดหรือออกจากโปรแกรม'),
    h('h2',null,'ข้อมูลโปรแกรม'),h('div.list',null,
      row('file','เวอร์ชัน','WiFi Booster Pro 4.0 (คอม)'+(P.portable==='1'?' · แบบพกพา เก็บข้อมูลในโฟลเดอร์ Data ข้างโปรแกรม':''),h('span.badge',null,'4.0')),
      row('file','โฟลเดอร์ไฟล์สำรอง','ค่า registry เดิมที่สำรองไว้ก่อนปรับแต่ง',btn('เปิด',()=>run('backupdir'),'small')))
  ];
}

/* ---------- หน้าต่างๆ ---------- */
const VIEWS = {
  quick(){
    const adapter=state.adapter||'กำลังตรวจ…';
    const supN=Object.values(state.support).filter(x=>x.ok).length, supT=Object.keys(state.support).length;
    const hero=h('div.hero',null,radar(),
      h('div.grow',null,h('h1',null,'ปรับเน็ตแบบสมดุล'),h('p.sub',null,'ตั้ง DNS Cloudflare และใช้การปรับแต่งที่ปลอดภัย เหมาะกับการใช้งานทั่วไป'),
        h('div.bar',{style:'margin-top:14px'},btn('เริ่มปรับ',()=>run('balanced'),'primary','bolt'),btn('เช็คปิงเกม',()=>{state.page='game';run('game_list');renderNav();render(true)},'','game'))));
    const stats=h('div.stats',null,
      h('div.stat',null,h('span.ico'+(state.up?'.ok':'.warn'),null,icon('wifi')),h('div',{style:'min-width:0'},h('b',null,'การ์ด '+linkWord()),h('small',null,adapter))),
      h('div.stat',null,h('span.ico'+(state.wd.on?'.ok':''),null,icon('shield')),h('div',null,h('b',null,'ต่อเน็ตอัตโนมัติ'),h('small',null,state.wd.on?'เปิดอยู่':'ปิดอยู่'))),
      h('div.stat',null,h('span.ico',null,icon('sliders')),h('div',null,h('b',null,'เครื่องนี้ปรับได้'),h('small',null,supT?supN+' จาก '+supT+' รายการ':'กำลังตรวจ…'))));
    return [resultCard(), hero, stats,
      h('h2',null,'เช็คลิสต์: ทำครบหรือยัง'), checklistView(),
      h('h2',null,'โหมดตามการใช้งาน'), tiles(QUICK),
      h('h2',null,'เมื่อมีปัญหา'), rows(RECOVER)];
  },
  game:gameView,
  dns(){ return [resultCard(['doh']),h('h2',null,'เลือก DNS'),tiles(DNS),h('h2',null,'ตรวจสอบ'),rows(DNSTOOLS)]; },
  tweaks(){
    if(!state.tweaks.length) return [empty(state.busy?'กำลังโหลดรายการ…':'ยังไม่มีรายการ'),h('div.dock',null,btn('โหลดรายการ',()=>run('tweaks'),'primary','refresh'))];
    const out=[resultCard(['tweak']),null]; let group=null, list=null;
    const okIds=state.tweaks.filter(t=>!(state.support[t.id]&&!state.support[t.id].ok)).map(t=>t.id);
    for(const t of state.tweaks){
      if(t.group!==group){ group=t.group; list=h('div.list'); out.push(h('h2',null,group),list); }
      const sp=state.support[t.id], off=sp&&!sp.ok;
      if(off) state.picked.delete(t.id);
      const box=h('input.switch',{type:'checkbox',checked:state.picked.has(t.id),onchange:()=>{box.checked?state.picked.add(t.id):state.picked.delete(t.id);count()},...(off?{'data-off':'1',disabled:true}:{})});
      const tone=t.risk==='ปลอดภัย'?'ok':t.risk==='ปานกลาง'?'warn':'bad';
      list.append(h('label.row'+(off?'.off':''),{title:off?'ไม่รองรับ: '+sp.why:''},box,h('span.grow',null,h('b',null,t.name),h('small',null,t.desc),off&&h('span.why',null,'ไม่รองรับ: '+sp.why)),
        off?h('span.badge.na',null,'ไม่รองรับ'):h('span.badge.'+tone,null,t.risk), !off&&state.status[t.id]&&h('span.badge.ok',null,'✓ ใช้อยู่')));
    }
    const label=h('span.sub'), count=()=>label.textContent='เลือก '+state.picked.size+' รายการ';
    count();
    const go=a=>state.picked.size?run(a,[...state.picked].join(',')):toast('เปิดสวิตช์เลือกรายการก่อน');
    out[1]=h('div.bar',{style:'margin-bottom:6px'},
      btn('เลือกทั้งหมด',()=>{state.picked=new Set(okIds);render()},'small','check'),
      btn('เลือกที่ปลอดภัย',()=>{state.picked=new Set(state.tweaks.filter(t=>t.risk==='ปลอดภัย'&&okIds.includes(t.id)).map(t=>t.id));render()},'small'),
      btn('ล้างการเลือก',()=>{state.picked.clear();render()},'small'),
      btn('คืนค่าทั้งหมด',async()=>{ if(await confirmBox('คืนค่าทั้งหมด','คืนทุกรายการที่เครื่องนี้รองรับกลับเป็นค่าเริ่มต้นของ Windows แนะนำให้ทำก่อนเริ่มปรับแต่งใหม่ (ไม่กระทบรายการที่ไม่รองรับ)')) run('tw_revert',okIds.join(',')); },'small danger','undo'));
    out.push(h('div.dock.bar',null,btn('ใช้ที่เลือก',()=>go('tw_apply'),'primary','check'),btn('ยกเลิกที่เลือก',()=>go('tw_revert'),'','undo'),btn('รีเฟรช',()=>run('tw_status'),'','refresh'),label));
    return out;
  },
  driver(){
    const why=unsupported('drv_load');
    const f=state.drvFilter.trim().toLowerCase();
    const shown=state.drivers.filter(d=>!f||d.name.toLowerCase().includes(f));
    const list = shown.length ? h('div.list',null,shown.map(d=>{
      const apply=btn('ตั้งค่า',()=>run('drv_set',d.name,sel.value),'small primary'); apply.style.visibility='hidden';
      const sel=dropdown((d.options.includes(d.value)?d.options:[d.value,...d.options]).map(o=>[o,o]),d.value,v=>{apply.style.visibility=v===d.value?'hidden':'visible'},d.name);
      return h('div.row',null,h('span.grow',null,h('b',null,d.name),h('small',null,'ตอนนี้: '+d.value)),apply,sel);
    })) : empty(why?'ไม่รองรับ: '+why:state.busy?'กำลังโหลด…':state.drivers.length?'ไม่พบตัวเลือกที่ค้นหา':'ไม่พบตัวเลือกจากไดรเวอร์ กดโหลดใหม่');
    const noMatch=state.chk.driver===-1&&state.drivers.length;
    return [resultCard(['driver']),
      noMatch&&h('div.note.info',null,'ตัวเลือกที่โปรแกรมแนะนำไม่ตรงกับไดรเวอร์ของการ์ดนี้ แต่คุณยังปรับตัวเลือกที่การ์ดมีอยู่ทุกตัวได้ด้านล่าง (เปลี่ยนค่าแล้วกด "ตั้งค่า" การ์ดอาจหลุดสั้นๆ)'),
      h('div.bar',null,btn('ตั้งค่าที่แนะนำ',()=>run('drv_rec'),'primary','check',),btn('โหลดใหม่',()=>run('drv_load'),'','refresh'),
      btn('คืนค่าเริ่มต้น',async()=>{if(await confirmBox('คืนค่าเริ่มต้น','รีเซ็ตทุกตัวเลือกของไดรเวอร์'))run('drv_reset')},'danger','undo'),
      h('input',{type:'text',placeholder:'ค้นหาตัวเลือก…','aria-label':'ค้นหา',value:state.drvFilter,oninput:e=>{state.drvFilter=e.target.value;clearTimeout(VIEWS._t);VIEWS._t=setTimeout(()=>{render();const i=document.querySelector('#view input[type=text]');if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length)}},180)},...(why?offAttrs(why):{})})),
      h('h2',null,'ตัวเลือกของการ์ด ('+state.drivers.length+')'),list];
  },
  profiles(){
    const act=(a,n)=>btn(a[1],async()=>{if(!a[2]||await confirmBox(n,a[2]))run(a[0],n)},'small'+(a[2]?' danger':''));
    const A=[['prof_top','อันดับ 1'],['prof_auto','ต่ออัตโนมัติ'],['prof_manual','ต่อเอง'],['prof_unmetered','ไม่จำกัด'],['prof_key','ดูรหัสผ่าน'],['prof_del','ลบ','ลบเครือข่ายนี้? ต้องใส่รหัสใหม่ถ้าจะเชื่อมต่ออีก']];
    const cur=state.wlan&&state.wlan.profile;
    return [watchdogCard(),
      h('div.bar',{style:'margin-top:18px'},btn('รีเฟรช',()=>run('prof_load'),'','refresh'),btn('รีสตาร์ทบริการ WLAN',()=>run('wlansvc'),'','power')),
      h('h2',null,'เครือข่ายที่บันทึกไว้'),
      state.profiles.length?h('div.list',null,state.profiles.map(n=>h('div.row',null,h('span.ico',null,icon('wifi')),h('span.grow',null,h('b',null,n),cur===n&&h('small',null,'กำลังเชื่อมต่อ'+(state.wlan.signal?' · สัญญาณ '+state.wlan.signal+'%':''))),h('div.actions',null,A.map(a=>act(a,n))))))
        :empty(state.busy?'กำลังโหลด…':'ยังไม่มีเครือข่ายที่บันทึกไว้')];
  },
  lan(){ return lanView(); },
  vpn(){ return vpnView(); },
  ipv4(){
    const items=[['ip_all','refresh','ตั้งอัตโนมัติและตรวจครบ','ตั้ง DHCP แล้วตรวจและหา IP ที่เหมาะ','ตั้ง IP และ DNS เป็นอัตโนมัติ เน็ตจะหลุดชั่วครู่'],
      ['ip_check','search','ตรวจ IPv4','IP ซ้ำ ลิงก์ไปเราท์เตอร์ และ NAT ซ้อน'],['ip_scan','pulse','สแกนหา IP ว่าง','แนะนำ IP ในวงเดียวกัน'],['ip_auto','undo','กลับเป็นอัตโนมัติ','DHCP และ DNS อัตโนมัติ']];
    const valid=/^\d{1,3}(\.\d{1,3}){3}$/.test(state.ipInput.trim());
    const input=h('input',{type:'text',placeholder:'เช่น 192.168.0.250','aria-label':'IP ที่ต้องการตั้ง',value:state.ipInput,oninput:e=>{state.ipInput=e.target.value}});
    const gate=()=>{ if(!/^\d{1,3}(\.\d{1,3}){3}$/.test(state.ipInput.trim())){ toast('ใส่ IP ให้ถูกรูปแบบ เช่น 192.168.0.250','bad'); return false; } return true; };
    const fixed=h('div.panel',null,
      h('b',null,'ตั้ง IP แบบกำหนดเอง'),
      h('div.sub',{style:'font-size:13px;margin:4px 0 12px'},'ไม่ได้ทำให้เน็ตเร็วขึ้น ใช้เมื่ออยากให้เครื่องได้ IP เดิมทุกครั้ง โปรแกรมจะตรวจให้ละเอียดก่อน และถ้าตั้งแล้วออกเน็ตไม่ได้จะย้อนกลับเป็นอัตโนมัติให้เอง'),
      h('div.bar',null,input,
        btn('ตรวจละเอียดก่อน',()=>{if(gate())run('ip_precheck',state.ipInput.trim())},'','search'),
        btn('ตรวจแล้วตั้ง IP นี้',async()=>{if(!gate())return;if(await confirmBox('ตั้ง IP '+state.ipInput.trim(),'โปรแกรมจะตรวจก่อน ถ้าผ่านทุกข้อจึงตั้งค่า และทดสอบออกเน็ต ถ้าไม่ผ่านจะย้อนกลับเป็นอัตโนมัติ'))run('ip_static',state.ipInput.trim())},'primary','check')));
    if(state.rec&&!state.ipInput) state.ipInput=state.rec, input.value=state.rec;
    return [tiles(items),h('h2',null,'เฉพาะกรณีจำเป็น'),fixed,state.rec&&h('small',{style:'display:block;margin-top:8px;color:var(--muted)'},'IP ที่สแกนแนะนำ: '+state.rec),
      resultCard()];
  },
  diag(){ return [tiles(DIAG),channelView()]; },
  health(){
    const L=state.pre, bad=L.filter(x=>x.st==='bad').length, warn=L.filter(x=>x.st==='warn').length;
    const title=!L.length?'กำลังตรวจ…':bad?'พบปัญหา '+bad+' รายการที่ควรแก้':warn?'ใช้งานได้ มี '+warn+' รายการที่ควรดู':'เครื่องพร้อมใช้งาน';
    const hero=h('div.hero',null,radar(bad?'wifi':'check'),h('div.grow',null,h('h1',null,title),
      h('p.sub',null,'ถ้าโปรแกรมทำงานผิดปกติ กด "สร้างรายงานปัญหา" แล้วส่งไฟล์ที่ได้มา รายงานไม่มีรหัสผ่าน (MAC และชื่อผู้ใช้ถูกปิดบังให้) แต่ก่อนส่งควรเปิดดูว่ามีข้อมูลที่ไม่อยากเปิดเผยไหม เช่นชื่อ Wi-Fi'),
      h('div.bar',{style:'margin-top:14px'},btn('ตรวจใหม่',()=>{state.pre=[];state.preFresh=true;render();run('preflight')},'primary','refresh'),
        btn('สร้างรายงานปัญหา',()=>{toast('กำลังรวบรวมข้อมูล…');send({cmd:'report',text:lines.join('\r\n')})},'','file'))));
    const badge={ok:['ok','ปกติ'],warn:['warn','ควรดู'],bad:['bad','มีปัญหา']};
    const rows=L.map(x=>h('div.row',null,h('span.ico',null,icon(x.st==='ok'?'check':x.st==='bad'?'x':'info')),
      h('span.grow',null,h('b',null,x.title),h('small',null,x.detail+(x.fix?' — '+x.fix:''))),
      x.act==='vpn_install'?btn('ติดตั้ง',()=>send({cmd:'vpn_install'}),'small','download'):null,
      h('span.badge.'+badge[x.st][0],null,badge[x.st][1])));
    return [hero,h('h2',null,'ผลการตรวจ'),h('div.list',null,...(rows.length?rows:[h('div.row',null,h('span.grow',null,h('small',null,'กำลังตรวจ…')))]))];
  },
  quality:qualityView,
  phone(){
    const p=state.phone, adbOk=!state.caps.adb||state.caps.adb.ok;
    const st=!p?'todo':p.state==='device'?'ok':'bad';
    const stepsDef=[
      ['เชื่อมต่อมือถือกับคอม',p&&p.state==='device'?'ok':p?'bad':'todo',p&&p.state==='device'?(p.model+' · Android '+p.android):p?stateText(p.state):'กด "ตรวจการเชื่อมต่อ"'],
      ['ติดตั้งแอป WiFi Booster Pro บนมือถือ',p&&p.state==='device'?(p.installed?'ok':'warn'):'todo',p&&p.state==='device'?(p.installed?'ติดตั้งแล้ว':'ยังไม่ได้ติดตั้ง'):''],
      ['ให้สิทธิ์ตั้ง DNS ตรง (WRITE_SECURE_SETTINGS)',p&&p.state==='device'&&p.installed?(p.granted?'ok':'warn'):'todo',p&&p.installed?(p.granted?'ให้สิทธิ์แล้ว':'ยังไม่ได้ให้สิทธิ์'):'']];
    const done=stepsDef.filter(s=>s[1]==='ok').length;
    return [
      !adbOk&&h('div.note',null,'ไม่พบ adb.exe — วางโฟลเดอร์ platform-tools ไว้ข้างไฟล์ WiFiBoosterPro.exe (มีมาให้ในไฟล์ zip) แล้วเปิดโปรแกรมใหม่'),
      h('div.panel'+(done===3?'.good':''),null,h('div.bar',null,h('div.big',null,done+'/3'),h('div',{style:'flex:1;min-width:180px'},h('b',null,done===3?'พร้อมใช้งานโหมดตั้ง DNS ตรง':'ทำตามขั้นตอนด้านล่างทีละข้อ'),
        h('div.sub',{style:'font-size:13px'},'ต้องเปิด "ตัวเลือกนักพัฒนา → USB debugging" บนมือถือ แล้วเสียบสาย USB')),
        (()=>{const b=btn('ตั้งค่าให้อัตโนมัติ',()=>run('phone_all'),'primary','check'); if(!adbOk){b.dataset.off='1';} return b;})()),
        h('div.meter'+(done===3?'.ok':''),null,h('i',{style:'width:'+Math.round(100*done/3)+'%'}))),
      h('div.bar',{style:'margin:14px 0'},[btn('ตรวจการเชื่อมต่อ',()=>run('phone_status'),'','refresh'),btn('ติดตั้งแอป',()=>run('phone_install'),'','download'),btn('ให้สิทธิ์',()=>run('phone_grant'),'','shield'),btn('เปิดแอปบนมือถือ',()=>run('phone_launch'),'','phone')].map(b=>{ if(!adbOk){ b.dataset.off='1'; b.title='ไม่รองรับ: ไม่พบ adb.exe'; } return b; })),
      h('div.steps',null,stepsDef.map(s=>stepEl(s[1],s[0],s[2]))),
      resultCard(['phone']),
      h('h2',null,'ถ้าไม่เจอมือถือ'),
      h('div.panel',null,h('div.sub',{style:'line-height:1.9'},
        '1) ใช้สาย USB ที่ส่งข้อมูลได้ (บางเส้นชาร์จอย่างเดียว)','\n','2) ดึงแถบแจ้งเตือน เลือกโหมด USB เป็น "ถ่ายโอนไฟล์"','\n','3) เปิด ตัวเลือกนักพัฒนา → USB debugging แล้วกด "อนุญาต" ที่ป๊อปอัปบนมือถือ','\n','4) Xiaomi / Redmi / POCO: เปิด "USB debugging (Security settings)" และ "Install via USB" ด้วย','\n','5) ติดตั้งไดรเวอร์ USB ของยี่ห้อมือถือในคอม (Windows บางเครื่องต้องใช้)'),)
    ];
  },
  rules:rulesView,
  settings:settingsView,
  tools(){ return [h('h2',null,'สำรองและคืนค่า'),rows(BACKUP),h('h2',null,'เครื่องมือของ Windows'),tiles(WINTOOLS)]; }
};
function stateText(s){ return s==='unauthorized'?'เจอเครื่องแล้ว แต่ต้องกด "อนุญาต" บนหน้าจอมือถือ':s==='offline'?'เครื่องขึ้น offline ลองถอดแล้วเสียบสายใหม่':s==='noadb'?'ไม่พบ adb.exe':'ไม่พบมือถือ ตรวจสายและ USB debugging'; }

function render(animate){
  const key=state.page==='game'?'quick':state.page;
  const p=state.page==='game'?['game','game','เช็คปิงเกม','เลือกเกมที่เปิดอยู่ แล้ววัดปิงไปที่เซิร์ฟเวอร์ที่เกมใช้จริง']:PAGES.find(x=>x[0]===state.page);
  const body=h('div'+(animate?'.page':''),null,h('header',null,h('h1',null,p[2]),h('p.sub',null,p[3])),VIEWS[state.page]());
  document.querySelectorAll('.ddpop').forEach(x=>x.remove());
  const main=document.getElementById('main'), top=main.scrollTop;
  document.getElementById('view').replaceChildren(body);
  main.scrollTop=animate?0:top;
  paintBusy();
}
function goPage(id){
  state.page=id; renderNav(); render(true);
  if(id==='quality') run('hist_load',state.histHours);
  if(id==='settings') send({cmd:'autostart',a1:'query'});
  if(id==='rules') run('rules_load');
  if(id==='vpn'){ run('vpn_env'); vpnLoad(); }
  if(id==='health'){ state.pre=[]; state.preFresh=true; run('preflight'); }
}
function renderNav(){
  const cur=state.page==='game'?'quick':state.page;
  const items=[h('div.brand',null,h('span',null,icon('wifi')),h('b',null,'WiFi Booster Pro'))];
  for(const [title,ids] of NAVGROUPS){
    items.push(h('div.navgrp',null,title));
    for(const id of ids){ const p=PAGES.find(x=>x[0]===id);
      items.push(h('button.item'+(id===cur?'.on':''),{title:p[2],onclick:()=>goPage(id)},icon(p[1]),h('span.label',null,p[2]))); }
  }
  items.push(h('div.card-adapter',null,h('span.dot'+(state.up?'.up':'')),state.adapter||'กำลังตรวจการ์ดเครือข่าย…',
    (state.wd.on||state.mon.on||state.rulesOn)&&h('div',{style:'margin-top:6px;color:var(--ok)'},'ทำงานเบื้องหลัง: '+[state.wd.on&&'ต่อ Wi-Fi',state.mon.on&&'บันทึกเน็ต',state.rulesOn&&'โปรไฟล์โปรแกรม'].filter(Boolean).join(' · '))));
  document.getElementById('nav').replaceChildren(...items);
}

/* ---------- ข้อความจากโปรแกรม ---------- */
function onLine(line){
  if(!line.startsWith('@@')){ if(line.trim()){ if(line.startsWith('✘')) state.failed=true; log(line); if(state.busy) prog.line=line.replace(/^[=\s]+|[=\s]+$/g,''); } return; }
  const [type,...f]=line.slice(2).split('\t');
  if(type==='ADAPTER'){ state.adapter=f[0]; state.up=f[1]==='Up'; renderNav(); }
  else if(type==='VPNENV'){ state.vpn.env={path:f[0],ver:f[1],drv:+f[2],conn:f[3]==='1'}; if(state.page==='vpn') render(); }
  else if(type==='VPNGEO'){ state.vpn.geo[f[0]]={ip:f[1],cc:f[2],country:f[3]}; if(state.page==='vpn'&&!state.vpn.geoTimer){ state.vpn.geoTimer=setTimeout(()=>{state.vpn.geoTimer=0; if(state.page==='vpn') render();},400); } }
  else if(type==='VPNPING'){ if(f[6]) state.vpn.geo[f[0]]={ip:f[1],cc:f[5],country:f[6]}; state.vpn.ping[f[0]]={ip:f[1],ms:+f[2],loss:+f[3],how:f[4],cc:f[5],country:f[6]}; if(state.page==='vpn'&&!state.vpn.pingTimer){ state.vpn.pingTimer=setTimeout(()=>{state.vpn.pingTimer=0; if(state.page==='vpn') render();},250); } }
  else if(type==='VPNP'){ if(state.vpnFresh){ state.vpn.profiles=[]; state.vpnFresh=false; } state.vpn.profiles.push({name:f[0],auth:f[1]==='1',remote:f[2],blocked:f[3]?f[3].split(','):[],ext:f[4]?f[4].split(','):[]}); }
  else if(type==='VPN'){ const v=state.vpn; v.st=f[0]; v.msg=f[2]||''; if(f[0]==='connected'){ v.ip=f[1]; v.pub=f[2]; v.msg=''; v.t0=Date.now(); } if(f[0]==='ended'||f[0]==='autherr'){ v.pub=''; v.ip=''; } renderNav(); if(state.page==='vpn') render(); }
  else if(type==='PRE'){ if(state.preFresh){ state.pre=[]; state.preFresh=false; } state.pre.push({key:f[0],st:f[1],title:f[2],detail:f[3],fix:f[4],act:f[5]}); if(state.page==='health'&&!state.preTimer){ state.preTimer=setTimeout(()=>{state.preTimer=0; if(state.page==='health') render();},200); } }
  else if(type==='LINK'){ state.link={mode:f[0],kind:f[1],name:f[2]}; }
  else if(type==='LADP'){ state.ladp[f[0]]={name:f[1],desc:f[2],status:f[3],speed:f[4],duplex:f[5]}; }
  else if(type==='UPD'){ state.upd={cur:f[0],latest:f[1],url:f[2],newer:f[3]==='1',err:f[4]||''}; if(state.updSilent){ state.updSilent=false; if(state.upd.newer) toast('มีเวอร์ชันใหม่ '+state.upd.latest+' ดูที่หน้าตั้งค่า'); } if(state.page==='settings') render(); }
  else if(type==='TWEAK') state.tweaks.push({id:f[0],group:f[1],name:f[2],risk:f[3],desc:f[4]});
  else if(type==='STATUS') state.status[f[0]]=f[1]==='1';
  else if(type==='SUPPORT') state.support[f[0]]={ok:f[1]==='1',why:f[2]||''};
  else if(type==='PRESET') state.presets[f[0]]=f[1].split(',');
  else if(type==='CAP') state.caps[f[0]]={ok:f[1]==='1',note:f[2]||''};
  else if(type==='CHK') state.chk[f[0]]=Number(f[1]);
  else if(type==='DRV') state.drivers.push({name:f[0],value:f[1],options:f.slice(2).filter(Boolean)});
  else if(type==='PROF') state.profiles.push(f[0]);
  else if(type==='WLAN') state.wlan={connected:f[0]==='1',profile:f[1],signal:f[2]};
  else if(type==='REC'){ state.rec=f[0]; state.ipInput=f[0]; }
  else if(type==='STEP') state.steps.push({group:f[0],state:f[1],label:f[2],detail:f[3]||''});
  else if(type==='RESULT') state.res={ok:+f[0],skip:+f[1],fail:+f[2]};
  else if(type==='GAME') state.games.push({pid:f[0],name:f[1],title:f[2],n:Number(f[3])});
  else if(type==='GPING'){ prog.real=Number(f[3])/Number(f[4]); const g=state.gping[f[0]]||(state.gping[f[0]]={label:f[2],s:[]}); g.s.push(Number(f[1])); if(state.page==='game') render(); }
  else if(type==='GSUM') state.gsum={worst:Number(f[0]),verdict:f[1],mode:f[2]};
  else if(type==='PHONE') state.phone={state:f[0],serial:f[1],model:f[2],android:f[3],installed:f[4]==='1',granted:f[5]==='1'};
  else if(type==='RULE'){ if(!state.rulesLoaded) state.rules=[]; state.rulesLoaded=1; state.rules.push({name:f[0],mode:f[1]}); }
  else if(type==='RULESTATE'){ if(f[0]) state.ruleState[f[0].toLowerCase()]=f[1]; if(state.page==='rules'&&!state.busy) render(); }
  else if(type==='NET') state.nets.push({ssid:f[0],bssid:f[1],sig:Number(f[2]),ch:Number(f[3]),band:f[4]});
  else if(type==='CUR') state.cur={ssid:f[0],channel:f[1],signal:f[2]};
  else if(type==='CHREC') state.chrec[f[0]]={best:f[1],score:f[2],cur:f[3],curScore:f[4]};
  else if(type==='HIST') state.hist.push({ts:Number(f[0]),sig:Number(f[1]),gw:Number(f[2]),net:Number(f[3]),drops:Number(f[4])});
  else if(type==='HSUM') state.hsum={n:Number(f[0]),drops:Number(f[1]),avg:Number(f[2]),p95:Number(f[3]),max:Number(f[4]),sig:Number(f[5]),t0:Number(f[6]),t1:Number(f[7])};
  else if(type==='MON'){ if(f[0]==='sample'){ state.mon.last={ts:Number(f[1]),sig:Number(f[2]),gw:Number(f[3]),net:Number(f[4])}; if(state.page==='quality'&&!state.busy) render(); } else if(f[0]==='error') state.mon.err=f[1]; }
  else if(type==='WD'){ state.wd.state=f[0]; state.wd.msg=f[1]; if(state.page==='profiles'&&!state.busy) render(); renderNav(); }
}
function onDone(ok){
  const action=state.current, failed=!ok||state.failed;
  state.busy=false;
  hideProgress(!failed);
  if(SHOW_RESULT.includes(action)&&state.steps.length) state.last={name:nameOf(action),steps:state.steps.slice(),res:state.res};
  if(!SILENT.includes(action)){
    const r=state.res;
    const msg=r&&(r.ok+r.skip+r.fail)?`${nameOf(action)}: สำเร็จ ${r.ok} · ข้าม ${r.skip} · ล้มเหลว ${r.fail}`:failed?'ทำไม่สำเร็จบางส่วน ดูบันทึกด้านล่าง':nameOf(action)+' เสร็จแล้ว';
    toast(msg,(r&&r.fail)||failed?'bad':'ok');
  }
  render(); drawerHead();
  if(state.queue.length) run(...state.queue.shift());
  else if(!SILENT.includes(action) && !action.startsWith('tw_') && !action.startsWith('phone_') && !action.startsWith('game_') && state.tweaks.length) run('checks');
}
if(host) host.addEventListener('message',e=>{
  const m=e.data;
  if(m.t==='line') onLine(m.s);
  else if(m.t==='done') onDone(m.ok);
  else if(m.t==='saved') toast(m.s);
  else if(m.t==='rejected'){ state.busy=false; paintBusy(); }
  else if(m.t==='autostart'){ state.autostart=m.s==='on'; if(state.page==='settings') render(); }
  else if(m.t==='vpn_installed'){ if(m.s==='ok') toast('ติดตั้ง OpenVPN แล้ว'); else toast('ติดตั้ง OpenVPN ไม่สำเร็จ','bad'); run('vpn_env'); }
  else if(m.t==='vpn_end'){ if(state.vpn.st!=='idle'&&state.vpn.st!=='autherr'&&state.vpn.st!=='error'){ state.vpn.st='idle'; state.vpn.pub=''; state.vpn.ip=''; } renderNav(); if(state.page==='vpn') render(); }
  else if(m.t==='rules_end'){ if(state.rulesOn){ state.rulesOn=false; renderNav(); if(state.page==='rules'&&!state.busy) render(); } }
  else if(m.t==='mon_end'){ if(state.mon.on){ state.mon.on=false; if(state.page==='quality'&&!state.busy) render(); } }
  else if(m.t==='wd_end'){ if(state.wd.on){ state.wd.state='error'; state.wd.msg='ระบบหยุดทำงาน กดเปิดใหม่'; state.wd.on=false; renderNav(); if(state.page==='profiles'&&!state.busy) render(); } }
});

renderNav(); render(true); drawerHead();
['info','caps','tweaks','drv_load','prof_load','rules_load'].forEach(a=>run(a));
/* ถ้าเคยเปิด Watchdog ไว้ ให้กลับมาทำงานต่อ */
(function(){ const t=setInterval(()=>{ if(state.chk.rules===1&&!state.rulesOn){ state.rulesOn=true; send({cmd:'rules_start'}); renderNav(); }
  if(state.chk.monitor===1&&!state.mon.on){ state.mon.on=true; send({cmd:'mon_start',a1:'30'}); }
  if(state.chk.watchdog!==undefined){ clearInterval(t); if(state.chk.watchdog===1&&!state.wd.on){ state.wd.on=true; state.wd.state='start'; send({cmd:'wd_start',a1:state.wd.interval}); renderNav(); } } },600); setTimeout(()=>clearInterval(t),30000); })();

(function(){
  const P=window.__prefs||{}, day=String(Math.floor(Date.now()/864e5));
  if(P['update.auto']!=='0'&&P['update.last']!==day){
    setTimeout(()=>{ P['update.last']=day; send({cmd:'pref',key:'update.last',val:day}); state.updSilent=true; run('upd_check','pondykk1322/WiFiBoosterPro'); },5000);
  }
})();
