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
  drivers:[], drvFilter:'', profiles:[], wlan:null, wdTarget:'', rec:null, ipInput:'',
  chkMode:'balanced', steps:[], last:null, res:null,
  vpn:{env:null,ping:{},geo:{},cf:'',sort:'name',profiles:[],st:'idle',ip:'',msg:'',pub:'',name:'',tab:'mine',want:'',retry:0,tried:new Set(),cands:[],ks:{st:'off',msg:''},leak:null,fastBusy:false,vg:{list:[],meta:null,cf:'',sort:'score',loading:false,fresh:false,added:new Set()}}, link:{mode:'auto',kind:'wifi',name:''}, ladp:{}, upd:null, pre:[], preFresh:false, updl:null,
  bb:{run:false,res:null,msg:'',worst:'',verdict:''},
  spd:{st:'idle',phase:'',now:0,pc:0,down:null,up:null,ping:null,jit:null,loaded:null,grade:'',how:'',prov:store.get('spd.prov','cf'),unavail:'',server:'',mode:store.get('spd.mode','normal'),hist:[],err:''},
  dev:{list:[],meta:null,scanning:false,fresh:false,err:'',vend:false},
  wd:{on:false, state:'off', msg:'ปิดอยู่', interval:store.get('wd.iv','30')},
  drvRec:{}, games:[], gping:{}, gsum:null, gpid:null, phone:null, ipchk:null,
  autostart:null,
  nets:[], cur:null, chrec:{}, hist:[], hsum:null, histHours:store.get('hist.h','6'), mon:{on:false, last:null, err:''}
};

const PAGES = [
  ['vpn','shield','VPN (OpenVPN)','นำเข้าไฟล์ .ovpn แล้วเชื่อมต่อจากในแอปนี้ ใช้ OpenVPN ที่ติดตั้งไว้ในเครื่อง'],
  ['lan','plug','สาย LAN','ตรวจสายและการ์ด LAN เฝ้าสายอัตโนมัติ เลือกว่าจะปรับ Wi-Fi หรือ LAN'],
  ['quick','bolt','โหมดด่วน','เลือกสิ่งที่ต้องการ โปรแกรมจัดการให้ พร้อมเช็คลิสต์ว่าทำครบหรือยัง'],
  ['dns','globe','DNS','เลือกผู้ให้บริการแปลงชื่อเว็บ'],
  ['tweaks','sliders','ปรับแต่งขั้นสูง','รายการที่เครื่องนี้ไม่รองรับจะกดไม่ได้ สำรองค่าเดิมก่อนปรับทุกครั้ง'],
  ['driver','chip','ตั้งค่าการ์ด','ปรับได้ทุกตัวเลือกที่ไดรเวอร์ของการ์ดคุณมี'],
  ['profiles','bookmark','WiFi','จัดการเครือข่าย และให้โปรแกรมต่อใหม่เมื่อหลุด'],
  ['ipv4','hash','IPv4','ตรวจละเอียดก่อนตั้ง IP ทุกครั้ง'],
  ['traffic','pulse','คุมเน็ตรายโปรแกรม','ดูว่าโปรแกรมไหนใช้เน็ตอยู่ ปรับความสำคัญ จำกัดอัปโหลด บล็อก และตั้งโควตาข้อมูล'],
  ['speed','gauge','ความเร็วเน็ต','วัดดาวน์โหลด อัปโหลด ปิง และดูว่าเน็ตหน่วงตอนมีคนโหลดหนักไหม'],
  ['bloat','pulse','Bufferbloat','วัดว่าปิงพุ่งแค่ไหนตอนเน็ตถูกใช้เต็มท่อทั้งดาวน์โหลดและอัปโหลด บอกสาเหตุและวิธีแก้'],
  ['devices','users','อุปกรณ์ในเครือข่าย','ดูว่ามีเครื่องไหนต่อ Wi-Fi/LAN เดียวกันอยู่บ้าง และเตือนเมื่อมีเครื่องใหม่'],
  ['health','check','ตรวจระบบ','เช็กว่าเครื่องพร้อมใช้โปรแกรมไหม พร้อมสร้างไฟล์รายงานปัญหาให้ส่งต่อได้'],
  ['diag','pulse','วินิจฉัย','หาสาเหตุที่เน็ตช้า สแกนช่องสัญญาณและดูคำแนะนำ'],
  ['quality','history','คุณภาพเน็ต','บันทึกปิงและสัญญาณเป็นระยะ ดูย้อนหลังว่าหลุดหรือช้าตอนไหน'],
  ['phone','phone','ต่อมือถือ (USB)','ตั้งค่าแอปมือถือผ่านสาย USB พร้อมเช็คสถานะ'],
  ['tools','tool','เครื่องมือ','สำรอง คืนค่า และเครื่องมือของ Windows'],
  ['settings','gear','ตั้งค่า','ธีม การทำงานเบื้องหลัง และข้อมูลโปรแกรม']
];
const NAVGROUPS = [['network','เครือข่าย','globe',['dns','vpn','ipv4','profiles','lan','devices']],['tune','ปรับแต่ง','sliders',['tweaks','driver','traffic']],['check','ตรวจสอบ','gauge',['health','diag','speed','bloat','quality']],['sys','เครื่องมือ','tool',['phone','tools']]];
const APPVER=(window.__prefs&&window.__prefs.ver)||'5.8.7';
const NAVTOP=['quick'], NAVLAST=['settings'];
let navOpen=(()=>{ try{ return new Set(JSON.parse(localStorage.getItem('wb_nav')||'null')||['network']); }catch(e){ return new Set(['network']); } })();
function navSave(){ try{ localStorage.setItem('wb_nav',JSON.stringify([...navOpen])); }catch(e){} }
let _lg=0;
function wbLogo(){ _lg++; const k='lg'+_lg; const d=document.createElement('div'); d.innerHTML='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="'+k+'" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--blue)"/><stop offset=".55" stop-color="color-mix(in srgb,var(--blue) 50%,var(--cyan))"/><stop offset="1" stop-color="var(--cyan)"/></linearGradient><radialGradient id="'+k+'s" cx=".3" cy=".15" r=".9"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><rect width="64" height="64" rx="18" fill="url(#'+k+')"/><rect width="64" height="64" rx="18" fill="url(#'+k+'s)"/><g fill="none" stroke="#fff" stroke-width="4.6" stroke-linecap="round"><path class="w1" d="M10.5 25.5a30 30 0 0 1 43 0" opacity=".55"/><path class="w2" d="M17 32a21 21 0 0 1 30 0" opacity=".8"/><path class="w3" d="M23.5 38.5a12 12 0 0 1 17 0"/></g><path class="bolt" d="M34.5 41.5 27 52.5h5l-1.8 8.5L40 49h-5.2l2.3-7.5z" fill="#fff" transform="translate(0 -3)"/></svg>'; return d.firstChild; }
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
ALL.push(['diag_all','pulse','วินิจฉัยเครือข่าย'],['adb_install','download','ติดตั้ง adb'],['fastcli_install','download','ติดตั้ง fast-cli'],['nt_kill','x','ปิดโปรแกรม'],['nt_rule_set','shield','บันทึกกฎทราฟฟิก'],['nt_rules_clear','trash','ลบกฎทราฟฟิก'],['tool_install','download','ติดตั้งเครื่องมือวัดความเร็ว'],['tool_check','search','ตรวจเครื่องมือวัดความเร็ว'],['lan_info','plug','ตรวจสาย LAN'],['upd_install','download','ดาวน์โหลดอัปเดต'],['speed_test','gauge','วัดความเร็วเน็ต'],['dev_scan','users','สแกนเครือข่าย']);
const nameOf = a => (ALL.find(x=>x[0]===a)||[0,0,'งาน'])[2];
const NOOVERLAY = ['bloat_run','diag_all','nt_kill','gm_hist','gm_hist_clear','nt_rule_set','nt_rule_del','nt_quota_reset','nt_rules_clear','nt_rules_list','nt_select','tool_check','game_ping','speed_test','speed_hist','dev_scan','dev_vendor','dev_name','dev_list'];
const SILENT = ['bloat_run','diag_all','nt_kill','gm_hist','gm_hist_clear','nt_rule_set','nt_rule_del','nt_quota_reset','nt_rules_clear','nt_rules_list','nt_select','tool_check','tool_install','vpn_guifix','speed_test','dev_scan','dev_vendor','upd_install','speed_hist','dev_list','dev_name','vg_fetch','vg_add','ks_off','ks_status','ks_recover','vpn_dnsleak','vpn_geo','vpn_ping','vpn_env','vpn_list','vpn_del','link_get','link_set','upd_check','preflight','rules_load','rules_save','rules_pref','hist_load','mon_pref','info','tweaks','tw_status','checks','caps','drv_load','prof_load','wd_pref','game_list','phone_status','ip_precheck'];
const SHOW_RESULT = ['quick','balanced','game','stable','save','allsafe','restartwifi','tw_apply','tw_revert','drv_set','drv_rec','drv_reset','revertall','dns_doh','ip_static','ip_auto','ip_all','phone_install','phone_grant','phone_all','phone_launch','phone_status','ip_precheck','lan_info'];

/* ---------- เช็คว่าทำสิ่งนั้นได้ในเครื่องนี้ไหม (null = ได้) ---------- */
const NEEDS_WIFI = a => !['info','caps','checks','tweaks','wd_pref','wd_run','restorepoint','backupdir','restorebackup','deep','proxy','proxyreset','gpedit','devmgmt','ncpa','services','wifisettings','reg_tcpip','reg_policy','revertall'].includes(a) && !a.startsWith('phone_') && !a.startsWith('game_') && !a.startsWith('gm_');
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
  if(['prof_load','prof_top','prof_del','prof_auto','prof_manual','prof_unmetered','prof_key','prof_connect'].includes(action)) state.profiles=[];
  if(action==='tweaks'){ state.tweaks=[]; state.support={}; }
  if(action==='game_list') state.games=[];
  if(action==='drv_load') state.drvRec={};
  if(action==='channels'){ state.nets=[]; state.cur=null; state.chrec={}; }
  if(action==='hist_load'){ state.hist=[]; state.hsum=null; }
  if(action==='game_ping'){ state.gping={}; state.gsum=null; state.gpid=a1; }
  if(action==='ip_precheck'||action==='ip_static') state.ipchk=null;
  state.curArg=a1||''; if((!SILENT.includes(action)||action==='tool_install')&&!NOOVERLAY.includes(action)) showProgress(action);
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
/* การ์ดผลลัพธ์: แยกลอยเป็นของตัวเองมุมขวาล่าง ไม่ฝังอยู่ในหน้า ปิดเองใน 3 วิ */
function showResultPopup(){
  document.querySelectorAll('.resultpop').forEach(x=>x.remove());
  const L=state.last; if(!L||!L.steps.length) return;
  const r=L.res||{ok:0,skip:0,fail:0};
  const tone=r.fail?'bad':r.skip?'warn':'good';
  const close=()=>{ pop.remove(); if(state.last===L) state.last=null; };
  const pop=h('div.resultpop.panel.'+tone,{role:'status'},
    h('div.bar',null,h('b',{style:'flex:1;min-width:0'},'ผลการทำงานล่าสุด: '+L.name),btn('',close,'small icon-only','x')),
    h('div.bar',{style:'margin:10px 0 2px'},
      h('span.pill.ok',null,h('i'),'สำเร็จ '+r.ok),h('span.pill.warn',null,h('i'),'ข้าม '+r.skip),h('span.pill.bad',null,h('i'),'ล้มเหลว '+r.fail)),
    h('div.steps',{style:'max-height:240px;overflow:auto;margin-top:10px'},L.steps.map(s=>stepEl(s.state,s.label,s.detail))));
  document.body.append(pop);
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
/* ---------- ปิงเกมสด + ประวัติ + แจ้งเตือนเมื่อปิงพุ่ง ---------- */
const gm={on:false,pid:'',name:'',samples:[],alerts:[],auto:false,fixed:[],lastAlert:0,lastBalloon:0,hist:null,histReq:false,gameSet:false,ui:null};
function gmMain(p){ return p.g!==-2?p.g:p.n; }
function gmGameApp(){ for(const a of nt.apps.values()){ if(String(a.pids||'').split(',').includes(String(gm.pid))) return a; } return null; }
function gmStart(g){ gm.on=true; gm.pid=g.pid; gm.name=g.name; gm.samples=[]; gm.alerts=[]; gm.fixed=[]; gm.gameSet=false; gm.lastAlert=0;
  if(!nt.on){ nt.on=true; send({cmd:'nt_start'}); } run('nt_rules_list'); send({cmd:'gm_start',a1:String(g.pid)}); render(true); }
function gmStop(){ send({cmd:'gm_stop'}); gm.on=false; gmRestore(true); ntEnsureBg(true); render(true); setTimeout(()=>run('gm_hist'),700); }
function gmSnap(a){ const r=ntRuleOf(a.path); return {prio:(r&&r.prio)||'normal',dlOn:!!(r&&r.dlOn),ulOn:!!(r&&r.ulOn)}; }
function gmRestore(silent){ if(!gm.fixed.length) return; for(const f of gm.fixed){ ntSave(f.app,f.prev); } gm.fixed=[]; if(!silent) toast('คืนค่าที่ปรับไว้ทั้งหมดแล้ว'); if(state.page==='game'&&!silent) render(true); }
function gmApply(a,patch,why){ if(ntProtected(a)){ toast('โปรแกรมนี้ห้ามปรับ','bad'); return false; } if(!gm.fixed.some(f=>f.app.key===a.key)) gm.fixed.push({app:a,prev:gmSnap(a),why}); ntSave(a,patch); return true; }
function gmTopConsumer(){ const me=gmGameApp(); let best=null,bv=0; for(const a of nt.apps.values()){ if(me&&a.key===me.key) continue; const v=(a.dl||0)+(a.ul||0); if(v>bv){ bv=v; best=a; } } return bv>=150*1024?{app:best,rate:bv}:null; }
function gmAnalyze(){
  const S=gm.samples; if(S.length<18) return;
  const base=S.slice(0,-5).slice(-60).map(gmMain).filter(v=>v>=0).sort((a,b)=>a-b); if(base.length<12) return;
  const med=base[Math.floor(base.length/2)], last=S.slice(-3), vals=last.map(gmMain);
  const lostN=vals.filter(v=>v<0).length, okv=vals.filter(v=>v>=0), avg=okv.length?okv.reduce((a,b)=>a+b,0)/okv.length:0;
  const spike=lostN>=2||avg>Math.max(100,med*2.5);
  if(!spike||Date.now()-gm.lastAlert<30000) return;
  gm.lastAlert=Date.now();
  const rs=last.map(p=>p.r), rOk=rs.filter(v=>v>=0), rAvg=rOk.length?rOk.reduce((a,b)=>a+b,0)/rOk.length:-1;
  const cons=gmTopConsumer(); let diag,kind;
  if(rs.filter(v=>v<0).length>=2||rAvg>80){ kind='wifi'; diag='ปัญหาอยู่ที่ Wi-Fi หรือเราท์เตอร์ (ปิงไปเราท์เตอร์ก็สูง) ลองขยับใกล้เราท์เตอร์ ใช้สาย LAN หรือเปลี่ยนช่องสัญญาณ'; }
  else if(cons){ kind='congest'; diag='มีโปรแกรมอื่นกำลังใช้เน็ตหนัก: '+(cons.app.disp||cons.app.name)+' ('+ntRate(cons.rate)+') ทำให้ปิงเกมพุ่ง'; }
  else if(last.map(p=>p.n).some(v=>v<0||v>150)){ kind='isp'; diag='ปัญหาอยู่ที่ผู้ให้บริการอินเทอร์เน็ตหรือเส้นทางออกนอกบ้าน (เราท์เตอร์ยังปกติ)'; }
  else { kind='server'; diag='เครือข่ายในบ้านปกติ น่าจะเป็นที่เซิร์ฟเวอร์เกมหรือเส้นทางไปเซิร์ฟเวอร์'; }
  const al={t:Date.now(),ms:Math.round(avg),lost:lostN,base:med,kind,diag,app:kind==='congest'?cons.app:null,fixed:false};
  if(gm.auto&&al.app&&!ntProtected(al.app)){ al.fixed=gmApply(al.app,{prio:'low'},'auto'); }
  gm.alerts.unshift(al); if(gm.alerts.length>8) gm.alerts.pop();
  const msg='ปิงเกมพุ่ง '+(lostN>=2?'(แพ็กเก็ตหาย)':Math.round(avg)+' ms (ปกติ ~'+med+')')+' — '+diag;
  toast(msg,'bad'); if(Date.now()-gm.lastBalloon>60000){ gm.lastBalloon=Date.now(); send({cmd:'balloon',title:'ปิงเกมพุ่ง',text:(al.fixed?'ปรับแอปที่กินเน็ตให้แล้ว: ':'')+diag}); }
}
function gmLine(type,f){
  if(type==='GMH'){ try{ gm.hist=JSON.parse(f[0])||{}; }catch(e){ gm.hist={}; } if(state.page==='game'&&!state.busy) render(); return; }
  const k=f[0];
  if(k==='start'){ gm.on=true; gm.name=f[2]; }
  else if(k==='end'){ if(gm.on){ gm.on=false; gmRestore(true); ntEnsureBg(true); toast('เกมปิดแล้ว หยุดติดตามปิง'); setTimeout(()=>run('gm_hist'),700); if(state.page==='game') render(true); } }
  else if(k==='s'){
    gm.samples.push({t:+f[1],g:+f[2],r:+f[3],n:+f[4],lab:f[5]||''}); if(gm.samples.length>240) gm.samples.shift();
    if(gm.auto&&!gm.gameSet){ const a=gmGameApp(); if(a){ gm.gameSet=true; if(!ntProtected(a)) gmApply(a,{prio:'high'},'game'); } }
    gmAnalyze(); if(state.page==='game') gmPaint();
  }
}
function gmColor(v){ return v<0?'var(--bad)':v<=60?'var(--ok,#43d69a)':v<=120?'var(--warn,#f5a524)':'var(--bad)'; }
function gmChart(cv){
  const S=gm.samples.slice(-120), dpr=window.devicePixelRatio||1, w=cv.clientWidth||500, hgt=cv.clientHeight||150;
  if(cv.width!==Math.round(w*dpr)){ cv.width=Math.round(w*dpr); cv.height=Math.round(hgt*dpr); }
  const c=cv.getContext('2d'); c.setTransform(dpr,0,0,dpr,0,0); c.clearRect(0,0,w,hgt);
  const st=getComputedStyle(document.documentElement), line=st.getPropertyValue('--line').trim()||'#2a3759', mut=st.getPropertyValue('--muted').trim()||'#93a1c4';
  const all=[]; S.forEach(p=>{ [p.g,p.r,p.n].forEach(v=>{ if(v>=0) all.push(v); }); });
  const mx=Math.max(60,...all)*1.15, pad=6, N=120;
  c.strokeStyle=line; c.lineWidth=1; c.font='11px sans-serif'; c.fillStyle=mut;
  for(let i=0;i<=3;i++){ const y=pad+(hgt-2*pad)*i/3; c.beginPath(); c.moveTo(0,y); c.lineTo(w,y); c.stroke(); if(i<3) c.fillText(Math.round(mx*(1-i/3))+' ms',6,y+12); }
  const X=i=>w-(S.length-1-i)*(w/(N-1)), Y=v=>hgt-pad-(hgt-2*pad)*v/mx;
  [['g','#4c7dff'],['r','#f5a524'],['n','#2fe3ee']].forEach(([key,col])=>{
    c.beginPath(); let pen=false; S.forEach((p,i)=>{ const v=p[key]; if(v<0){ pen=false; return; } if(!pen){ c.moveTo(X(i),Y(v)); pen=true; } else c.lineTo(X(i),Y(v)); });
    c.strokeStyle=col; c.lineWidth=key==='g'?2.4:1.6; c.lineJoin='round'; c.globalAlpha=key==='g'?1:.75; c.stroke(); c.globalAlpha=1; });
  S.forEach((p,i)=>{ if(gmMain(p)<0){ c.fillStyle='rgba(255,90,90,.35)'; c.fillRect(X(i)-2,0,4,hgt); } });
}
function gmPaint(){
  const U=gm.ui; if(!U||!U.big.isConnected) return;
  const S=gm.samples, last=S[S.length-1]; if(!last) return;
  const m=gmMain(last); U.big.textContent=m>=0?String(m):'หาย'; U.big.style.color=gmColor(m);
  const vals=S.map(gmMain), ok=vals.filter(v=>v>=0), avg=ok.length?Math.round(ok.reduce((a,b)=>a+b,0)/ok.length):0, mx=ok.length?Math.max(...ok):0, lost=Math.round(100*(vals.length-ok.length)/vals.length);
  const jit=ok.length>1?Math.round(ok.slice(-20).reduce((a,v,i,arr)=>i?a+Math.abs(v-arr[i-1]):0,0)/(Math.min(ok.length,20)-1)):0;
  U.stats.textContent='เฉลี่ย '+avg+' ms · สูงสุด '+mx+' ms · แกว่ง ~'+jit+' ms · แพ็กเก็ตหาย '+lost+'%'+(last.g===-2?'':'');
  U.src.textContent=(last.g===-2?'วัดไปที่อินเทอร์เน็ต (เกมนี้ไม่เปิดเผยเซิร์ฟเวอร์ที่วัดได้)':'วัดไปที่เซิร์ฟเวอร์เกม '+last.lab)+' · เราท์เตอร์ '+(last.r>=0?last.r+' ms':'ไม่ตอบ')+' · อินเทอร์เน็ต '+(last.n>=0?last.n+' ms':'ไม่ตอบ');
  gmChart(U.cv);
  U.alerts.replaceChildren(...(gm.alerts.length?gm.alerts.slice(0,5).map(al=>h('div.note.'+(al.kind==='wifi'?'warn':'info'),{style:'margin:8px 0'},
    h('b',null,new Date(al.t).toLocaleTimeString()+' ปิงพุ่ง '+(al.lost>=2?'(หาย)':al.ms+' ms')),h('small',{style:'display:block'},al.diag),
    al.app?h('div.bar',{style:'margin-top:8px;gap:8px;flex-wrap:wrap'},
      al.fixed||gm.fixed.some(f=>f.app.key===al.app.key)?h('span.badge.ok',null,'ปรับ '+(al.app.disp||al.app.name)+' เป็นความสำคัญต่ำแล้ว'):[
        btn('ตั้ง '+(al.app.disp||al.app.name)+' เป็นความสำคัญต่ำ',()=>{ if(gmApply(al.app,{prio:'low'},'manual')){ al.fixed=true; toast('ปรับแล้ว'); gmPaint(); } },'small primary'),
        btn('จำกัดความเร็ว 500 KB/s',()=>{ if(gmApply(al.app,{dlOn:nt.mode==='div',dlKB:500,ulOn:true,ulKB:500},'manual')){ al.fixed=true; toast('จำกัดแล้ว'); gmPaint(); } },'small')]):null)):[h('p.sub',null,'ยังไม่มีปิงพุ่ง ถ้าเกิดขึ้นจะแจ้งเตือนที่นี่พร้อมบอกสาเหตุ')]));
  U.restore.style.display=gm.fixed.length?'':'none';
}
function gmLive(){
  const cv=h('canvas',{style:'width:100%;height:150px;display:block'}), big=h('div.big',{style:'font-size:44px;line-height:1;font-weight:700;min-width:96px'},'…'), stats=h('div.sub'), src=h('small',{style:'display:block;color:var(--muted)'}), alerts=h('div');
  const restore=btn('คืนค่าที่ปรับไว้ทั้งหมด',()=>gmRestore(),'small'); restore.style.display='none';
  const auto=h('label.ntlbl',null,h('input.switch',{type:'checkbox',checked:gm.auto,onchange:e=>{ gm.auto=e.target.checked; gm.gameSet=false; toast(gm.auto?'เปิดโหมดอัตโนมัติ: เกมได้ความสำคัญสูง และแอปที่แย่งเน็ตจะถูกลดเมื่อปิงพุ่ง':'ปิดโหมดอัตโนมัติ'); }}),'โหมดอัตโนมัติ (เกมความสำคัญสูง และลดแอปที่แย่งเน็ตเมื่อปิงพุ่ง)');
  gm.ui={cv,big,stats,src,alerts,restore};
  const box=h('div.panel.good',null,
    h('div.bar',null,h('b.grow',null,'ติดตามปิงสด: '+gm.name),btn('หยุดติดตาม',gmStop,'small','undo')),
    h('div.bar',{style:'gap:16px;align-items:flex-end;margin-top:8px'},h('div',null,big,h('small',{style:'color:var(--muted)'},'ms')),h('div.grow',null,stats,src)),
    cv,h('div.bar',{style:'gap:14px;font-size:12px;color:var(--muted);margin-top:4px'},h('span',null,'■ เกม/เซิร์ฟเวอร์'),h('span',{style:'color:#f5a524'},'■ เราท์เตอร์'),h('span',{style:'color:#2fe3ee'},'■ อินเทอร์เน็ต')),
    h('div',{style:'margin-top:8px'},auto),alerts,h('div.bar',{style:'margin-top:6px'},restore));
  setTimeout(gmPaint,0); return box;
}
function gmHistView(){
  if(!gm.hist&&!gm.histReq){ gm.histReq=true; run('gm_hist'); }
  const names=gm.hist?Object.keys(gm.hist).filter(k=>(gm.hist[k]||[]).length):[];
  const body=names.length?names.map(n=>{
    const ss=(gm.hist[n]||[]).slice().reverse().slice(0,8);
    return h('div.panel',{style:'margin-top:8px'},h('b',null,n),h('div.nttable.sm',null,h('table',null,
      h('thead',null,h('tr',null,['เริ่มเมื่อ','นาน','เฉลี่ย (ms)','สูงสุด (ms)','หาย','พุ่ง'].map(t=>h('th',null,t)))),
      h('tbody',null,ss.map(x=>h('tr',null,h('td',null,new Date(x.t*1000).toLocaleString()),h('td',null,Math.max(1,Math.round(x.dur/60))+' นาที'),h('td.num',null,String(x.avg)),h('td.num',null,String(x.max)),h('td.num',null,x.n?Math.round(100*x.loss/x.n)+'%':'-'),h('td.num',null,String(x.spikes)))))))); }):[h('p.sub',null,gm.hist?'ยังไม่มีประวัติ เริ่มติดตามปิงสดสักครั้งแล้วจะเก็บไว้ที่นี่':'กำลังโหลด…')];
  return [h('div.bar',{style:'margin-top:16px'},h('h2.grow',null,'ประวัติปิงรายเกม'),btn('ล้างประวัติ',async()=>{ if(await confirmBox('ล้างประวัติปิงทั้งหมด','ลบประวัติปิงของทุกเกมในเครื่องนี้','ล้าง')) run('gm_hist_clear'); },'small')),...body];
}

function gameView(){
  const back=btn('กลับโหมดด่วน',()=>{state.page='quick';renderNav();render(true)},'small','undo');
  const why=unsupported('game_list');
  const list=state.games.length?h('div.list',null,state.games.map(g=>{
    const on=state.gpid===g.pid;
    return h('div.row',null,h('span.ico'+(g.n?'.ok':''),null,icon('game')),
      h('span.grow',null,h('b',null,g.name),h('small',null,g.title)),
      g.n?h('span.badge.ok',null,'เห็นเซิร์ฟเวอร์ '+g.n):h('span.badge.na',null,'ไม่เห็นเซิร์ฟเวอร์'),
      btn(on&&state.busy?'กำลังวัด…':'เช็คปิง',()=>run('game_ping',g.pid),'small'),btn('ติดตามสด',()=>gmStart(g),'small primary'));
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
    gm.on?gmLive():null,
    h('h2',null,'โปรแกรมที่เปิดอยู่'), list, result, gmHistView()];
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
  const iv=dropdown([['20','ตรวจสำรองทุก 20 วิ'],['30','ตรวจสำรองทุก 30 วิ'],['60','ตรวจสำรองทุก 60 วิ'],['120','ตรวจสำรองทุก 120 วิ']],state.wd.interval,v=>{state.wd.interval=v;store.set('wd.iv',v);if(state.wd.on){send({cmd:'wd_stop'});setTimeout(()=>send({cmd:'wd_start',a1:v}),400);}},'ความถี่ตรวจสำรอง');
  return h('div.panel'+(state.wd.on&&lab[1]==='ok'?'.good':''),null,
    h('div.bar',null,h('span.ico',null,icon('shield')),
      h('div',{style:'flex:1;min-width:200px'},h('b',null,'ต่อเน็ตให้อัตโนมัติเมื่อหลุด'),
        h('div.sub',{style:'font-size:13px'},'ไม่ได้วนถามถี่ๆ แต่ฟังเหตุการณ์เน็ตเปลี่ยนจาก Windows ตอบสนองทันทีที่หลุด (ต่อ Wi-Fi เดิม → ขอ IP ใหม่ → เปิดการ์ดใหม่) ส่วนความถี่ด้านล่างคือรอบตรวจสำรองเผื่อกรณีต่อเราท์เตอร์ได้แต่ออกเน็ตไม่ได้'),
        why&&h('span.why',null,'ไม่รองรับ: '+why)),
      state.wd.on&&h('span.pill.'+lab[1],null,h('i'),state.wd.msg||lab[0]),iv,sw),
    h('small',{style:'display:block;color:var(--muted);margin-top:8px'},'โปรแกรมต้องเปิดค้างไว้ (ย่อหน้าต่างได้) ระบบจะทำงานเฉพาะตอนเปิดโปรแกรม ใช้แรมน้อยลงเพราะไม่ต้องตื่นมาเช็กถี่ๆ'));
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
      btn('ล้างประวัติ',async()=>{if(await confirmBox('ล้างประวัติคุณภาพเน็ต','ลบข้อมูลคุณภาพเน็ตที่บันทึกไว้ทั้งหมดในเครื่องนี้ กู้คืนไม่ได้','ล้างประวัติ')){run('hist_clear');run('hist_load',state.histHours)}},'small danger','trash')),
    h('div.panel.'+verdict[0],null,h('b',null,verdict[1])),
    h('div.stats',null,stat('ออนไลน์',up+'%',S.n+' ตัวอย่าง',up>=99?'ok':up>=95?'warn':'bad'),stat('ปิงเฉลี่ย',S.avg+' ms',''),stat('ปิงช่วงแย่ (95%)',S.p95+' ms','สูงสุด '+S.max,S.p95>100?'warn':''),stat('สัญญาณเฉลี่ย',S.sig>=0?S.sig+'%':'–','',S.sig>=0&&S.sig<50?'warn':'')),
    h('h2',null,'ปิง (ms)'),h('div.panel',null,lineChart([{pts:H.map(x=>nz(x.gw)),color:'#35d0e0'},{pts:H.map(x=>nz(x.net)),color:'#6c9bff'}],{bad:dropIdx,xlabels:xl,label:'กราฟปิง'}),
      h('div.bar',{style:'margin-top:8px;font-size:13px'},h('span.pill',null,h('i',{style:'background:#35d0e0'}),'ไปเราท์เตอร์'),h('span.pill',null,h('i',{style:'background:#6c9bff'}),'ไปอินเทอร์เน็ต'),dropIdx.length?h('span.pill.bad',null,h('i'),'แท่งแดง = ออกเน็ตไม่ได้'):null)),
    S.sig>=0?h('h2',null,'ความแรงสัญญาณ (%)'):null,S.sig>=0?h('div.panel',null,lineChart([{pts:H.map(x=>nz(x.sig)),color:'#43d69a'}],{max:100,xlabels:xl,h:150,label:'กราฟสัญญาณ'})):null,
    h('div.note.info',null,'ถ้าปิงไปเราท์เตอร์สูงหรือสัญญาณต่ำเป็นช่วงๆ ปัญหาอยู่ที่ Wi-Fi (ลองย่าน 5GHz หรือขยับเข้าใกล้เราท์เตอร์) แต่ถ้าปิงไปเราท์เตอร์ปกติและปิงไปอินเทอร์เน็ตสูงหรือหลุด ปัญหาอยู่ที่ผู้ให้บริการอินเทอร์เน็ต')];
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

const vpnOpt=(k,d)=>store.get('vpn.'+k,d)==='1';
const waitIdle=()=>new Promise(r=>{ const t=setInterval(()=>{ if(!state.busy&&!state.queue.length){ clearInterval(t); r(); } },300); });
const readAs=(f,mode)=>new Promise(res=>{
  if(f&&f.__native){ res(mode==='b64'?('data:;base64,'+(f.b64||'')):(f.text!=null?f.text:null)); return; }
  const rd=new FileReader(); rd.onload=()=>res(rd.result); rd.onerror=()=>res(null); mode==='b64'?rd.readAsDataURL(f):rd.readAsText(f);
});
// แทนที่บรรทัดอ้างไฟล์ภายนอก (ca/cert/key/tls-auth ...) ด้วยเนื้อไฟล์ฝังในไฟล์เดียว
function inlineExternals(txt,att){
  const missing=[], out=[];
  const re=/^\s*(ca|cert|key|dh|crl-verify|extra-certs|tls-auth|tls-crypt|tls-crypt-v2|secret|pkcs12)\s+(?:"([^"]+)"|'([^']+)'|(\S+))(?:\s+([01]))?\s*$/i;
  let inBlock=false;
  for(const raw of txt.split(/\r?\n/)){
    const t=raw.trim();
    if(inBlock){ out.push(raw); if(/^<\/[a-z0-9-]+>$/i.test(t)) inBlock=false; continue; }
    if(/^<[a-z0-9-]+>$/i.test(t)){ inBlock=true; out.push(raw); continue; }
    const m=raw.match(re);
    if(!m){ out.push(raw); continue; }
    const tag=m[1].toLowerCase(), file=(m[2]||m[3]||m[4]), base=file.split(/[\\/]/).pop();
    const d=att[base.toLowerCase()];
    if(!d){ missing.push(base); out.push(raw); continue; }
    out.push('<'+tag+'>',String(d).trim(),'</'+tag+'>');
    if(tag==='tls-auth'&&m[5]!==undefined) out.push('key-direction '+m[5]);
  }
  return {text:out.join('\n'),missing:[...new Set(missing)]};
}
async function importOvpn(files){
  const ov=files.filter(f=>/\.ovpn$/i.test(f.name)), others=files.filter(f=>!/\.ovpn$/i.test(f.name));
  if(!ov.length){ toast('ไม่พบไฟล์ .ovpn ที่เลือก','bad'); return; }
  const att={};
  for(const f of others){
    if(f.size>65536){ toast(f.name+' ใหญ่เกินไป (ไม่ใช่ใบรับรอง/คีย์?)','bad'); continue; }
    const key=f.name.toLowerCase();
    if(/\.(p12|pfx)$/i.test(f.name)){ const d=await readAs(f,'b64'); if(d) att[key]=String(d).split(',')[1]||''; }
    else { const d=await readAs(f,'text'); if(d!==null) att[key]=d; }
  }
  let okN=0;
  for(const f of ov){
    if(f.size>262144){ toast(f.name+' ใหญ่เกินไป','bad'); continue; }
    let text=await readAs(f,'text'); if(text===null) continue;
    const r=inlineExternals(text,att);
    if(r.missing.length){ toast(f.name+' ยังขาดไฟล์: '+r.missing.join(', ')+' เลือกไฟล์เหล่านี้ไปพร้อมกัน','bad'); continue; }
    if(r.text.length>262144){ toast(f.name+' ใหญ่เกินไปหลังรวมไฟล์','bad'); continue; }
    const name=f.name.replace(/\.ovpn$/i,'').replace(/[^A-Za-z0-9._ -]/g,'_').slice(0,40)||'vpn';
    send({cmd:'vpn_save',name,text:r.text}); okN++;
  }
  if(okN){ if(Object.keys(att).length) toast('นำเข้า '+okN+' โปรไฟล์ (รวมใบรับรอง/คีย์ให้แล้ว)'); setTimeout(vpnLoad,500); }
}
function vpnStop(){
  const v=state.vpn; v.want=''; v.retry=0; v.tried=new Set(); v.lastCreds=null; clearTimeout(v.retryTimer); v.retryTimer=0;
  send({cmd:'vpn_stop'}); v.st='idle'; v.pub=''; v.ip=''; v.msg='';
  if(vpnOpt('ks','0')||v.ks.st==='on') run('ks_off');
  renderNav(); render();
}
function vpnStartRaw(pf,c){
  const v=state.vpn;
  v.st='connecting'; v.msg='กำลังเริ่ม…'; v.name=pf.name; v.ip=''; v.pub=''; renderNav(); render();
  send({cmd:'vpn_start',name:pf.name,user:c.user||'',pass:c.pass||'',ks:vpnOpt('ks','0')?'1':'0',nodns:vpnOpt('nodns','0')?'1':'0',lan:vpnOpt('lan','1')?'1':'0'});
}
async function vpnConnect(pf,cands){
  const v=state.vpn; let c={};
  if(pf.auth){ c=/^VG-/.test(pf.name)?{user:'vpn',pass:'vpn'}:await askCreds(pf.name); if(!c) return; }
  clearTimeout(v.retryTimer); v.retryTimer=0;
  v.want=pf.name; v.retry=0; v.tried=new Set(); v.lastCreds=pf.auth?c:null; if(cands) v.cands=cands;
  vpnStartRaw(pf,c);
}
// หลุดแล้วต่อใหม่เอง: ลองโปรไฟล์เดิมสูงสุด 3 ครั้ง แล้วค่อยไปตัวถัดไปในรายการที่วัดปิงไว้
function vpnAutoRetry(){
  const v=state.vpn;
  if(!v.want||!vpnOpt('auto','1')||v.retryTimer||v.st==='autherr') return;
  if(/ไม่พบ OpenVPN|ภายนอก|ต้องใช้ชื่อผู้ใช้|ชื่อโปรไฟล์/.test(v.msg||'')) return;
  v.retry++;
  let pf=v.profiles.find(x=>x.name===v.want), wait=3000;
  if(v.retry>3){
    v.tried.add(v.want);
    const nx=vpnOpt('fb','1')?(v.cands||[]).find(n=>!v.tried.has(n)):null;
    pf=nx?v.profiles.find(x=>x.name===nx):null;
    if(!pf){ v.want=''; v.st='error'; v.msg='ต่อ VPN ไม่สำเร็จหลังลองหลายครั้ง'; toast('ต่อ VPN ไม่สำเร็จหลังลองหลายครั้ง','bad'); renderNav(); if(state.page==='vpn') render(); return; }
    v.want=pf.name; v.retry=1; v.lastCreds=/^VG-/.test(pf.name)&&pf.auth?{user:'vpn',pass:'vpn'}:null;
    if(pf.auth&&!v.lastCreds){ v.want=''; return; }
    toast('เปลี่ยนไปลอง '+pf.name);
  }
  if(!pf){ v.want=''; return; }
  const c=v.lastCreds||{};
  if(pf.auth&&!c.user){ v.want=''; return; }
  v.st='connecting'; v.msg='หลุด กำลังต่อใหม่ (ครั้งที่ '+v.retry+')…'; renderNav(); if(state.page==='vpn') render();
  v.retryTimer=setTimeout(()=>{ v.retryTimer=0; if(v.want) vpnStartRaw(pf,c); },wait);
}
async function vpnFastest(){
  const v=state.vpn; if(v.fastBusy) return;
  const score=n=>{ const ip=n.slice(6); const g=v.vg.list.find(x=>x.ip===ip); return /^VG-/.test(n)&&g?g.score:0; };
  let list=vpnSorted().filter(p=>!p.ext.length&&(!p.auth||/^VG-/.test(p.name))).sort((x,y)=>score(y.name)-score(x.name)).slice(0,25);
  if(!list.length){ toast('ไม่มีโปรไฟล์ที่ต่อได้โดยไม่ต้องใส่รหัสผ่าน','bad'); return; }
  v.fastBusy=true; render(); toast('กำลังวัดปิง '+list.length+' เซิร์ฟเวอร์ ใช้เวลาประมาณ 1-2 นาที…');
  list.forEach(p=>{ delete v.ping[p.name]; });
  run('vpn_ping',list.map(p=>p.name).join(','));
  await waitIdle();
  const ok=list.filter(p=>v.ping[p.name]&&v.ping[p.name].ms>=0).sort((x,y)=>v.ping[x.name].ms-v.ping[y.name].ms);
  v.fastBusy=false;
  if(!ok.length){ toast('ไม่มีเซิร์ฟเวอร์ไหนตอบปิง ลองเลือกเองหรือโหลด VPN Gate ใหม่','bad'); render(); return; }
  toast('เร็วสุด: '+ok[0].name+' ('+v.ping[ok[0].name].ms+' ms)');
  vpnConnect(ok[0],ok.map(p=>p.name));
}
async function vgAdd(ips,connectIp){
  const v=state.vpn; if(!ips.length) return;
  const byIp={}; v.vg.list.forEach(x=>{byIp[x.ip]=x;});
  run('vg_add',ips.join(',')); vpnLoad(); await waitIdle();
  ips.forEach(i=>v.vg.added.add(i));
  toast('เพิ่ม '+ips.length+' โปรไฟล์แล้ว');
  if(connectIp){ const g=byIp[connectIp]; const pf=g&&v.profiles.find(x=>x.name==='VG-'+g.cc+'-'+connectIp); if(pf) vpnConnect(pf); else toast('ไม่พบโปรไฟล์ที่เพิ่ม','bad'); }
  if(state.page==='vpn') render();
}
function vpnHero(){
  const v=state.vpn, live=v.st==='connecting'||v.st==='connected';
  const stTxt={idle:'ยังไม่ได้เชื่อมต่อ',connecting:'กำลังเชื่อมต่อ…',connected:'เชื่อมต่อ VPN แล้ว',autherr:'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง',ended:'VPN ถูกตัดการเชื่อมต่อ',error:'เชื่อมต่อไม่ได้'}[v.st]||v.st;
  const ks=v.ks.st==='on';
  return [h('div.hero',null,radar(v.st==='connected'?'check':'shield'),h('div.grow',null,h('h1',null,stTxt),
    h('p.sub',null,v.st==='connected'?(v.name+(v.ip?' · IP ใน VPN '+v.ip:'')+(v.pub?' · IP ออกเน็ต '+v.pub:'')):(v.msg||'เลือกโปรไฟล์ด้านล่างแล้วกดเชื่อมต่อ')),
    h('div.bar',{style:'margin-top:14px'},
      live||v.want?btn('ตัดการเชื่อมต่อ',vpnStop,'danger','x'):btn(v.fastBusy?'กำลังวัดปิง…':'ต่อเซิร์ฟเวอร์ที่เร็วที่สุด',vpnFastest,'primary','bolt'),
      live||v.want?null:h('span',{style:'font-size:12px;color:var(--muted)'},'ทดสอบสูงสุด 25 ตัวตามประเทศที่เลือก แล้วต่อตัวที่ปิงต่ำสุด')))),
    ks?h('div.note.warn',null,h('div',null,'🛡 Kill switch ทำงานอยู่: ถ้า VPN หลุด เน็ตทั้งเครื่องจะถูกตัดจนกว่าจะต่อกลับ'),h('div.bar',{style:'margin-top:8px'},btn('คืนเน็ตทันที (ปิด Kill switch)',()=>{ vpnStop(); },'small','shield'))):null];
}
function vgView(){
  const v=state.vpn, g=v.vg;
  const cnt={}; g.list.forEach(x=>{ cnt[x.cc]=cnt[x.cc]||{n:0,name:x.cn}; cnt[x.cc].n++; });
  const opts=[['','ทุกประเทศ ('+g.list.length+')'],...Object.keys(cnt).sort((x,y)=>cnt[x].name.localeCompare(cnt[y].name)).map(k=>[k,cnt[k].name+' ('+cnt[k].n+')',FLAGS[k.toLowerCase()]])];
  if(g.cf&&!cnt[g.cf]) g.cf='';
  const key={score:x=>-x.score,speed:x=>-x.mbps,ping:x=>x.ping||1e9,sess:x=>x.ses}[g.sort];
  const shown=g.list.filter(x=>!g.cf||x.cc===g.cf).sort((x,y)=>key(x)-key(y));
  const rows=shown.slice(0,60).map(x=>{
    const have=g.added.has(x.ip)||v.profiles.some(p=>p.name==='VG-'+x.cc+'-'+x.ip);
    return h('div.row',null,h('span.ico',null,icon('globe')),
      h('span.grow',null,h('b',{style:'display:flex;align-items:center;gap:7px'},flagImg(x.cc,'flagic'),x.cn+' ('+x.cc+') · '+x.ip),h('small',null,x.mbps+' Mbps · ปิง '+(x.ping||'?')+' ms · ผู้ใช้ตอนนี้ '+x.ses+' · เปิดมา '+x.days+' วัน'+(x.log?' · log: '+x.log:''))),
      have?h('span.badge.ok',null,'เพิ่มแล้ว'):btn('เพิ่ม',()=>vgAdd([x.ip]),'small','plus'),
      btn(have?'เชื่อมต่อ':'เพิ่มและเชื่อมต่อ',()=>{ const pf=v.profiles.find(p=>p.name==='VG-'+x.cc+'-'+x.ip); if(pf) vpnConnect(pf); else vgAdd([x.ip],x.ip); },'small primary','shield'));
  });
  const meta=g.meta;
  return [h('div.note.warn',null,'VPN Gate เป็นเซิร์ฟเวอร์อาสาสมัครของมหาวิทยาลัยสึคุบะ (ญี่ปุ่น) ใช้ฟรี แต่เจ้าของเซิร์ฟเวอร์แต่ละเครื่องอาจเห็นข้อมูลที่ไม่ได้เข้ารหัสของคุณ จึงไม่ควรใช้ล็อกอินธนาคารหรือรหัสผ่านสำคัญ ความเร็วและเสถียรภาพไม่แน่นอน'),
    h('div.bar',{style:'margin:14px 0 8px'},btn(g.loading?'กำลังโหลด…':(g.list.length?'โหลดรายชื่อใหม่':'โหลดรายชื่อเซิร์ฟเวอร์'),()=>{ g.loading=true; g.fresh=true; run('vg_fetch'); render(); },'primary','refresh'),
      g.list.length?btn('เพิ่ม 10 ตัวแรกที่แสดง',()=>vgAdd(shown.filter(x=>!g.added.has(x.ip)).slice(0,10).map(x=>x.ip)),'small','plus'):null,
      meta?h('span',{style:'font-size:12px;color:var(--muted)'},meta.src==='cache'?'รายชื่อที่เก็บไว้เมื่อ '+meta.age+' (ต่อ VPN Gate ไม่ได้ตอนนี้)':'โหลดสดจาก vpngate.net · '+meta.n+' เซิร์ฟเวอร์'):null),
    g.list.length?h('div.bar',{style:'justify-content:flex-end;margin:6px 0 10px'},
      dropdown(opts,g.cf,x=>{g.cf=x;render()},'ประเทศ'),
      dropdown([['score','คะแนนสูงสุดก่อน'],['speed','เร็วสุดก่อน'],['ping','ปิงน้อยสุดก่อน'],['sess','คนใช้น้อยสุดก่อน']],g.sort,x=>{g.sort=x;render()},'เรียงลำดับ')):null,
    h('div.list',null,rows.length?rows:[h('div.empty',null,g.loading?'กำลังโหลดรายชื่อ…':'กด "โหลดรายชื่อเซิร์ฟเวอร์" เพื่อดึงรายชื่อจาก VPN Gate')]),
    shown.length>60?h('div.note.info',null,'แสดง 60 จาก '+shown.length+' รายการ เลือกประเทศเพื่อกรองเพิ่ม'):null,
    h('div.note.info',null,'ปิงที่แสดงวัดจากฝั่ง VPN Gate ไม่ใช่จากเครื่องคุณ หลังเพิ่มแล้วใช้ปุ่ม "ต่อเซิร์ฟเวอร์ที่เร็วที่สุด" เพื่อวัดจากเครื่องคุณจริง')];
}
function secView(){
  const v=state.vpn;
  const sw=(k,d,onChange)=>{ const i=h('input.switch',{type:'checkbox',checked:vpnOpt(k,d),'aria-label':k,onchange:async()=>{ if(onChange&&i.checked&&!await onChange()){ i.checked=false; return; } store.set('vpn.'+k,i.checked?'1':'0'); render(); }}); return i; };
  const row=(ic,t,sub,ctl)=>h('div.row',null,h('span.ico',null,icon(ic)),h('span.grow',null,h('b',null,t),h('small',null,sub)),ctl);
  const L=v.leak, lk=L&&({ok:['ok','ไม่พบการรั่ว'],leak:['bad','DNS รั่ว'],maybe:['warn','อาจรั่ว'],unknown:['na','ตรวจไม่ได้']}[L.st]);
  return [
    v.ks.st==='on'?h('div.note.warn',null,'Kill switch ทำงานอยู่ตอนนี้ ถ้าเน็ตหายผิดปกติ กดปุ่ม "คืนเน็ตทันที" ด้านล่าง'):null,
    h('h2',null,'ตัวเลือกความปลอดภัย'),
    h('div.list',null,
      row('shield','Kill switch (ตัดเน็ตเมื่อ VPN หลุด)','ใช้ Windows Firewall บล็อกการออกเน็ตทั้งเครื่อง ยกเว้นผ่านอุโมงค์ VPN จึงไม่มีข้อมูลหลุดออกทาง IP จริง มีผลตอนเชื่อมต่อครั้งถัดไป',
        sw('ks','0',()=>confirmBox('เปิด Kill switch','ตอนเชื่อมต่อ VPN สำเร็จ โปรแกรมจะตั้งค่า Windows Firewall ให้บล็อกการออกเน็ตทุกอย่างที่ไม่ผ่านอุโมงค์ VPN และคืนค่าให้เองเมื่อกดตัดการเชื่อมต่อหรือปิดโปรแกรม ถ้าเน็ตหายผิดปกติใช้ปุ่ม "คืนเน็ตทันที" ในหน้านี้','เปิดใช้'))),
      row('plug','อนุญาตเครือข่ายในบ้านขณะใช้ Kill switch','ให้ใช้เครื่องพิมพ์ NAS หรือเปิดหน้าเราท์เตอร์ได้ (การถาม DNS ไปที่เราท์เตอร์ยังถูกบล็อกอยู่)',sw('lan','1')),
      row('globe','กัน DNS รั่ว (block-outside-dns)','สั่ง OpenVPN บล็อกการถาม DNS นอกอุโมงค์ ถ้าเชื่อมต่อไม่ได้หลังเปิดข้อนี้ ให้ปิดข้อนี้',sw('nodns','0')),
      row('refresh','ต่อใหม่อัตโนมัติเมื่อหลุด','ลองโปรไฟล์เดิม 3 ครั้ง (โปรไฟล์ที่ต้องใช้รหัสผ่านใช้รหัสที่กรอกไว้ในหน้าต่างนี้เท่านั้น ไม่บันทึกลงดิสก์)',sw('auto','1')),
      row('bolt','ถ้าต่อตัวเดิมไม่ได้ ให้ลองตัวถัดไปที่ปิงต่ำ','ใช้รายชื่อจากการกด "ต่อเซิร์ฟเวอร์ที่เร็วที่สุด" ล่าสุด',sw('fb','1'))),
    h('h2',null,'ตรวจ DNS รั่ว'),
    h('div.panel',null,h('div.bar',null,btn('ตรวจ DNS รั่วตอนนี้',()=>{ if(v.st!=='connected'){ toast('ต้องเชื่อมต่อ VPN ก่อน','bad'); return; } v.leak=null; run('vpn_dnsleak'); render(); },'primary','pulse'),
      btn('คืนเน็ตทันที (ปิด Kill switch)',async()=>{ run('ks_off'); toast('กำลังคืนค่าไฟร์วอลล์…'); },'small','shield')),
      L?h('div',{style:'margin-top:14px'},h('span.badge.'+lk[0],null,lk[1]),h('div',{style:'margin-top:8px;font-size:13px'},L.why),
        h('div',{style:'margin-top:6px;font-size:12px;color:var(--muted)'},'DNS ที่ตอบ: '+L.rip+(L.rcc?' ('+L.rcc+')':'')+(L.risp?' · '+L.risp:'')+(L.ecc?' | ออกเน็ตที่: '+L.ecc+(L.eisp?' · '+L.eisp:''):''))):null),
    h('div.note.info',null,'วิธีตรวจ: ถามชื่อพิเศษ (whoami.akamai.net) เพื่อดูว่า DNS ตัวไหนมาถามแทนคุณ แล้วเทียบกับผู้ให้บริการเน็ตเดิมที่จดไว้ก่อนเชื่อมต่อ (เก็บเฉพาะชื่อผู้ให้บริการ ไม่เก็บ IP) ถ้ารั่ว ลองเปิด "กัน DNS รั่ว" ด้านบน'),
    h('div.note.info',null,'ถ้าโปรแกรมดับตอน Kill switch ทำงานแล้วเน็ตหาย: เปิดโปรแกรมใหม่ มันจะคืนค่าให้เอง หรือรันใน PowerShell (Run as administrator): Get-NetFirewallRule -Group WBP-KillSwitch | Remove-NetFirewallRule; Set-NetFirewallProfile -All -DefaultOutboundAction Allow')];
}
function vpnView(){
  const v=state.vpn;
  const tab=(id,label)=>h('button'+(v.tab===id?'.on':''),{onclick:()=>{ v.tab=id; if(id==='vg'&&!v.vg.list.length&&!v.vg.loading){ v.vg.loading=true; v.vg.fresh=true; run('vg_fetch'); } if(id==='sec') run('ks_status'); render(); }},label);
  return [...vpnHero(),h('div.seg',{style:'margin:16px 0'},tab('mine','โปรไฟล์ของฉัน'),tab('vg','VPN Gate (ฟรี)'),tab('sec','ความปลอดภัย')),
    ...(v.tab==='vg'?vgView():v.tab==='sec'?secView():vpnMine())];
}
function vpnMine(){
  const v=state.vpn, e=v.env, live=v.st==='connecting'||v.st==='connected';
  const pickVpnFiles=()=>{ toast('กำลังเปิดหน้าต่างเลือกไฟล์…'); send({cmd:'pick_vpn'}); };
  const envCard=!e?null:!e.path?h('div.note.warn',null,h('div',null,'ต้องมี OpenVPN Community ก่อนจึงจะเชื่อมต่อ VPN ได้'),h('div.bar',{style:'margin:10px 0'},btn('ติดตั้ง OpenVPN ที่มากับโปรแกรม',()=>send({cmd:'vpn_install'}),'primary','download')),(e.conn?'พบแอป OpenVPN Connect แต่ใช้ควบคุมจากแอปนี้ไม่ได้ เพราะไม่มีตัวเชื่อมต่อ (openvpn.exe) ให้เรียก ':'ไม่พบ OpenVPN ในเครื่อง ')+'ให้ติดตั้ง "OpenVPN Community" เพิ่ม (openvpn.net/community-downloads) ติดตั้งคู่กับ Connect ได้ ไม่ต้องถอนของเดิม แล้วกด "ตรวจ OpenVPN ใหม่"'):
    h('div.note.info',null,'พบ '+(e.ver||'OpenVPN')+' ที่ '+e.path);
  const cnt={}; v.profiles.forEach(x=>{const g=v.geo[x.name]; if(g&&g.cc){ cnt[g.cc]=cnt[g.cc]||{n:0,name:g.country}; cnt[g.cc].n++; }});
  const countryOpts=[['','ทุกประเทศ ('+v.profiles.length+')'],...Object.keys(cnt).sort((a,b)=>cnt[a].name.localeCompare(cnt[b].name)).map(k=>[k,cnt[k].name+' ('+cnt[k].n+')',FLAGS[k.toLowerCase()]])];
  if(v.cf&&!cnt[v.cf]) v.cf='';
  const rows=vpnSorted().map(pf=>{
    const bad=pf.ext.length>0, badges=[];
    if(pf.auth) badges.push(h('span.badge',null,'ใช้รหัสผ่าน'));
    if(pf.blocked.length) badges.push(h('span.badge.na',{title:pf.blocked.join(', ')},'ตัดคำสั่งอันตราย '+pf.blocked.length));
    if(bad) badges.push(h('span.badge.na',{title:pf.ext.join(', ')},'อ้างไฟล์ภายนอก'));
    const act=v.st!=='idle'&&v.name===pf.name&&live;
    const geo=v.geo[pf.name];
    return h('div.row'+(bad?'.off':''),null,h('span.ico',null,icon('shield')),
      h('span.grow',null,h('b',{style:'display:flex;align-items:center;gap:7px'},flagImg(geo&&geo.cc,'flagic'),pf.name+(geo&&geo.country?'  ·  '+geo.country+(geo.cc?' ('+geo.cc+')':''):'')),h('small',null,(pf.remote||'ไม่พบที่อยู่เซิร์ฟเวอร์')+(bad?' · ใช้ไม่ได้: ต้องฝังใบรับรองในไฟล์เดียว':'')),badges.length?h('div.bar',{style:'margin-top:6px'},badges):null),
      pingBadge(v.ping[pf.name]),
      btn('ปิง',()=>run('vpn_ping',pf.name),'small','pulse'),
      act?h('span.badge.ok',null,v.st==='connected'?'เชื่อมอยู่':'กำลังต่อ'):btn('เชื่อมต่อ',()=>vpnConnect(pf),'small primary','shield'),
      btn('ลบ',async()=>{ if(await confirmBox('ลบโปรไฟล์','ลบ '+pf.name+' ออกจากแอป (ไฟล์ต้นฉบับของคุณไม่ถูกลบ)')){ if(act) send({cmd:'vpn_stop'}); state.vpnFresh=true; run('vpn_del',pf.name); } },'small','trash'));
  });
  return [envCard,
    h('div.bar',{style:'margin:16px 0 8px'},btn('นำเข้าไฟล์ .ovpn',pickVpnFiles,'primary','plus'),h('span',{style:'font-size:12px;color:var(--muted)'},'ถ้ามีไฟล์ .crt .key .pem .p12 แยก ให้เลือกไปพร้อมกัน (กด Ctrl ค้าง)'),btn('ตรวจ OpenVPN ใหม่',()=>run('vpn_env'),'','refresh')),
    h('div.bar',{style:'justify-content:space-between;margin:6px 0 10px'},h('h2',{style:'margin:0'},'โปรไฟล์ VPN'),
      h('div.bar',null,btn(v.cf?'วัดปิงเฉพาะ '+countryOpts.find(o=>o[0]===v.cf)[1].replace(/ \(\d+\)$/,''):'วัดปิงทั้งหมด',()=>run('vpn_ping',vpnSorted().map(x=>x.name).join(',')),'small primary','pulse'),
        countryOpts.length>1?dropdown(countryOpts,v.cf,x=>{v.cf=x;render()},'ประเทศ'):null,
        dropdown([['name','เรียงตามชื่อ'],['ping','ปิงน้อยสุดก่อน'],['country','จัดกลุ่มตามประเทศ']],v.sort,x=>{v.sort=x;render()},'เรียงโปรไฟล์'))),
    h('div.list',null,rows.length?rows:[h('div.empty',null,'ยังไม่มีโปรไฟล์ กด "นำเข้าไฟล์ .ovpn"')]),
    h('div.note.info',null,'โปรแกรมตัดคำสั่งที่สั่งรันโปรแกรมหรือสคริปต์ภายนอกออกจากไฟล์ .ovpn ก่อนเชื่อมต่อ ไม่บันทึกรหัสผ่าน และโปรไฟล์เก็บในเครื่องนี้เท่านั้น เมื่อเชื่อมต่อแล้วแอปจะเช็ก IP ออกเน็ตผ่านบริการ api.ipify.org การวัดปิงจะหาประเทศจาก IP ของเซิร์ฟเวอร์ผ่านบริการ ipwho.is (ส่งเฉพาะ IP เซิร์ฟเวอร์ ไม่ส่ง IP ของคุณ)')];
}

/* ---------- ความเร็วเน็ต ---------- */
const GR=140, GL=Math.PI*GR;
const gfrac=v=>Math.max(0,Math.min(1,Math.log10(1+Math.max(0,v))/Math.log10(1001)));
function speedPaint(){
  const R=state.spdRefs, s=state.spd;
  if(!R||!R.arc.isConnected){ if(state.page==='speed') render(); return; }
  const v=s.st==='run'&&(s.phase==='down'||s.phase==='up')?s.now:(s.st==='done'?s.down:0);
  R.arc.style.strokeDashoffset=String(GL*(1-gfrac(v)));
  R.num.textContent=s.st==='run'?(s.phase==='ping'||s.phase==='install'?'…':v.toFixed(v<10?1:0)):(s.st==='done'?String(s.down.toFixed(s.down<10?1:0)):'0');
  R.lab.textContent=s.st==='run'?({ping:'กำลังวัดปิง',down:'กำลังวัดดาวน์โหลด',up:'กำลังวัดอัปโหลด',install:'กำลังติดตั้ง Ookla CLI ให้อัตโนมัติ…'}[s.phase]||''):(s.st==='done'?'ดาวน์โหลด (Mbps)':s.st==='err'?'ไม่สำเร็จ':'พร้อมวัด');
  R.bar.style.width=(s.st==='run'?s.pc:0)+'%';
  const set=(k,t)=>{ if(R[k]) R[k].textContent=t; };
  set('tDown',s.down==null?'—':s.down.toFixed(1)); set('tUp',s.up==null?'—':s.up.toFixed(1)); set('tPing',s.ping==null?'—':s.ping+' ms'); set('tJit',s.jit==null?'—':s.jit+' ms');
  set('tLoad',s.loaded==null?'—':s.loaded<0?'วัดไม่ได้':s.loaded+' ms');
  if(s.st!=='run'&&R.shown!==s.st) { R.shown=s.st; render(); }
}
function gaugeSvg(){
  const cx=170, cy=172, R=GR;
  const pt=(f,r)=>{ const t=Math.PI*(1-f); return [cx+r*Math.cos(t), cy-r*Math.sin(t)]; };
  let lab='';
  [0,10,50,100,250,500,1000].forEach(v=>{ const [x,y]=pt(gfrac(v),R+16); lab+='<text x="'+x.toFixed(1)+'" y="'+(y+4).toFixed(1)+'" text-anchor="middle" font-size="10" fill="currentColor" opacity=".55">'+v+'</text>'; });
  return '<svg viewBox="0 0 340 196" width="100%" style="max-width:420px;display:block;margin:0 auto" aria-hidden="true"><defs><linearGradient id="gg" x1="0" x2="1"><stop offset="0" stop-color="#4c7dff"/><stop offset="1" stop-color="#35d0e0"/></linearGradient></defs>'+
    '<path d="M '+(cx-R)+' '+cy+' A '+R+' '+R+' 0 0 1 '+(cx+R)+' '+cy+'" fill="none" stroke="var(--meterbg)" stroke-width="16" stroke-linecap="round"/>'+
    '<path id="gArc" d="M '+(cx-R)+' '+cy+' A '+R+' '+R+' 0 0 1 '+(cx+R)+' '+cy+'" fill="none" stroke="url(#gg)" stroke-width="16" stroke-linecap="round" stroke-dasharray="'+GL.toFixed(1)+'" stroke-dashoffset="'+GL.toFixed(1)+'" style="transition:stroke-dashoffset .45s cubic-bezier(.2,.8,.2,1)"/>'+lab+'</svg>';
}
function verdicts(s){
  const ok=(t,good)=>h('span.badge.'+(good?'ok':'na'),null,(good?'✓ ':'✗ ')+t);
  const gameOk=s.ping<=50&&s.jit<=15&&(s.grade==='A'||s.grade==='B'||s.grade==='-');
  return h('div.bar',{style:'flex-wrap:wrap;gap:8px'},ok('ดูวิดีโอ 4K',s.down>=25),ok('ดูวิดีโอ HD',s.down>=8),ok('วิดีโอคอล',s.down>=5&&s.up>=3&&s.ping<150),ok('เล่นเกมออนไลน์',gameOk),ok('โหลดไฟล์ใหญ่เร็ว',s.down>=100));
}
const SPD_GROUPS=[
  ['สายมาตรฐาน','เช็กเร็ว เชื่อถือได้ทั่วไป',['speedtest','fast','google']],
  ['สายเจาะลึก','ดูเสถียรภาพ เล่นเกม สตรีมมิ่ง',['cf','waveform','testmy']],
  ['สายเทอร์มินัล / CLI','สำหรับมอนิเตอร์หรือใช้ในสคริปต์',['fastcli']]
];
const SPD_PROV={
  speedtest:{n:'Speedtest.net',t:'web',why:'Speedtest.net วัดในเบราว์เซอร์ของตัวเอง แอปนี้ฝังหน้าเว็บของเขาไม่ได้ (เว็บไม่อนุญาตให้ฝังในหน้าอื่น) และดึงผลมาใส่เกจไม่ได้ เพราะเบราว์เซอร์ไม่ให้เว็บหนึ่งอ่านผลของอีกเว็บ จึงเปิดในเบราว์เซอร์ให้แทน'},
  fast:{n:'Fast.com',t:'web',why:'Fast.com (Netflix) วัดความเร็วดาวน์โหลดเป็นหลัก และไม่อนุญาตให้ฝังหรืออ่านผลจากแอปอื่น จึงเปิดในเบราว์เซอร์ให้แทน กด "ข้อมูลเพิ่มเติม" บนเว็บเพื่อดูอัปโหลดและปิงตอนโหลด'},
  google:{n:'Google Speed Test',t:'web',why:'ผลวัดของ Google แสดงในหน้าค้นหา (ใช้เซิร์ฟเวอร์ M-Lab) แอปฝังหรืออ่านผลมาใส่เกจไม่ได้ จึงเปิดหน้านั้นในเบราว์เซอร์ให้แทน'},
  cf:{n:'Cloudflare',t:'app',why:'วัดในแอปโดยตรง ใช้ speed.cloudflare.com ถ้าเซิร์ฟเวอร์หลักปฏิเสธ (403) แอปจะสลับไปใช้เซิร์ฟเวอร์สำรองให้อัตโนมัติ มีปิงตอนเน็ตว่าง jitter และปิงตอนโหลดหนักครบ'},
  waveform:{n:'Waveform Bufferbloat',t:'web',why:'Waveform วัดความหน่วงตอนโหลดหนัก (bufferbloat) ในเบราว์เซอร์ของเขา ฝังหรืออ่านผลมาใส่เกจไม่ได้ จึงเปิดในเบราว์เซอร์ให้แทน (ในแอปมีเกรดความหน่วงขณะโหลดจากสาย Cloudflare ให้เทียบอยู่แล้ว)'},
  testmy:{n:'TestMy.net',t:'web',why:'TestMy.net วัดและบันทึกผลบนเว็บของเขา ฝังหรืออ่านผลมาใส่เกจไม่ได้ จึงเปิดในเบราว์เซอร์ให้แทน'},
  fastcli:{n:'fast-cli',t:'app',tool:1,cli:'npm install --global fast-cli',link:'fastcli',why:'fast-cli ใช้ระบบของ Fast.com (Netflix) วัดผ่าน Node.js แอปรันให้แล้วใส่ผลในเกจ มีปิงตอนโหลดหนักด้วย ถ้ายังไม่มีในเครื่อง กดปุ่ม "ติดตั้งเลย" แอปจะติดตั้ง Node.js และ fast-cli ให้ (โหลดข้อมูลรวมราว 200 MB ใช้เวลาหลายนาที) แล้ววัดต่อทันที'}
};
function copyText(t){ try{ navigator.clipboard.writeText(t).then(()=>toast('คัดลอกแล้ว'),()=>toast('คัดลอกไม่ได้ ลองเลือกข้อความแล้วกด Ctrl+C','warn')); }catch(e){ toast('คัดลอกไม่ได้ ลองเลือกข้อความแล้วกด Ctrl+C','warn'); } }
function providerPicker(){
  const s=state.spd, out=[];
  SPD_GROUPS.forEach(g=>{
    out.push(h('div',{style:'margin-bottom:12px'},h('div',{style:'font-weight:600'},g[0]),h('small',{style:'color:var(--muted)'},g[1]),
      h('div.bar',{style:'flex-wrap:wrap;gap:8px;margin-top:8px'},g[2].map(id=>btn(SPD_PROV[id].n+(SPD_PROV[id].t==='web'?' ↗':''),()=>{ if(s.st==='run') return; s.prov=id; s.unavail=''; s.unavailMsg=''; s.err=''; s.autoRun=false; if(s.st==='err'||s.st==='done') s.st='idle'; store.set('spd.prov',id); render(); },s.prov===id?'primary':'')))));
  });
  return h('div.panel',{style:'margin-bottom:16px'},h('h2',{style:'margin-top:0'},'เลือกสายวัด'),out);
}
const toolOf=id=>(SPD_PROV[id]||{}).tool;
const provArg=()=>{ const s=state.spd; return s.prov==='fastcli'?s.prov:'cf'; };
const startSpeed=()=>{ const s=state.spd; s.st='run'; s.phase='ping'; s.now=0; s.pc=0; s.down=s.up=s.ping=s.jit=s.loaded=null; s.grade=''; s.err=''; s.unavail=''; s.unavailMsg=''; s.server=''; render(); run('speed_test',s.mode,provArg()); };
const installTool=id=>{ const s=state.spd; const go=()=>{ s.autoRun=true; s.unavail=''; s.unavailMsg=''; run('tool_install',id); }; if(id==='fastcli'){ confirmBox('ติดตั้ง Node.js และ fast-cli','จะโหลดและติดตั้ง Node.js กับ fast-cli ให้ รวมราว 200 MB ใช้เวลาหลายนาที ต้องมีอินเทอร์เน็ต','ติดตั้งเลย').then(ok=>{ if(ok) go(); }); } else go(); };
function providerInfo(){
  const s=state.spd, P=SPD_PROV[s.prov]||SPD_PROV.cf;
  const kids=[h('div',null,P.why)];
  const hv=(s.have||{})[s.prov];
  const showCli=P.cli&&(P.t!=='app'||s.unavail===s.prov||hv===false);
  const needInst=!!P.tool&&(hv===false||s.unavail===s.prov);
  if(needInst){ kids.unshift(h('div',{style:'font-weight:600;margin-bottom:6px'},'ยังไม่ได้ติดตั้ง '+P.n+' ในเครื่องนี้')); }
  else if(s.unavail===s.prov) kids.unshift(h('div',{style:'font-weight:600;margin-bottom:6px'},'ยังรันในแอปไม่ได้: ไม่พบโปรแกรมนี้ในเครื่อง'));
  if(P.tool&&s.unavailMsg) kids.splice(1,0,h('div',{style:'margin-bottom:6px'},s.unavailMsg));
  if(needInst) kids.push(h('div.bar',{style:'margin-top:12px'},btn(s.unavailMsg?'ลองติดตั้งอีกครั้ง':'ติดตั้งเลย',()=>installTool(s.prov),'primary','download')));
  if(showCli) kids.push(h('div.row',{style:'margin-top:10px'},h('span.grow',null,h('code',{style:'user-select:all'},P.cli)),btn('คัดลอกคำสั่ง',()=>copyText(P.cli),'small')));
  if(P.t==='web') kids.push(h('div.bar',{style:'margin-top:10px'},btn('เปิด '+P.n+' ในเบราว์เซอร์',()=>send({cmd:'openext',id:s.prov}),'primary','globe')));
  else if(P.link) kids.push(h('div.bar',{style:'margin-top:10px'},btn('เปิดหน้าโปรแกรม',()=>send({cmd:'openext',id:P.link}),'','globe')));
  return h('div.note.info',{style:'margin-bottom:16px'},h('div',{style:'width:100%'},kids));
}
function speedView(){
  const s=state.spd, run_=s.st==='run';
  const wrap=h('div');
  wrap.innerHTML=gaugeSvg();
  const arc=wrap.querySelector('#gArc'); arc.removeAttribute('id');
  const num=h('div',{style:'font-size:56px;font-weight:800;line-height:1;letter-spacing:-1px'},'0');
  const lab=h('div',{style:'color:var(--muted);margin-top:4px'},'พร้อมวัด');
  const bar=h('div',{style:'height:100%;width:0;background:var(--grad);border-radius:6px;transition:width .35s var(--ease)'});
  const mk=()=>h('b',null,'—');
  const R={arc,num,lab,bar,tDown:mk(),tUp:mk(),tPing:mk(),tJit:mk(),tLoad:mk(),shown:s.st};
  state.spdRefs=R;
  const gwrap=h('div',{style:'position:relative;max-width:420px;margin:0 auto'},wrap,h('div',{style:'position:absolute;left:0;right:0;top:78px;text-align:center'},num,lab));
  const mode=dropdown([['normal','วัดปกติ (ราว 25 วินาที)'],['saver','ประหยัดข้อมูล (ราว 15 วินาที)']],s.mode,v=>{s.mode=v;store.set('spd.mode',v)},'โหมดวัด');
  const hero=h('div.panel',{style:'text-align:center;padding:26px 20px'},gwrap,
    h('div',{style:'height:6px;background:var(--meterbg);border-radius:6px;overflow:hidden;max-width:420px;margin:6px auto 16px'},bar),
    h('div.bar',{style:'justify-content:center;gap:12px'},btn(run_?'กำลังวัด…':(s.st==='done'?'วัดอีกครั้ง':'เริ่มวัดความเร็ว'),()=>{ if(run_) return; startSpeed(); },'primary','gauge'),mode),
    s.st==='err'?h('div.note.warn',{style:'margin-top:14px;text-align:left'},h('div',null,s.err),h('div.bar',{style:'margin-top:10px'},btn('ลองอีกครั้ง',()=>{ s.st='idle'; render(); },'small'),btn('เปิด Speedtest.net แทน',()=>send({cmd:'openext',id:'speedtest'}),'small','globe'))):null);
  const tile=(t,ref,u)=>h('div.tile',null,h('small',null,t),h('div',{style:'font-size:26px;font-weight:700'},ref,u?h('span',{style:'font-size:13px;color:var(--muted);margin-left:4px'},u):null));
  const P0=SPD_PROV[s.prov]||SPD_PROV.cf;
  s.have=s.have||{};
  if(P0.tool&&s.have[s.prov]==null&&!s.checking&&s.st!=='run'){ s.checking=true; const pid=s.prov; setTimeout(()=>run('tool_check',pid),0); }
  if(P0.t!=='app'||s.unavail===s.prov||(P0.tool&&s.have[s.prov]===false)){ setTimeout(()=>{ state.spdRefs=null; },0); return [providerPicker(),providerInfo()]; }
  const out=[providerPicker(),providerInfo(),hero,h('div.grid',{style:'margin-top:16px'},tile('ดาวน์โหลด',R.tDown,'Mbps'),tile('อัปโหลด',R.tUp,'Mbps'),tile('ปิง (ตอนเน็ตว่าง)',R.tPing),tile('jitter',R.tJit),tile('ปิงตอนโหลดหนัก',R.tLoad))];
  if(s.st==='done'){
    if(s.server) out.push(h('div',{style:'color:var(--muted);margin-top:8px'},'วัดผ่านเซิร์ฟเวอร์: '+s.server));
    const bloat=s.loaded>=0?s.loaded-s.ping:-1;
    out.push(h('h2',null,'เน็ตนี้ทำอะไรได้บ้าง'),h('div.panel',null,verdicts(s)));
    const gd={A:'ดีมาก',B:'ดี',C:'พอใช้',D:'แย่',F:'แย่มาก','-':''}[s.grade]||'';
    out.push(h('div.note.'+(s.grade==='C'||s.grade==='D'||s.grade==='F'?'warn':'info'),null,
      s.loaded>=0?('ตอนโหลดหนัก ปิงเพิ่มจาก '+s.ping+' เป็น '+s.loaded+' ms (+'+bloat+' ms) เกรดความหน่วงขณะโหลด: '+s.grade+' ('+gd+')'+(s.grade==='C'||s.grade==='D'||s.grade==='F'?' · ถ้ามีคนดูวิดีโอหรือโหลดไฟล์ เกมและวิดีโอคอลจะกระตุก ลองเปิด QoS/SQM ในเราท์เตอร์ หรือจำกัดความเร็วของโปรแกรมที่โหลดหนัก':'')):'วัดปิงตอนโหลดหนักไม่ได้ (เครือข่ายอาจบล็อก ICMP) จึงไม่มีเกรดความหน่วงขณะโหลด'));
  }
  out.push(h('div.note.info',null,'ใช้ข้อมูลประมาณหลายร้อย MB ต่อการวัดหนึ่งครั้งถ้าเน็ตเร็ว ถ้าใช้เน็ตมือถือหรือมีโควตา ให้เลือก "ประหยัดข้อมูล" ผลที่ได้ขึ้นกับเซิร์ฟเวอร์ speed.cloudflare.com และเครื่องของคุณ'));
  if(s.hist.length) out.push(h('h2',null,'ประวัติล่าสุด'),h('div.list',null,s.hist.slice().reverse().map(x=>h('div.row',null,h('span.ico',null,icon('gauge')),h('span.grow',null,h('b',null,x.d.toFixed(1)+' / '+x.u.toFixed(1)+' Mbps'),h('small',null,x.t+' · ปิง '+x.p+' ms · jitter '+x.j+' ms'))))));
  setTimeout(speedPaint,0);
  return out;
}

/* ---------- อุปกรณ์ในเครือข่าย ---------- */
function promptText(title,label,value){
  return new Promise(res=>{
    const i=h('input',{type:'text',value:value||'',maxlength:'30','aria-label':label,autocomplete:'off'});
    const done=v=>{ ov.classList.remove('on'); setTimeout(()=>ov.remove(),250); res(v); };
    const ok=btn('บันทึก',()=>done(i.value.trim()),'primary');
    i.addEventListener('keydown',e=>{ if(e.key==='Enter') ok.click(); if(e.key==='Escape') done(null); });
    const ov=h('div.prog',{role:'dialog','aria-label':title},h('div.card',{style:'text-align:left'},h('h3',null,title),h('p',{style:'color:var(--muted);font-size:13px;margin:0 0 12px'},label),
      h('div',{style:'margin-bottom:16px'},i),h('div.bar',{style:'justify-content:flex-end'},btn('ยกเลิก',()=>done(null)),ok)));
    document.body.append(ov); requestAnimationFrame(()=>{ ov.classList.add('on'); i.focus(); i.select(); });
  });
}
function devScan(){ const d=state.dev; d.scanning=true; d.fresh=true; d.err=''; render(); run('dev_scan'); }
function devicesView(){
  const d=state.dev, m=d.meta;
  const hero=h('div.hero',null,radar(d.scanning?'wifi':'check'),h('div.grow',null,h('h1',null,d.scanning?'กำลังสแกนเครือข่าย…':m?('พบ '+m.n+' อุปกรณ์'+(m.newN?' · ใหม่ '+m.newN+' เครื่อง':'')):'ยังไม่ได้สแกน'),
    h('p.sub',null,d.err||(m?('เครือข่าย '+m.my+' /'+m.pl+(m.first?' · ครั้งแรก: จดทุกเครื่องไว้เป็นเครื่องที่รู้จักแล้ว ครั้งต่อไปเครื่องที่ไม่เคยเห็นจะติดป้าย "ใหม่"':'')):'กดสแกนเพื่อดูว่ามีเครื่องไหนต่อเครือข่ายเดียวกับคุณอยู่')),
    h('div.bar',{style:'margin-top:14px'},btn(d.scanning?'กำลังสแกน…':'สแกนเครือข่าย',()=>{ if(!d.scanning) devScan(); },'primary','refresh'),
      d.list.length?btn('หาชื่อผู้ผลิต',async()=>{ if(await confirmBox('หาชื่อผู้ผลิต','จะส่งเฉพาะ 3 ไบต์แรกของ MAC แต่ละเครื่อง (เช่น AA:BB:CC) ไปที่ api.macvendors.com เพื่อถามชื่อผู้ผลิต ไม่ส่ง IP หรือชื่อเครื่อง ใช้เวลาประมาณ 1 วินาทีต่อเครื่อง','ค้นหา')){ d.vend=true; d.fresh=true; render(); run('dev_vendor'); } },'','globe'):null)));
  const devKind=x=>{
    if(x.me) return 'คอมพิวเตอร์เครื่องนี้';
    if(x.gw) return 'เราท์เตอร์ / โมเด็ม (ตัวกระจายสัญญาณ)';
    const t=((x.vendor||'')+' '+(x.host||'')+' '+(x.name||'')).toLowerCase();
    const T=[[/iphone|ipad|android|galaxy|redmi|xiaomi|oppo|vivo|huawei|oneplus|realme|pixel|phone/,'มือถือ / แท็บเล็ต'],[/apple/,'อุปกรณ์ Apple (iPhone / Mac / Apple TV)'],[/samsung/,'Samsung (มือถือ / ทีวี)'],[/tv|roku|chromecast|bravia|lg elec|hisense|tcl/,'สมาร์ททีวี / กล่องทีวี'],[/playstation|sony interactive|xbox|nintendo/,'เครื่องเล่นเกม'],[/espressif|tuya|shelly|sonoff|smart|iot|yeelight/,'อุปกรณ์สมาร์ทโฮม (IoT)'],[/hp inc|hewlett|canon|epson|brother|printer|xerox/,'ปริ้นเตอร์'],[/tp-link|d-link|netgear|asus|ubiquiti|zyxel|mikrotik|tenda|huawei tech|zte|true|ais|3bb|tot|nt /,'อุปกรณ์เครือข่าย (เราท์เตอร์ / Access Point)'],[/intel|dell|lenovo|micron|realtek|liteon|azurewave|msi|gigabyte|desktop|laptop|pc/,'คอมพิวเตอร์ / โน้ตบุ๊ก'],[/raspberry/,'Raspberry Pi'],[/amazon|echo|google|nest/,'ลำโพง/อุปกรณ์อัจฉริยะ']];
    for(const [re,l] of T) if(re.test(t)) return l;
    return x.rnd?'มือถือ (ปิดการแสดง MAC จริง)':'ยังไม่ทราบประเภท';
  };
  const ord=[...d.list].sort((a,b)=>(b.me-a.me)||(b.gw-a.gw)||0);
  const rows=ord.map(x=>{
    const kind=devKind(x);
    const title=x.name||(x.me?(x.host||'คอมพิวเตอร์ของคุณ'):'')||(x.gw?'เราท์เตอร์ของคุณ':'')||x.host||x.vendor||(x.rnd?'อุปกรณ์ (MAC สุ่ม)':'อุปกรณ์ไม่ทราบชื่อ');
    const badges=[]; if(x.me) badges.push(h('span.badge.ok',null,'เครื่องนี้')); if(x.gw) badges.push(h('span.badge',null,'เราท์เตอร์')); if(x.isNew) badges.push(h('span.badge.warn',null,'ใหม่')); if(x.rnd) badges.push(h('span.badge',{title:'มือถือที่เปิดโหมดที่อยู่ส่วนตัว (Private Wi-Fi address) จะสุ่ม MAC จึงหาผู้ผลิตไม่ได้'},'MAC สุ่ม'));
    return h('div.row'+(x.me?'.devme':''),null,h('span.ico',null,icon(x.gw?'wifi':x.me?'gauge':'apps')),
      h('span.grow',null,h('b',null,title),h('small',null,kind),h('small',null,'IP '+x.ip+' · MAC '+x.mac+(x.vendor?' · ผู้ผลิต '+x.vendor:'')+(x.host&&x.host!==title?' · ชื่อบนเครือข่าย '+x.host:''))),
      ...badges,btn('ตั้งชื่อ',async()=>{ const v=await promptText('ตั้งชื่อเครื่อง','ชื่อเล่นของ '+x.ip+' เช่น มือถือพี่ หรือ ทีวีห้องนั่งเล่น (เว้นว่างเพื่อลบชื่อ)',x.name); if(v===null) return; d.fresh=true; run('dev_name',x.mac,v); },'small','edit'));
  });
  return [hero,h('h2',null,'อุปกรณ์ที่พบ ('+d.list.length+')'),h('div.list',null,rows.length?rows:[h('div.empty',null,d.scanning?'กำลังสแกน…':'ยังไม่มีข้อมูล กด "สแกนเครือข่าย"')]),
    h('div.note.info',null,'โปรแกรมใช้การ ping และตาราง ARP เท่านั้น ไม่สแกนพอร์ตและไม่ดักข้อมูลของใคร เห็นเฉพาะเครื่องที่อยู่ซับเน็ตเดียวกัน (สูงสุด /24) และอุปกรณ์ที่หลับอยู่หรือปิดการตอบกลับอาจไม่ขึ้น ถ้าพบเครื่องที่ไม่รู้จัก ลองเปลี่ยนรหัส Wi-Fi ที่เราท์เตอร์')];
}
function lanView(){
  const a=state.ladp.lan||{}, has=a.name&&a.status!=='none', onLan=state.link.kind==='lan';
  const hero=h('div.hero',null,radar(has&&a.status==='Up'?'check':'wifi'),
    h('div.grow',null,h('h1',null,has?(a.status==='Up'?'สาย LAN เชื่อมต่ออยู่':'สาย LAN ไม่เชื่อมต่อ'):'ไม่พบการ์ด LAN'),
      h('p.sub',null,has?a.desc+(a.status==='Up'?' · '+(a.speed||'')+(a.duplex==='False'?' · Half Duplex':''):''):'เครื่องนี้ไม่มีการ์ด LAN หรือไดรเวอร์ยังไม่ได้ติดตั้ง'),
      h('div.bar',{style:'margin-top:14px'},btn('ตรวจสาย LAN',()=>{run('lan_info')},'primary','pulse'),
        !onLan&&has&&btn('ให้โปรแกรมปรับสาย LAN',()=>setLink('lan'),'','plug'))));
  return [hero,
    !onLan&&has?h('div.note.info',null,'ตอนนี้โปรแกรมกำลังปรับ '+(state.link.kind==='wifi'?'Wi-Fi':'การ์ดที่ไม่ใช่ LAN')+' ถ้าต้องการให้ DNS, IPv4 และการตั้งค่าการ์ดทำกับสาย LAN ให้กดปุ่มด้านบน หรือเลือกในหน้าตั้งค่า'):null,
    h('h2',null,'เฝ้าสาย LAN อัตโนมัติ'),watchdogCard(true),
    h('h2',null,'ปรับแต่งการ์ด LAN'),h('div.list',null,
      h('button.row',{onclick:()=>goPage('driver')},h('span.ico',null,icon('chip')),h('span.grow',null,h('b',null,'ตั้งค่าการ์ด'),h('small',null,'ปิด Green Ethernet / EEE / ประหยัดพลังงาน ตั้ง Speed & Duplex เป็น Auto ได้ที่นี่ (เมื่อเลือกการ์ด LAN)')),h('span.chev',null,icon('chevron')))),
    h('div.note.info',null,'ถ้าลิงก์ได้แค่ 100 Mbps ทั้งที่ควรได้ 1 Gbps ส่วนมากเป็นที่สายหรือหัวสาย ลองเปลี่ยนสาย Cat5e/Cat6 หรือเปลี่ยนพอร์ตเราท์เตอร์ก่อน')];
}
function askUpdate(){
  const U=state.upd; if(!U||!U.newer||state.updBusy) return;
  confirmBox('มีเวอร์ชันใหม่ '+U.latest,'เวอร์ชันของคุณคือ '+U.cur+' ถ้ากดอัปเดต โปรแกรมจะดาวน์โหลด ตรวจความถูกต้อง ปิดตัวเอง ติดตั้งทับของเดิม แล้วเปิดใหม่ให้ทันที (ถ้ากำลังต่อ VPN จะถูกตัดการเชื่อมต่อ) การตั้งค่าและข้อมูลของคุณจะไม่หาย','อัปเดตเลย').then(ok=>{
    if(!ok) return; state.updBusy=true; state.updl=null; toast('กำลังดาวน์โหลดอัปเดต…'); run('upd_install'); });
}
async function ramSaveNow(){
  const items=[];
  if(state.wd.on) items.push({id:'wd',label:'ต่อเน็ตอัตโนมัติ (Watchdog)'});
  if(state.mon.on) items.push({id:'mon',label:'บันทึกคุณภาพเน็ต'});
  if(gm.on) items.push({id:'gm',label:'ปิงเกมเรียลไทม์'+(gm.name?' ('+gm.name+')':'')});
  const picked=await checklistBox('ประหยัดแรมทันที','เลือกสิ่งที่กำลังทำงานเบื้องหลังที่จะปิด (ติ๊กไว้ให้ครบตามค่าแนะนำ ปรับได้)',items,'ปิดที่เลือก');
  if(!picked) return;
  if(picked.includes('wd')) setWatchdog(false);
  if(picked.includes('mon')) setMonitor(false);
  if(picked.includes('gm')) gmStop();
  if(picked.length) toast('ปิดฟีเจอร์เบื้องหลังที่เลือกแล้ว');
  render();
}
function ramEnableAll(){
  let did=false;
  if(!state.wd.on){ setWatchdog(true); did=true; }
  if(!state.mon.on){ setMonitor(true); did=true; }
  toast(did?'เปิดใช้ฟีเจอร์เบื้องหลังทั้งหมดแล้ว (ปิงเกมต้องเลือกเกมเองที่หน้า เช็คปิงเกม)':'เปิดอยู่ครบแล้ว');
  render();
}
/* ===== รูปลักษณ์: ธีม / พื้นหลัง / เอฟเฟกต์ ===== */
/* a:1 = ธีมนี้มีเอฟเฟกต์ภาพขยับพื้นหลังให้เลือกใช้ (ตรงตามข้อมูลต้นฉบับ "ambient" ในไฟล์ธีมที่ผู้ใช้ส่งมา) */
const THEMES=[
  {id:'dark',name:'เข้ม (ค่าเริ่มต้น)',bg:'#0b1222',panel:'#121b31',c:['#4c7dff','#35d0e0','#43d69a'],a:1},
  {id:'light',name:'สว่าง',bg:'#f3f6fc',panel:'#ffffff',c:['#3f6df0','#0f9fb3','#13935f'],a:1},
  {id:'aurora',name:'Aurora',bg:'#03101A',panel:'#08202B',c:['#3FE0A6','#9BE8F0','#C4B5FD'],a:1},
  {id:'blueprint',name:'Blueprint',bg:'#0B2A5B',panel:'#0F3268',c:['#FFFFFF','#9FE7FF','#FFD58A'],a:1},
  {id:'borealis',name:'Borealis',bg:'#040816',panel:'#0B1330',c:['#2EE6A0','#C79BFF','#FF9EC7'],a:1},
  {id:'catppuccinlatte',name:'Catppuccin Latte',bg:'#EFF1F5',panel:'#FFFFFF',c:['#8839EF','#40A02B','#FE640B'],a:0},
  {id:'catppuccinmocha',name:'Catppuccin Mocha',bg:'#1E1E2E',panel:'#26263A',c:['#CBA6F7','#A6E3A1','#FAB387'],a:0},
  {id:'jade',name:'Jade',bg:'#212121',panel:'#2A2A2A',c:['#10A37F','#00A67D','#DF3079'],a:1},
  {id:'terracotta',name:'Terracotta',bg:'#1F1E1C',panel:'#262523',c:['#D97757','#A5B88A','#E3A869'],a:1},
  {id:'dracula',name:'Dracula',bg:'#1E1F29',panel:'#282A36',c:['#BD93F9','#F1FA8C','#BD93F9'],a:0},
  {id:'effanfucklefan',name:'Effan Fucklefan',bg:'#0E0B09',panel:'#1A1512',c:['#E0A458','#C9B27C','#E7B98A'],a:1},
  {id:'ember',name:'Ember',bg:'#0E0403',panel:'#1A0806',c:['#FF7417','#FFC66D','#FF6B6B'],a:1},
  {id:'everforest',name:'Everforest',bg:'#232A2E',panel:'#2D353B',c:['#A7C080','#A7C080','#D699B6'],a:0},
  {id:'skylight',name:'Skylight',bg:'#131314',panel:'#1E1F20',c:['#8AB4F8','#81C995','#F6AEA9'],a:1},
  {id:'glass',name:'Glass',bg:'#090A0C',panel:'#15171B',c:['#E8ECF2','#9BE5BE','#FFD09E'],a:1},
  {id:'graphite',name:'Graphite',bg:'#1B1B1B',panel:'#222224',c:['#FFFFFF','#D4A088','#B8D0AA'],a:0},
  {id:'gruvboxdark',name:'Gruvbox Dark',bg:'#1D2021',panel:'#282828',c:['#FABD2F','#B8BB26','#D3869B'],a:0},
  {id:'kanagawa',name:'Kanagawa',bg:'#1F1F28',panel:'#2A2A37',c:['#7E9CD8','#98BB6C','#D27E99'],a:0},
  {id:'lagoon',name:'Lagoon',bg:'#021A22',panel:'#06303A',c:['#3DE0D0','#9EF0B6','#FFD27A'],a:1},
  {id:'lavalamp',name:'Lava Lamp',bg:'#10031A',panel:'#1C0828',c:['#FF8A2A','#FFD15C','#FF9ECF'],a:1},
  {id:'lxzp',name:'Lxzp',bg:'#14181B',panel:'#1D2226',c:['#EA596E','#E6AAAA','#F2B880'],a:1},
  {id:'madiumclassic',name:'Madium Classic',bg:'#0D0D0D',panel:'#141414',c:['#FFFFFF','#CE9178','#B5CEA8'],a:0},
  {id:'madium',name:'Madium',bg:'#0D0E11',panel:'#15171C',c:['#F3F4F6','#8CE0B0','#F5BE7A'],a:1},
  {id:'midnight',name:'Midnight',bg:'#0d1117',panel:'#161b22',c:['#4493f8','#a5d6ff','#79c0ff'],a:0},
  {id:'nebula',name:'Nebula',bg:'#05030F',panel:'#100A24',c:['#FF6FA3','#FFC9A3','#C79BFF'],a:1},
  {id:'nord',name:'Nord',bg:'#2e3440',panel:'#3b4252',c:['#88c0d0','#a3be8c','#b48ead'],a:0},
  {id:'obsidian',name:'Obsidian',bg:'#0A0A0B',panel:'#151517',c:['#E4E4E7','#A8A8B3','#D6D6DE'],a:1},
  {id:'olemad',name:'Olemad',bg:'#12131D',panel:'#1B1D2B',c:['#8E9CF0','#E9BA9B','#E0787A'],a:1},
  {id:'paper',name:'Paper',bg:'#F4EEE2',panel:'#FBF7EF',c:['#A8392A','#3D6B3A','#8A5A12'],a:1},
  {id:'pearl',name:'Pearl',bg:'#F4F4F7',panel:'#FFFFFF',c:['#18181B','#0F766E','#B45309'],a:1},
  {id:'phosphor',name:'Phosphor',bg:'#0A0702',panel:'#151006',c:['#FFB000','#FFB000','#FFF0C8'],a:1},
  {id:'ros',name:'Rosé',bg:'#191724',panel:'#1f1d2e',c:['#ebbcba','#f6c177','#c4a7e7'],a:0},
  {id:'silk',name:'Silk',bg:'#0A0818',panel:'#15112B',c:['#F2A9CF','#C3B1F5','#FFC3A8'],a:1},
  {id:'sirmeme',name:'Sir Meme',bg:'#0C0516',panel:'#160A26',c:['#FC33D7','#8CF85A','#6FC3FF'],a:1},
  {id:'tokyonight',name:'Tokyo Night',bg:'#1A1B26',panel:'#24283B',c:['#7AA2F7','#9ECE6A','#FF9E64'],a:0},
  {id:'vaehz',name:'Vaehz',bg:'#0B0620',panel:'#140B33',c:['#FF3DF5','#C7A6FF','#FF8AD8'],a:1},
  {id:'velvet',name:'Velvet',bg:'#14070F',panel:'#22101A',c:['#E9A97B','#E9C27B','#F5A07A'],a:1},
  {id:'vesper',name:'Vesper',bg:'#101010',panel:'#181818',c:['#FFC799','#99FFE4','#FFC799'],a:0},
  {id:'weao',name:'WEAO',bg:'#0B0909',panel:'#151213',c:['#3EDD54','#6FE47F','#F5A8AB'],a:1},
  {id:'zerodetections',name:'Zerodetections',bg:'#0B1020',panel:'#131A30',c:['#E23B4B','#B4AED6','#F29AA1'],a:1},
];
window.THEMES=THEMES;
function thLum(hex){ const n=parseInt(hex.replace('#',''),16), r=(n>>16)&255, g=(n>>8)&255, b=n&255; return (0.299*r+0.587*g+0.114*b)/255; }
function themeGallery(){
  const cur=currentTheme(), P=window.__prefs||{};
  return h('div.thgrid',null,THEMES.map(t=>{
    const on=cur===t.id;
    const ambOn=P['amb.'+t.id]!=='0';
    const fg=thLum(t.bg)>0.6?'#17181c':'#f3f4f8', fgMut=thLum(t.bg)>0.6?'#55585f':'#aeb2bd';
    const toggleAccent=thLum(t.c[0])>0.85?(t.c[1]||t.c[0]):t.c[0];
    const kids=[
      h('div.thprev',{style:'background:'+t.panel},t.c.map((col,i)=>h('i',{style:'background:'+col+';width:'+(78-i*16)+'%'}))),
      on?h('div.thsel',null,icon('check')):null,
      h('div.thname',{style:'color:'+fg},t.name),
    ];
    if(t.a) kids.push(h('div.thamb',{style:'color:'+fgMut+';border-top-color:'+fgMut+'33;--blue:'+toggleAccent,onclick:e=>e.stopPropagation()},
      h('span',null,'แบบเคลื่อนไหว'),
      h('input.switch',{type:'checkbox',checked:ambOn,onchange:e=>{ const v=e.target.checked?'1':'0'; P['amb.'+t.id]=v; send({cmd:'pref',key:'amb.'+t.id,val:v}); if(on&&window.ambApply) ambApply(); }})));
    return h('button.thcard'+(on?'.on':''),{style:'background:'+t.bg,onclick:()=>{setTheme(t.id);render();renderNav();}},kids);
  }));
}
function applyBgImage(ext){
  const P=window.__prefs||{};
  if(ext===undefined) ext=(P['bg.on']==='1')?(P['bg.ext']||''):'';
  P['bg.ext']=ext; P['bg.on']=ext?'1':'0';
  if(window.ambApply) ambApply();
  let layer=document.getElementById('bgImgLayer');
  if(!ext||!P['bg.dir']){ if(layer) layer.remove(); return; }
  if(!layer){ layer=document.createElement('div'); layer.id='bgImgLayer'; document.body.prepend(layer); }
  const url='file:///'+encodeURI(P['bg.dir']+'/background.'+ext)+'?t='+Date.now();
  layer.style.backgroundImage='url("'+url+'")';
  layer.style.opacity=((+P['bg.dim']||35)/100).toFixed(2);
}
function bgTabView(){
  const P=window.__prefs||{};
  const has=P['bg.on']==='1';
  const dimSlider=h('input',{type:'range',min:'10',max:'80',value:P['bg.dim']||'35',style:'width:160px',oninput:e=>{ P['bg.dim']=e.target.value; applyBgImage(); send({cmd:'pref',key:'bg.dim',val:e.target.value}); }});
  const pickBg=()=>{ toast('กำลังเปิดหน้าต่างเลือกไฟล์…'); send({cmd:'pick_bg'}); };
  return h('div',null,
    h('div.list',null,
      h('div.row',null,h('span.ico',null,icon('image')),h('span.grow',null,h('b',null,'พื้นหลังแอป'),h('small',null,has?'กำลังใช้ภาพที่เลือกไว้':'ยังไม่ได้ตั้งรูปพื้นหลัง (PNG/JPG/GIF/WebP ไม่เกิน 12 MB)')),
        h('div.bar',null,btn('เลือกรูปภาพ / GIF',pickBg,'small','image'),has?btn('ลบพื้นหลัง',()=>{send({cmd:'bg_clear'});},'small danger'):null)),
      has?h('div.row',null,h('span.ico',null,icon('sun')),h('span.grow',null,h('b',null,'ความชัดของพื้นหลัง'),h('small',null,'ลดลงเพื่อให้ตัวหนังสืออ่านง่ายขึ้น')),dimSlider):null));
}
function fxApply(){
  const P=window.__prefs||{}, d=document.documentElement;
  d.classList.toggle('flat',P['fx.depth']==='0');
  d.classList.toggle('no-glow',P['fx.glow']==='0');
  d.classList.toggle('reduce-motion',P['fx.motion']==='1');
  if(window.ambApply) ambApply();
}
function fxTabView(){
  const P=window.__prefs||{};
  const mk=(key,invert,label,sub,icn)=>{
    const checked=invert?(P[key]!=='1'):(P[key]!=='0');
    const input=h('input.switch',{type:'checkbox',checked,onchange:e=>{ const v=invert?(e.target.checked?'0':'1'):(e.target.checked?'1':'0'); P[key]=v; send({cmd:'pref',key,val:v}); fxApply(); }});
    return h('div.row',null,h('span.ico',null,icon(icn)),h('span.grow',null,h('b',null,label),h('small',null,sub)),input);
  };
  return h('div.list',null,
    mk('fx.depth',false,'เงาและไฮไลต์บาง ๆ','เงาและมิติบนการ์ดต่างๆ เพื่อให้แผงดูไม่แบนเกินไป','copy'),
    mk('fx.glow',false,'เอฟเฟกต์เลื่อนเมาส์','แสงนวลตามเมาส์เมื่อชี้ที่การ์ดและปุ่ม ปิดเพื่อให้หน้าตาเรียบคลาสสิก','mouse'),
    mk('fx.amb',false,'เอฟเฟกต์ภาพขยับพื้นหลัง','แสงไล่สีลอยตัวเบา ๆ ไหวช้า ๆ อยู่ด้านหลังเนื้อหาตามสีของธีมที่เลือก ปิดได้ถ้าไม่ต้องการ','image'),
    mk('fx.motion',true,'ลดภาพเคลื่อนไหว','ปิดภาพเคลื่อนไหว ทรานซิชัน และพื้นหลังเคลื่อนไหวทั้งหมด เบาลงบนพีซีที่ซ้ำ','pulse'));
}
function appearanceView(){
  const tab=state.apprTab||'theme';
  const tabs=h('div.seg',null,[['theme','ธีม'],['background','พื้นหลัง'],['effects','เอฟเฟกต์']].map(o=>h('button'+(o[0]===tab?'.on':''),{onclick:()=>{state.apprTab=o[0];render();}},o[1])));
  const langRow=h('div.row',null,h('span.ico',null,icon('globe')),h('span.grow',null,h('b',null,'ภาษา / Language'),h('small',null,'เลือกภาษาของโปรแกรม (ไทย / English)')),
    h('div.seg',null,[['th','ไทย'],['en','English']].map(o=>h('button'+(o[0]===(window.I18N?I18N.lang:'th')?'.on':''),{onclick:()=>{ if(window.I18N){ I18N.set(o[0]); render(); renderNav(); } }},o[1]))));
  const body=tab==='background'?bgTabView():tab==='effects'?fxTabView():h('div',null,themeGallery());
  return [h('div.bar',{style:'margin-bottom:14px'},tabs),body,tab==='theme'?h('div.list',{style:'margin-top:16px'},langRow):null];
}
function settingsView(){
  const auto=h('input.switch',{type:'checkbox',checked:state.autostart===true,disabled:state.autostart===null,onchange:()=>{send({cmd:'autostart',a1:auto.checked?'on':'off'});state.autostart=null;render()},'aria-label':'เปิดโปรแกรมอัตโนมัติ'});
  const row=(ic,t,sub,ctl)=>h('div.row',null,h('span.ico',null,icon(ic)),h('span.grow',null,h('b',null,t),h('small',null,sub)),ctl);
  const ivSel=dropdown([['20','ทุก 20 วินาที'],['30','ทุก 30 วินาที'],['60','ทุก 60 วินาที'],['120','ทุก 120 วินาที']],state.wd.interval,v=>{state.wd.interval=v;store.set('wd.iv',v);if(state.wd.on){send({cmd:'wd_stop'});setTimeout(()=>send({cmd:'wd_start',a1:v}),400)}},'ความถี่ตรวจสำรอง Watchdog');
  const P=window.__prefs||(window.__prefs={});
  const updAuto=h('input.switch',{type:'checkbox',checked:P['update.auto']!=='0','aria-label':'ตรวจอัปเดตอัตโนมัติ',onchange:()=>{send({cmd:'pref',key:'update.auto',val:updAuto.checked?'1':'0'});P['update.auto']=updAuto.checked?'1':'0'}});
  const U=state.upd;
  const updRow=U?(U.err?row('info','ตรวจไม่สำเร็จ',U.err,null):U.newer?row('download','มีเวอร์ชันใหม่ '+U.latest,'เวอร์ชันของคุณ '+U.cur+(state.updl&&state.updl.st==='fail'?' · อัปเดตไม่สำเร็จ: '+state.updl.msg:''),btn('อัปเดตเลย',()=>askUpdate(),'small primary','download')):row('check','เป็นเวอร์ชันล่าสุดแล้ว','ตอนนี้ '+U.cur+' ล่าสุด '+U.latest,null)):null;
  const modeSeg=h('div.seg',null,[['auto','อัตโนมัติ'],['wifi','Wi-Fi'],['lan','สาย LAN']].map(o=>h('button'+(o[0]===state.link.mode?'.on':''),{onclick:()=>setLink(o[0])},o[1])));
  const adp=k=>{const a=state.ladp[k]||{};return row(k==='lan'?'plug':'wifi',k==='lan'?'การ์ด LAN':'การ์ด Wi-Fi',a.status==='none'||!a.name?'ไม่พบการ์ดนี้ในเครื่อง':a.desc+' · '+(a.status==='Up'?'เชื่อมต่อ '+(a.speed||''):a.status),a.status==='Up'?h('span.badge.ok',null,'ใช้งานได้'):h('span.badge.na',null,a.status==='none'||!a.name?'ไม่มี':'ไม่เชื่อมต่อ'))};
  const CATS=[
    ['network','plug','เครือข่าย',()=>[h('h2',null,'การ์ดเครือข่ายที่ให้โปรแกรมปรับ'),h('div.list',null,row('plug','เลือกการ์ด','อัตโนมัติ = ใช้สาย LAN ถ้าเสียบอยู่ ไม่งั้นใช้ Wi-Fi ผลกับ DNS, IPv4, ตั้งค่าการ์ด, ปรับแต่งขั้นสูง และการเฝ้าเน็ต',modeSeg),adp('lan'),adp('wifi'))]],
    ['update','refresh','อัปเดต',()=>[h('h2',null,'อัปเดตโปรแกรม'),h('div.list',null,
      row('globe','เวอร์ชันล่าสุด',U?(U.err?'ตรวจไม่สำเร็จ':'ล่าสุดบนเซิร์ฟเวอร์ '+U.latest+' · ของคุณ '+U.cur):'ยังไม่ได้ตรวจ',U&&!U.err?h('span.badge.'+(U.newer?'warn':'ok'),null,U.newer?'มีใหม่':'ล่าสุดแล้ว'):null),
      row('refresh','ตรวจอัปเดตตอนนี้',(state.upd?'':'ยังไม่ได้ตรวจ'),btn('ตรวจ',()=>run('upd_check'),'small','refresh')),
      updRow,
      row('clock','ตรวจอัตโนมัติตอนเปิดโปรแกรม','ตรวจวันละครั้งตอนเปิดโปรแกรม ไม่ต้องกดเอง',updAuto))]],
    ['appearance','sun','รูปลักษณ์',()=>appearanceView()],
    ['tasks','power','การทำงานเบื้องหลัง',()=>[h('h2',null,'การทำงานเบื้องหลัง (ประหยัดแรม)'),h('div.list',null,
      row('power','เปิดโปรแกรมอัตโนมัติเมื่อเข้า Windows','เริ่มแบบซ่อนที่ถาดระบบ ไม่ต้องกดยืนยันสิทธิ์ผู้ดูแลทุกครั้ง และเปิดฟีเจอร์เบื้องหลังที่เปิดไว้ให้เอง',auto),
      row('shield','ต่อเน็ตอัตโนมัติเมื่อหลุด (Watchdog)',state.wd.on?'กำลังทำงาน · '+(state.wd.msg||''):'ปิดอยู่',h('input.switch',{type:'checkbox',checked:state.wd.on,onchange:e=>setWatchdog(e.target.checked),'aria-label':'เปิดหรือปิดระบบต่อเน็ตอัตโนมัติ'})),
      row('shield','ความถี่ตรวจสำรองของ "ต่อเน็ตอัตโนมัติ"','ถี่ขึ้นหายหลุดเร็วขึ้น แต่ใช้ทรัพยากรมากขึ้นเล็กน้อย',ivSel),
      row('pulse','บันทึกคุณภาพเน็ต',state.mon.on?'กำลังบันทึกทุก 30 วินาที':'ปิดอยู่',h('input.switch',{type:'checkbox',checked:state.mon.on,onchange:e=>setMonitor(e.target.checked),'aria-label':'เปิดหรือปิดการบันทึกคุณภาพเน็ต'})),
      row('game','ปิงเกมเรียลไทม์',gm.on?'กำลังติดตาม '+(gm.name||''):'ปิดอยู่ · เริ่มได้จากหน้า เช็คปิงเกม',gm.on?btn('ปิด',()=>{gmStop();render()},'small danger'):null)),
      h('div.bar',{style:'margin-top:4px'},btn('ประหยัดแรมทันที',ramSaveNow,'','leaf'),btn('เปิดใช้ทั้งหมด',ramEnableAll,'','bolt')),
      h('div.note.info',null,'เมื่อมีฟีเจอร์เบื้องหลังเปิดอยู่ (ต่อเน็ตอัตโนมัติ, บันทึกคุณภาพเน็ต) การกดปิดหน้าต่างจะย่อไปอยู่ที่ถาดระบบแทน คลิกขวาที่ไอคอนเพื่อเปิดหรือออกจากโปรแกรม')]],
    ['about','file','ข้อมูลโปรแกรม',()=>[h('h2',null,'ข้อมูลโปรแกรม'),h('div.list',null,
      row('file','เวอร์ชัน','WiFi Booster Pro '+APPVER+' (คอม)'+(P.portable==='1'?' · แบบพกพา เก็บข้อมูลในโฟลเดอร์ Data ข้างโปรแกรม':''),h("span.badge",null,APPVER)),
      row('file','โฟลเดอร์ไฟล์สำรอง','ค่า registry เดิมที่สำรองไว้ก่อนปรับแต่ง',btn('เปิด',()=>run('backupdir'),'small')))]],
  ];
  const cat=CATS.find(c=>c[0]===state.setCat)||CATS[0];
  const tabs=h('div.seg.cattabs',{role:'tablist'},CATS.map(c=>h('button'+(c[0]===cat[0]?'.on':''),{onclick:()=>{state.setCat=c[0];render();}},h('span.ico',null,icon(c[1])),h('span',null,c[2]))));
  return [h('div.bar',{style:'margin-bottom:14px'},tabs),cat[3]()];
}

/* ---------- หน้าต่างๆ ---------- */
/* ---------- จัดการทราฟฟิก (คล้าย NetLimiter) ---------- */
const nt={active:true,order:[],sortAt:0,rulesAt:0,icons:{},names:{},mode:'estats',on:false,manualOff:false,apps:new Map(),rules:[],sel:'',conns:new Map(),tab:'graph',tot:{dl:0,ul:0,hist:[]},err:'',ui:null,rows:new Map(),timer:0,saveT:{},tickAt:0,filter:'',sort:'dl',all:false,form:{ip:'',port:'',proto:'tcp',act:'block',kb:'100'}};
const NT_PROT=/^[a-z]:\\windows\\/i;
const NT_PRIO=[['low','ต่ำ (Low)'],['normal','ปกติ (Normal)'],['high','สูง (High)']];
function ntRate(b){ b=+b||0; if(b<1024) return b+' B/s'; if(b<1048576) return (b/1024).toFixed(b<10240?1:0)+' KB/s'; return (b/1048576).toFixed(b<10485760?2:1)+' MB/s'; }
function ntSize(b){ b=+b||0; if(b<1024) return b+' B'; if(b<1048576) return (b/1024).toFixed(0)+' KB'; if(b<1073741824) return (b/1048576).toFixed(1)+' MB'; return (b/1073741824).toFixed(2)+' GB'; }
const ntKey=p=>String(p||'').toLowerCase();
const ntRuleOf=p=>nt.rules.find(r=>r.kind==='app'&&ntKey(r.path)===ntKey(p));
function ntOff(el,b){ if(!el) return; el.dataset.off=b?'1':''; el.disabled=!!b; }
function ntProtected(a){ return !!a.prot||!a.path||NT_PROT.test(a.path); }
function ntLine(type,f){
  nt.tickAt=Date.now();
  if(type==='NTT'){ nt.tot.dl=+f[1]; nt.tot.ul=+f[2]; nt.tot.hist.push([+f[1],+f[2]]); if(nt.tot.hist.length>60) nt.tot.hist.shift(); nt.err=''; }
  else if(type==='NTP'){ const k=ntKey(f[0]||('pid:'+f[2])); let a=nt.apps.get(k); if(!a){ a={key:k,path:f[0],name:f[1],icon:nt.icons[k]||'',disp:nt.names[k]||'',hist:[]}; nt.apps.set(k,a); }
    a.pids=f[2]; a.dl=+f[3]; a.ul=+f[4]; a.n=+f[5]; a.tin=+f[6]; a.tout=+f[7]; a.app=+f[8]===1; if(+f[3]>0||+f[4]>0||+f[5]>0) a.lastAct=Date.now(); a.prot=+f[9]===1; a.seen=Date.now(); a.hist.push([a.dl,a.ul]); if(a.hist.length>60) a.hist.shift(); }
  else if(type==='NTI'){ const k=ntKey(f[0]); if(f[1]) nt.icons[k]=f[1]; if(f[2]) nt.names[k]=f[2]; const a=nt.apps.get(k); if(a){ if(f[1]) a.icon=f[1]; if(f[2]) a.disp=f[2]; } }
  else if(type==='NTC'){ if(ntKey(f[0])===ntKey(nt.sel)) nt.conns.set([f[2],f[3],f[4],f[5],f[6],f[1]].join('|'),{pid:f[1],proto:f[2],la:f[3],lp:f[4],ra:f[5],rp:f[6],st:+f[7],dl:+f[8],ul:+f[9],seen:Date.now()}); }
  else if(type==='NTR'){ try{ nt.rules=JSON.parse(f[0])||[]; }catch(e){ nt.rules=[]; } nt.rulesLoaded=true; if(state.page==='traffic'){ ntPaintRules(); ntPaint(true); } ntEnsureBg(); }
  else if(type==='NTQ'){ const msg=f[1]+' ใช้ข้อมูลครบโควตา '+ntSize(f[3])+(f[4]==='block'?' — ตัดการเชื่อมต่อแล้ว':''); toast(msg,'bad'); send({cmd:'balloon',title:'โควตาข้อมูลเต็ม',text:msg}); run('nt_rules_list'); }
  else if(type==='NTERR'){ nt.err=f[0]; }
  else if(type==='NTK'){ toast(f[2],+f[1]>0?'':'bad'); }
  else if(type==='NTMODE'){ nt.mode=f[0]; }
  clearTimeout(nt.timer); nt.timer=setTimeout(()=>{ if(state.page==='traffic') ntPaint(); },120);
}
function ntEnsureBg(leaving){ const need=gm.on||nt.rules.some(r=>r.kind==='app'&&(r.qOn||r.ulOn||r.dlOn||(r.prio&&r.prio!=='normal'))); if(need&&!nt.on&&!nt.manualOff){ nt.on=true; send({cmd:'nt_start'}); } else if(!need&&nt.on&&(leaving||state.page!=='traffic')){ nt.on=false; send({cmd:'nt_stop'}); } }
function ntEnter(){ if(!nt.on&&!nt.manualOff){ nt.on=true; send({cmd:'nt_start'}); } run('nt_rules_list'); }
function ntLeave(){ nt.sel=''; run('nt_select',''); ntEnsureBg(true); }
function ntSetOn(on){ nt.manualOff=!on; nt.on=on; send({cmd:on?'nt_start':'nt_stop'}); if(!on){ nt.apps.clear(); nt.rows.clear(); nt.order=[]; } if(nt.ui) ntPaint(true); toast(on?'เปิดใช้งานการอ่านทราฟฟิกแล้ว':'ปิดการอ่านทราฟฟิกแล้ว (ประหยัดทรัพยากร)'); }
function ntSave(a,patch){ /* สร้างกฎจากค่าที่แก้ แล้วส่งหลังหยุดพิมพ์ */
  const cur=ntRuleOf(a.path)||{kind:'app',path:a.path,ulOn:false,ulKB:0,prio:'normal',block:false,qOn:false,qMB:0,qAct:'notify',qPeriod:'none'};
  const nr=Object.assign({},cur,patch); nr.kind='app'; nr.path=a.path;
  const i=nt.rules.findIndex(r=>r.kind==='app'&&ntKey(r.path)===ntKey(a.path)); if(i>=0) nt.rules[i]=nr; else nt.rules.push(nr);
  clearTimeout(nt.saveT[a.key]); nt.saveT[a.key]=setTimeout(()=>run('nt_rule_set',JSON.stringify(nr)),patch.ulKB!==undefined?900:150);
}
function ntSelect(a,go){ nt.sel=a?a.path:''; nt.conns.clear(); run('nt_select',nt.sel); if(go&&nt.ui&&nt.ui.sw) nt.ui.sw('tune'); ntPaintRules(); ntPaint(true); }
function ntMkRow(a){
  const prot=ntProtected(a);
  const R={a}; R.ico=h('span.ntico'); R.nm=h('b',null,a.name); R.pid=h('small',null); R.badge=h('span.ntbadge',{title:'โปรแกรมระบบหรือสำคัญต่อเครื่อง ห้ามปรับเด็ดขาด โปรแกรมไม่ให้ตั้งกฎกับตัวนี้'},'ห้ามปรับ');
  R.dl=h('td.num'); R.ul=h('td.num'); R.st=h('td.ntst');
  R.cfg=prot?h('span.sub',null,'—'):h('div.ntacts',null,btn('ปรับแต่ง',()=>ntSelect(R.a,true),'sm primary'),btn('ปิด',async()=>{ if(!await confirmBox('ปิด '+(R.a.disp||R.a.name),'โปรแกรมนี้จะถูกปิดทันที ข้อมูลที่ยังไม่ได้บันทึกอาจหาย','ปิดโปรแกรม')) return; run('nt_kill',R.a.path); },'sm danger'));
  R.tr=h('tr',{onclick:e=>{ if(e.target.closest('button')) return; ntSelect(a,false); }},
    h('td',null,h('div.ntname',null,R.ico,h('div.grow',null,R.nm,R.pid),R.badge)),R.dl,R.ul,R.st,h('td',null,R.cfg));
  return R;
}
function ntChips(a){
  const r=ntRuleOf(a.path); const c=[];
  if(r){ if(r.block||r.qBlocked) c.push(['บล็อก','bad']); if(r.dlOn) c.push(['DL '+r.dlKB+' KB/s','']); if(r.ulOn) c.push(['UL '+r.ulKB+' KB/s','']); if(r.prio&&r.prio!=='normal') c.push([r.prio==='high'?'สำคัญสูง':'สำคัญต่ำ','']); if(r.qOn) c.push(['โควตา','']); }
  return c;
}
function ntVisible(a,now){
  if(nt.sel&&ntKey(nt.sel)===a.key) return true;
  const act=a.n>0||a.dl>0||a.ul>0||(a.lastAct&&now-a.lastAct<15000);
  return nt.active?act:(a.app||act);
}
function ntPaint(force){
  const U=nt.ui; if(!U||!U.body.isConnected) return;
  if(U.onSw&&U.onSw.checked!==nt.on) U.onSw.checked=nt.on;
  const now=Date.now();
  for(const [k,a] of nt.apps){ if(now-a.seen>8000){ nt.apps.delete(k); const R=nt.rows.get(k); if(R){ R.tr.remove(); nt.rows.delete(k); } } }
  let list=[...nt.apps.values()].filter(a=>ntVisible(a,now));
  const q=nt.filter.trim().toLowerCase(); if(q) list=list.filter(a=>a.name.toLowerCase().includes(q)||(a.disp||'').toLowerCase().includes(q)||String(a.pids).includes(q));
  /* เรียงใหม่ทุก 5 วินาที และไม่เรียงตอนเมาส์อยู่บนตาราง เพื่อให้คลิกแถวได้ง่าย */
  if(force===true||(!U.hover&&now-nt.sortAt>5000)||!nt.order.length){
    nt.sortAt=now; const sk=nt.sort;
    nt.order=list.slice().sort((x,y)=>sk==='name'?(x.disp||x.name).localeCompare(y.disp||y.name):sk==='ul'?(y.ul-x.ul):(y.dl-x.dl)||(y.ul-x.ul)).map(a=>a.key);
  }
  const keys=new Set(list.map(a=>a.key));
  const ordered=nt.order.filter(k=>keys.has(k)); for(const a of list) if(!ordered.includes(a.key)) ordered.push(a.key);
  nt.order=ordered;
  const rows=[];
  for(const k of ordered){
    const a=nt.apps.get(k); if(!a) continue;
    let R=nt.rows.get(k); if(!R){ R=ntMkRow(a); nt.rows.set(k,R); }
    R.a=a; rows.push(R);
    const dn0=a.disp||a.name; if(R.nm.textContent!==dn0){ R.nm.textContent=dn0; R.nm.title=a.name; }
    if(a.icon&&R.icoSet!==a.icon){ R.icoSet=a.icon; R.ico.replaceChildren(h('img',{src:'data:image/png;base64,'+a.icon,alt:''})); R.ico.classList.add('img'); }
    else if(!a.icon&&!R.icoSet){ R.ico.textContent=(a.name[0]||'?').toUpperCase(); }
    R.dl.textContent=ntRate(a.dl); R.ul.textContent=ntRate(a.ul);
    R.dl.classList.toggle('hot',a.dl>0); R.ul.classList.toggle('hot',a.ul>0);
    const pids=String(a.pids||'').split(','); R.pid.textContent='PID '+(pids[0]||'-')+(pids.length>1?' +'+(pids.length-1):'')+' · '+a.n+' การเชื่อมต่อ';
    const prot=ntProtected(a); R.badge.style.display=prot?'':'none'; R.tr.classList.toggle('prot',prot);
    const ch=ntChips(a).map(x=>x[0]+(x[1]?'!':'')).join('|'); if(R.chips!==ch){ R.chips=ch; R.st.replaceChildren(...ntChips(a).map(([t,c])=>h('span.ntchip'+(c?'.'+c:''),null,t))); }
    R.tr.classList.toggle('sel',ntKey(nt.sel)===a.key);
  }
  const cur=[...U.body.children]; const same=cur.length===rows.length&&cur.every((c,i)=>c===rows[i].tr);
  if(!same) U.body.replaceChildren(...rows.map(R=>R.tr));
  for(const [k,R] of nt.rows) if(!keys.has(k)&&R.tr.isConnected) R.tr.remove();
  U.empty.style.display=rows.length?'none':'';
  U.tot.textContent='ดาวน์โหลดรวม '+ntRate(nt.tot.dl)+'   อัปโหลดรวม '+ntRate(nt.tot.ul)+'   '+(nt.mode==='div'?'โหมดเต็ม':'โหมดพื้นฐาน');
  U.err.textContent=nt.err||(nt.apps.size===0&&nt.tickAt?'ยังไม่พบการรับส่งข้อมูล หากเปิดโปรแกรมที่ใช้เน็ตอยู่แล้วแต่ตัวเลขเป็น 0 ให้ปิดแล้วเปิดโปรแกรมนี้ด้วยสิทธิ์ผู้ดูแลระบบ':'');
  ntPaintDetail();
  if((nt.tab==='rules'||nt.tab==='tune')&&now-nt.rulesAt>4000&&!(U.editor.contains(document.activeElement))&&!document.querySelector('.ddpop')) ntPaintRules();
}
function ntSelApp(){ return nt.sel?nt.apps.get(ntKey(nt.sel)):null; }
function ntChart(cv,hist){
  const dpr=window.devicePixelRatio||1, w=cv.clientWidth||400, hgt=cv.clientHeight||160;
  if(cv.width!==Math.round(w*dpr)){ cv.width=Math.round(w*dpr); cv.height=Math.round(hgt*dpr); }
  const c=cv.getContext('2d'); c.setTransform(dpr,0,0,dpr,0,0); c.clearRect(0,0,w,hgt);
  const st=getComputedStyle(document.documentElement); const line=st.getPropertyValue('--line').trim()||'#2a3759', mut=st.getPropertyValue('--muted').trim()||'#93a1c4';
  const N=60, mx=Math.max(10240,...hist.map(p=>Math.max(p[0],p[1])))*1.15, pad=4;
  c.strokeStyle=line; c.lineWidth=1; c.font='11px sans-serif'; c.fillStyle=mut;
  for(let i=0;i<=3;i++){ const y=pad+(hgt-2*pad)*i/3; c.beginPath(); c.moveTo(0,y); c.lineTo(w,y); c.stroke(); if(i<3) c.fillText(ntRate(mx*(1-i/3)),6,y+12); }
  const X=i=>w-(hist.length-1-i)*(w/(N-1)), Y=v=>hgt-pad-(hgt-2*pad)*v/mx;
  [[0,'#43d69a'],[1,'#4c7dff']].forEach(([ix,col])=>{ if(hist.length<2) return;
    c.beginPath(); hist.forEach((p,i)=>{ i?c.lineTo(X(i),Y(p[ix])):c.moveTo(X(i),Y(p[ix])); }); c.strokeStyle=col; c.lineWidth=2; c.lineJoin='round'; c.stroke();
    c.lineTo(X(hist.length-1),hgt); c.lineTo(X(0),hgt); c.closePath(); c.globalAlpha=.12; c.fillStyle=col; c.fill(); c.globalAlpha=1; });
}
function ntPaintDetail(){
  const U=nt.ui; if(!U||!U.cv.isConnected) return;
  const a=ntSelApp(); U.dtitle.textContent=a?a.name:'ทั้งเครื่อง (ยังไม่ได้เลือกแอป)';
  U.dsub.textContent=a?('↓ '+ntRate(a.dl)+'   ↑ '+ntRate(a.ul)+'   รับรวม '+ntSize(a.tin)+'   ส่งรวม '+ntSize(a.tout)):('↓ '+ntRate(nt.tot.dl)+'   ↑ '+ntRate(nt.tot.ul));
  ntChart(U.cv,a?a.hist:nt.tot.hist);
  const now=Date.now(); for(const [k,c] of nt.conns) if(now-c.seen>3500) nt.conns.delete(k);
  const ST={1:'Closed',2:'Listen',3:'SYN-Sent',4:'SYN-Rcvd',5:'Established',6:'FIN-Wait1',7:'FIN-Wait2',8:'Close-Wait',9:'Closing',10:'Last-Ack',11:'Time-Wait'};
  const cs=[...nt.conns.values()].sort((x,y)=>(y.dl+y.ul)-(x.dl+x.ul)).slice(0,120);
  U.cbody.replaceChildren(...cs.map(c=>h('tr',null,h('td',null,c.pid),h('td',null,c.proto),h('td',null,c.ra?c.ra:'—'),h('td',null,c.ra?c.rp:'—'),h('td',null,c.la+':'+c.lp),h('td',null,c.proto==='UDP'?'รอรับ':(ST[c.st]||c.st)),h('td.num',null,c.proto==='TCP'?ntRate(c.dl):'—'),h('td.num',null,c.proto==='TCP'?ntRate(c.ul):'—'))));
  U.cempty.style.display=cs.length?'none':''; U.cempty.textContent=a?'ยังไม่พบการเชื่อมต่อของแอปนี้':'คลิกแอปในตารางเพื่อดูปลายทาง IP พอร์ต และโปรโตคอล';
}
function ntRuleText(r){
  if(r.kind==='net') return (r.ip||'ทุก IP')+(r.port?':'+r.port:'')+' · '+String(r.proto).toUpperCase()+' · '+(r.act==='block'?'บล็อก':'จำกัดอัปโหลด '+r.ulKB+' KB/s');
  const p=[]; if(r.block) p.push('บล็อก'); if(r.dlOn) p.push('จำกัดดาวน์โหลด '+r.dlKB+' KB/s'); if(r.ulOn) p.push('จำกัดอัปโหลด '+r.ulKB+' KB/s'); if(r.prio&&r.prio!=='normal') p.push('ลำดับ '+r.prio);
  if(r.qOn) p.push('โควตา '+ntSize((r.used||0))+' / '+ntSize(r.qMB*1048576)+(r.qPeriod==='day'?' ต่อวัน':r.qPeriod==='month'?' ต่อเดือน':'')+' → '+(r.qAct==='block'?'ตัดการเชื่อมต่อ':'แจ้งเตือน')+(r.qBlocked?' (ถูกตัดอยู่)':''));
  return p.join(' · ')||'—';
}
function ntStub(r){ const k=ntKey(r.path); return nt.apps.get(k)||{key:k,path:r.path,name:r.name||String(r.path).split('\\').pop(),disp:nt.names[k]||'',icon:nt.icons[k]||'',hist:[],dl:0,ul:0,n:0,tin:0,tout:0,pids:'',stub:true}; }
function ntIco(a,sz){ const i=h('span.ntico'+(a.icon?'.img':'')); if(sz) i.style.cssText='width:'+sz+'px;height:'+sz+'px'; if(a.icon) i.append(h('img',{src:'data:image/png;base64,'+a.icon,alt:''})); else i.textContent=((a.disp||a.name||'?')[0]||'?').toUpperCase(); return i; }
function ntKill(a){
  return btn('ปิดโปรแกรม (End task)',async()=>{ if(!await confirmBox('ปิด '+(a.disp||a.name),'โปรแกรมนี้จะถูกปิดทันที ข้อมูลที่ยังไม่ได้บันทึกอาจหาย','ปิดโปรแกรม')) return; run('nt_kill',a.path); },'sm danger');
}
function ntEditor(a){
  const box=h('div.nted');
  if(ntProtected(a)){ box.append(h('p.sub',null,'โปรแกรมนี้ห้ามปรับ (เป็นของระบบหรือสำคัญต่อเครื่อง)')); return box; }
  const r=ntRuleOf(a.path)||{}; const div=nt.mode==='div';
  const lim=(label,onK,kbK,dis)=>{
    const inp=h('input.ntnum',{type:'number',min:1,max:1048576,placeholder:'KB/s',value:r[kbK]||'',disabled:dis});
    const st=h('small',null,r[onK]&&r[kbK]?'ตอนนี้จำกัด '+r[kbK]+' KB/s':'ไม่จำกัด');
    const set=()=>{ const v=Math.max(0,Math.round(+inp.value||0)); if(v<1){ toast('ใส่ความเร็วที่จะจำกัด (KB/s)','bad'); return; } const p={}; p[onK]=true; p[kbK]=v; ntSave(a,p); st.textContent='ตอนนี้จำกัด '+v+' KB/s'; };
    const off=()=>{ const p={}; p[onK]=false; ntSave(a,p); st.textContent='ไม่จำกัด'; inp.value=''; };
    return h('div.ntedrow',null,h('span.nlb',null,label),inp,btn('จำกัด',set,'sm primary'),btn('เลิกจำกัด',off,'sm'),st);
  };
  const dl=lim('ดาวน์โหลด','dlOn','dlKB',!div), ul=lim('อัปโหลด','ulOn','ulKB',false);
  const speed=h('div.nsec',null,h('div.nst',null,'จำกัดความเร็ว'),dl,ul,div?null:h('small',{style:'color:var(--warn)'},'จำกัดดาวน์โหลดใช้ได้ในโหมดเต็มเท่านั้น'));
  const pr=dropdown(NT_PRIO,r.prio||'normal',v=>{ ntSave(a,{prio:v}); toast('บันทึกลำดับความสำคัญแล้ว'); },'ลำดับความสำคัญ');
  const prio=h('div.nsec',null,h('div.nst',null,'ลำดับความสำคัญ'),h('div.ntedrow',null,pr),h('small',null,'ต่ำ = ช้าลงแต่ไม่ช้าเกินไป · ปกติ · สูง = ได้ก่อน'));
  const blocked=!!(r.block||r.qBlocked);
  const bk=btn(blocked?'ยกเลิกการบล็อก':'บล็อกโปรแกรมนี้',async()=>{ if(!blocked&&!await confirmBox('บล็อก '+(a.disp||a.name),'จะสร้างกฎ Windows Firewall ปิดการเชื่อมต่อขาเข้า/ขาออกของโปรแกรมนี้ทันที (ยกเลิกได้จากหน้านี้)','บล็อก')) return; ntSave(a,{block:!blocked}); setTimeout(()=>{ ntPaintRules(); ntPaint(true); },400); },blocked?'sm':'sm danger');
  const conn=h('div.nsec',null,h('div.nst',null,'การเชื่อมต่อและการปิดโปรแกรม'),h('div.ntedrow',null,bk,ntKill(a)),h('small',null,(blocked?'ตอนนี้ถูกบล็อก':'ตอนนี้อนุญาต')+' · บล็อก = ตัดเน็ตแต่โปรแกรมยังเปิดอยู่ · End task = ปิดโปรแกรมทันที'));
  box.append(speed,prio,conn);
  return box;
}
function ntQuotaForm(a){
  const q=h('div.nsec');
  q.append(h('div.nst',null,'โควตาข้อมูล'));
  if(!a||ntProtected(a)){ q.append(h('p.sub',null,a?'โปรแกรมของระบบตั้งโควตาไม่ได้':'เลือกแอปก่อน แล้วตั้งโควตาข้อมูลที่นี่')); return q; }
  const r=ntRuleOf(a.path)||{}; const gb=r.qMB>=1024&&r.qMB%1024===0;
  const amt=h('input.ntnum',{type:'number',min:1,value:r.qMB?(gb?r.qMB/1024:r.qMB):'',placeholder:'จำนวน'});
  const unit=dropdown([['MB','MB'],['GB','GB']],gb?'GB':'MB',()=>{},'หน่วย'), act=dropdown([['notify','แจ้งเตือน'],['block','ตัดการเชื่อมต่อ']],r.qAct||'notify',()=>{},'เมื่อครบ'), per=dropdown([['none','รวมตลอด'],['day','รายวัน'],['month','รายเดือน']],r.qPeriod||'none',()=>{},'รอบ');
  const apply=btn('บันทึกโควตา',()=>{ const n=Math.max(0,+amt.value||0); const mb=Math.round(unit.value==='GB'?n*1024:n); if(mb<1){ toast('ใส่จำนวนข้อมูลก่อน','bad'); return; } ntSave(a,{qOn:true,qMB:mb,qAct:act.value,qPeriod:per.value}); toast('บันทึกโควตาแล้ว'); setTimeout(ntPaintRules,500); },'sm primary');
  const off=btn('ปิดโควตา',()=>{ ntSave(a,{qOn:false}); toast('ปิดโควตาแล้ว'); setTimeout(ntPaintRules,500); },'sm');
  q.append(h('div.ntform',null,amt,unit,per,act,apply,r.qOn?off:null),h('small',null,r.qOn?'ตอนนี้ใช้ไป '+ntSize(r.used||0)+' จาก '+ntSize(r.qMB*1048576):'ยังไม่ได้ตั้งโควตา'));
  return q;
}
function ntAppHead(a){ return h('div.nthead',null,ntIco(a,40),h('div.grow',null,h('b',null,a.disp||a.name),h('small',null,a.stub?'ไม่ได้ทำงานอยู่ตอนนี้':'↓ '+ntRate(a.dl)+'  ↑ '+ntRate(a.ul)+' · '+a.n+' การเชื่อมต่อ')),...ntChips(a).map(([t,c])=>h('span.ntchip'+(c?'.'+c:''),null,t))); }
function ntPaintRules(){
  const U=nt.ui; if(!U||!U.rules.isConnected) return;
  nt.rulesAt=Date.now();
  /* แท็บ "ปรับแต่ง": เลือกแอป (มีไอคอน) + ตัวปรับ */
  const now=Date.now();
  const cands=[...nt.apps.values()].filter(a=>ntVisible(a,now)&&!ntProtected(a)).sort((x,y)=>(x.disp||x.name).localeCompare(y.disp||y.name));
  const selA=ntSelApp(); if(selA&&!cands.includes(selA)&&!ntProtected(selA)) cands.unshift(selA);
  const opts=cands.map(a=>[a.path,a.disp||a.name,a.icon||'']); if(!opts.length) opts.push(['','(ยังไม่มีแอปที่เลือกได้)','']);
  const cur=selA&&!ntProtected(selA)?selA.path:'';
  const pick=dropdown([['','— เลือกแอป —']].concat(opts),cur,v=>{ const a=v?nt.apps.get(ntKey(v)):null; ntSelect(a,false); },'เลือกแอป');
  U.editor.replaceChildren(h('div.ntpick',null,h('span.nlb',null,'โปรแกรมที่จะปรับแต่ง'),pick,h('small',null,'เลือกจากรายการ (แสดงเฉพาะแอปในตารางด้านบน) หรือกดปุ่ม ปรับแต่ง ที่แถวในตาราง')),
    ...(selA&&!ntProtected(selA)?[ntAppHead(selA),ntEditor(selA),ntQuotaForm(selA)]:[h('div.ntempty',null,'เลือกแอปเพื่อจำกัดความเร็ว ตั้งความสำคัญ ตั้งโควตา บล็อก หรือปิดโปรแกรม')]));
  /* แท็บ "โปรแกรมที่ปรับแต่ง" */
  const rs=nt.rules.filter(r=>r.kind==='app');
  const quotaRs=rs.filter(r=>r.qOn);
  const item=(r)=>{
    const a=ntStub(r), open=nt.openEd===a.key;
    const body=h('div.ntitembody',{style:open?'':'display:none'});
    if(open) body.append(ntEditor(a),ntQuotaForm(a));
    const it=h('div.ntitem'+(open?'.open':''),null,
      h('div.ntitemh',null,ntIco(a,34),h('div.grow',null,h('b',null,a.disp||a.name),h('small',null,ntRuleText(r))),
        btn(open?'ปิดการแก้ไข':'แก้ไข',()=>{ nt.openEd=open?'':a.key; ntPaintRules(); },'sm'+(open?'':' primary')),
        btn('ลบ',()=>run('nt_rule_del',r.id),'sm','trash')),body);
    return it;
  };
  const qItem=(r)=>{ const a=ntStub(r), pct=Math.min(100,Math.round(100*(r.used||0)/Math.max(1,r.qMB*1048576)));
    return h('div.ntitem',null,h('div.ntitemh',null,ntIco(a,34),h('div.grow',null,h('b',null,a.disp||a.name),h('small',null,'ใช้ไป '+ntSize(r.used||0)+' จาก '+ntSize(r.qMB*1048576)+(r.qPeriod==='day'?' ต่อวัน':r.qPeriod==='month'?' ต่อเดือน':' รวมตลอด')+' · เมื่อครบ: '+(r.qAct==='block'?'ตัดการเชื่อมต่อ':'แจ้งเตือน'))),
      btn('รีเซ็ตยอด',()=>run('nt_quota_reset',r.id),'sm')),h('div.ntbar',null,h('i',{style:'width:'+Math.max(2,pct)+'%'+(pct>=90?';background:var(--bad)':'')}))); };
  U.rules.replaceChildren(
    h('h3.nth',null,'โปรแกรมที่ปรับแต่ง',h('span.cnt',null,String(rs.length))),
    ...(rs.length?rs.map(item):[h('div.ntempty',null,'ยังไม่มีโปรแกรมที่ปรับแต่ง ไปที่แท็บ ปรับแต่ง เพื่อเลือกแอปและตั้งค่า')]),
    h('h3.nth',null,'โปรแกรมที่ถูกจำกัดข้อมูล (โควตา)',h('span.cnt',null,String(quotaRs.length))),
    ...(quotaRs.length?quotaRs.map(qItem):[h('div.ntempty',null,'ยังไม่มีโปรแกรมที่ตั้งโควตาข้อมูล')]),
    rs.length?h('div.bar',{style:'margin-top:14px'},btn('ลบการตั้งค่าทั้งหมด',async()=>{ if(await confirmBox('ลบการตั้งค่าทั้งหมด','จะลบกฎของทุกโปรแกรมและคืนความเร็วตามปกติ','ลบทั้งหมด')) run('nt_rules_clear'); },'sm danger','trash')):null);
}
function ntCheckTop(){
  const U=nt.ui; if(!U) return;
  const list=[...nt.apps.values()].filter(a=>!ntProtected(a)&&(a.tin+a.tout)>0).sort((x,y)=>(y.tin+y.tout)-(x.tin+x.tout)).slice(0,5);
  U.top.replaceChildren(); U.top.style.display='';
  U.top.append(h('div.ntdh',null,h('div.grow',null,h('b',null,'โปรแกรมที่ใช้อินเทอร์เน็ตเยอะที่สุด'),h('small',null,'นับตั้งแต่โปรแกรมเริ่มอ่านทราฟฟิก · ปรับได้ที่นี่เลย')),btn('เช็คใหม่',ntCheckTop,'sm'),btn('ปิด',()=>{ U.top.style.display='none'; },'sm')));
  if(!list.length){ U.top.append(h('p.sub',null,'ยังไม่มีข้อมูลการใช้เน็ต รอสักครู่แล้วลองใหม่')); return; }
  const max=Math.max(...list.map(a=>a.tin+a.tout));
  list.forEach((a,i)=>{ const tot=a.tin+a.tout;
    U.top.append(h('div.nttopitem',null,
      h('div.ntdh',null,h('b',null,'#'+(i+1)),ntIco(a,34),h('div.grow',null,h('b',null,a.disp||a.name),h('small',null,'รวม '+ntSize(tot)+' (↓ '+ntSize(a.tin)+' ↑ '+ntSize(a.tout)+') · ตอนนี้ ↓ '+ntRate(a.dl)+' ↑ '+ntRate(a.ul)))),
      h('div.ntbar',null,h('i',{style:'width:'+Math.max(2,Math.round(100*tot/max))+'%'})),ntEditor(a)));
  });
}
function ntView(){
  const body=h('tbody'), empty=h('div.ntempty',null,'กำลังอ่านข้อมูลการใช้เน็ตของแต่ละโปรแกรม…');
  const tot=h('span.grow.nttot'), err=h('p.ntwarn');
  const search=h('input',{type:'search',placeholder:'ค้นหาชื่อแอปหรือ PID',value:nt.filter,oninput:e=>{ nt.filter=e.target.value; ntPaint(); }});
  const allB=h('label.ntlbl',null,h('input.switch',{type:'checkbox',checked:nt.active,onchange:e=>{ nt.active=e.target.checked; ntPaint(true); }}),'แสดงแค่แอปที่กำลังใช้งานอยู่');
  const topB=btn('เช็คแอปที่ใช้เน็ตเยอะสุด',()=>ntCheckTop(),'sm primary'); const top=h('div.panel.nttop2',{style:'display:none'});
  const sortD=dropdown([['dl','เรียงตามดาวน์โหลด'],['ul','เรียงตามอัปโหลด'],['name','เรียงตามชื่อ']],nt.sort,v=>{ nt.sort=v; ntPaint(); },'เรียง');
  const table=h('div.nttable',null,h('table',null,h('thead',null,h('tr',null,['แอปพลิเคชัน','ดาวน์โหลด','อัปโหลด','สถานะกฎ',''].map(t=>h('th',null,t)))),body),empty);
  const cv=h('canvas.ntcv'), dtitle=h('b'), dsub=h('small');
  const cbody=h('tbody'), cempty=h('div.ntempty');
  const conn=h('div.nttable.sm',null,h('table',null,h('thead',null,h('tr',null,['PID','โปรโตคอล','IP ปลายทาง','พอร์ต','ต้นทาง','สถานะ','↓','↑'].map(t=>h('th',null,t)))),cbody),cempty);
  const rules=h('div.ntrules'), quota=h('div'), editor=h('div.nteditor');
  const tabs=h('div.nttabs'); const panes={};
  const mk=(id,t,el)=>{ panes[id]=el; };
  const onSw=h('input.switch',{type:'checkbox',checked:nt.on,onchange:e=>ntSetOn(e.target.checked),'aria-label':'เปิดหรือปิดการอ่านทราฟฟิกรายโปรแกรม'});
  const graph=h('div',null,h('div.ntdh',null,h('div.grow',null,dtitle,dsub),h('label.ntlbl',null,onSw,'เปิดใช้งาน'),h('span.ntleg',null,h('i.d'),'ดาวน์โหลด',h('i.u'),'อัปโหลด')),cv,h('h3',null,'การเชื่อมต่อ'),conn);
  const tunePane=h('div',null,editor); const rulesPane=h('div',null,rules);
  const sw=t=>{ nt.tab=t; graph.style.display=t==='graph'?'':'none'; tunePane.style.display=t==='tune'?'':'none'; rulesPane.style.display=t==='rules'?'':'none'; [...tabs.children].forEach(b=>b.classList.toggle('on',b.dataset.t===t)); if(t==='rules'||t==='tune') ntPaintRules(); else ntPaintDetail(); };
  [['graph','ภาพรวมและการเชื่อมต่อ'],['tune','ปรับแต่ง'],['rules','โปรแกรมที่ปรับแต่ง']].forEach(([id,t])=>tabs.append(h('button',{type:'button','data-t':id,onclick:()=>sw(id)},t)));
  const note=h('p.ntnote',null,'ตารางนี้ใช้ดูอย่างเดียว คลิกแถวเพื่อดูกราฟ หรือกดปุ่ม ปรับแต่ง เพื่อตั้งค่าในแท็บ ปรับแต่ง · แสดงโปรแกรมเหมือน Task Manager (ป้าย \u201Cห้ามปรับ\u201D = โปรแกรมระบบ ปรับไม่ได้) · โหมดเต็มใช้ตัวดักแพ็กเก็ต WinDivert นับและจำกัดได้ทั้ง TCP/UDP/IPv6 ทั้งดาวน์โหลดและอัปโหลด · ต่ำ (Low) = เหลือประมาณ 30% ของความเร็วเน็ต (เหลือ 10% เมื่อมีแอประดับสูงกำลังใช้งาน) · ปกติ = ไม่จำกัด แต่ถูกลดเหลือ 70% เมื่อมีแอประดับสูงใช้เน็ตอยู่ · สูง (High) = ไม่จำกัดและได้ความเร็วก่อน · การจำกัดทำงานเมื่อโปรแกรมนี้เปิดอยู่เท่านั้น (ปิดโปรแกรมแล้วกลับเป็นปกติ)');
  nt.ui={body,empty,tot,err,cv,dtitle,dsub,cbody,cempty,rules,quota,editor,top,sw,onSw,hover:false}; nt.rows.clear(); nt.order=[];
  table.addEventListener('mouseenter',()=>{ nt.ui.hover=true; }); table.addEventListener('mouseleave',()=>{ nt.ui.hover=false; });
  const el=h('div.ntwrap',null,h('div.panel.nttop',null,tot,search,allB,sortD,topB),top,err,table,h('div.panel.ntdetail',null,tabs,graph,tunePane,rulesPane),note);
  setTimeout(()=>{ sw(nt.tab); ntPaint(true); ntPaintRules(); },0);
  return el;
}

const VIEWS = {
  traffic:ntView,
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
    return [hero, stats,
      h('h2',null,'โหมดตามการใช้งาน'), tiles(QUICK),
      h('h2',null,'เมื่อมีปัญหา'), rows(RECOVER)];
  },
  game:gameView,
  dns(){ return [h('h2',null,'เลือก DNS'),tiles(DNS),h('h2',null,'ตรวจสอบ'),rows(DNSTOOLS)]; },
  tweaks(){
    if(!state.tweaks.length) return [empty(state.busy?'กำลังโหลดรายการ…':'ยังไม่มีรายการ'),h('div.dock',null,btn('โหลดรายการ',()=>run('tweaks'),'primary','refresh'))];
    const out=[null]; let group=null, list=null;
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
      btn('คืนค่าทั้งหมด',async()=>{ if(await confirmBox('คืนค่าทั้งหมด','จะคืนทุกรายการที่เครื่องนี้รองรับกลับเป็นค่าเริ่มต้นของ Windows (ไม่กระทบรายการที่ไม่รองรับ) แนะนำให้ทำก่อนเริ่มปรับแต่งใหม่','คืนค่า')) run('tw_revert',okIds.join(',')); },'small danger','undo'));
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
      const rec=state.drvRec[d.name], isRec=rec!=null&&rec===d.value;
      return h('div.row',null,h('span.grow',null,h('b',null,d.name),h('small',null,'ตอนนี้: '+d.value)),rec!=null?(isRec?h('span.badge.ok',null,'ตรงกับที่แนะนำ'):btn('ใช้ค่าแนะนำ: '+rec,()=>run('drv_set',d.name,rec),'small primary')):null,apply,sel);
    })) : empty(why?'ไม่รองรับ: '+why:state.busy?'กำลังโหลด…':state.drivers.length?'ไม่พบตัวเลือกที่ค้นหา':'ไม่พบตัวเลือกจากไดรเวอร์ กดโหลดใหม่');
    const noMatch=state.chk.driver===-1&&state.drivers.length&&!Object.keys(state.drvRec).length;
    const recN=Object.keys(state.drvRec).length, recTodo=state.drivers.filter(d=>state.drvRec[d.name]!=null&&state.drvRec[d.name]!==d.value).length;
    return [
      recN>0&&h('div.panel'+(recTodo?'.warn':'.good'),{style:'margin-bottom:12px'},h('b',null,recTodo?'พบ '+recTodo+' ตัวเลือกที่ปรับให้ดีขึ้นได้ (จากทั้งหมด '+recN+' ตัวที่โปรแกรมมีคำแนะนำ)':'ตั้งค่าตามคำแนะนำครบแล้ว ('+recN+' ตัวเลือก)'),h('small',{style:'display:block;color:var(--muted)'},'คำแนะนำเน้นลดดีเลย์และความไม่เสถียรของ Wi-Fi/LAN เช่น ปิดโหมดประหยัดพลังงานของการ์ด ลดการสลับ AP และเลือกย่าน 5GHz ปรับทีละตัวด้านล่าง หรือกดปุ่มด้านล่างเพื่อปรับทั้งหมด')),
      noMatch&&h('div.note.info',null,'ตัวเลือกที่โปรแกรมแนะนำไม่ตรงกับไดรเวอร์ของการ์ดนี้ แต่คุณยังปรับตัวเลือกที่การ์ดมีอยู่ทุกตัวได้ด้านล่าง (เปลี่ยนค่าแล้วกด "ตั้งค่า" การ์ดอาจหลุดสั้นๆ)'),
      h('div.bar',null,btn('ตั้งค่าที่แนะนำ',()=>run('drv_rec'),'primary','check',),btn('โหลดใหม่',()=>run('drv_load'),'','refresh'),
      btn('คืนค่าเริ่มต้น',async()=>{if(await confirmBox('คืนค่าเริ่มต้นของไดรเวอร์','จะรีเซ็ตตัวเลือกของการ์ดเครือข่ายทุกตัวกลับเป็นค่าเริ่มต้นของไดรเวอร์ การ์ดอาจหลุดสั้นๆ ระหว่างปรับ','รีเซ็ต'))run('drv_reset')},'danger','undo'),
      h('input',{type:'text',placeholder:'ค้นหาตัวเลือก…','aria-label':'ค้นหา',value:state.drvFilter,oninput:e=>{state.drvFilter=e.target.value;clearTimeout(VIEWS._t);VIEWS._t=setTimeout(()=>{render();const i=document.querySelector('#view input[type=text]');if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length)}},180)},...(why?offAttrs(why):{})})),
      h('h2',null,'ตัวเลือกของการ์ด ('+state.drivers.length+')'),list];
  },
  profiles(){
    const cur=state.wlan&&state.wlan.profile, tgt=state.wdTarget;
    const pin=(cur&&state.profiles.includes(cur))?cur:((tgt&&state.profiles.includes(tgt))?tgt:null);
    const ordered=pin?[pin,...state.profiles.filter(n=>n!==pin)]:state.profiles;
    const moreItems=n=>[
      {label:'ตั้งอันดับ 1 และเชื่อมต่อทันที',fn:()=>{state.wdTarget=n;if(!state.wd.on)setWatchdog(true);run('prof_top',n);}},
      {label:'ต่ออัตโนมัติเมื่ออยู่ในระยะ',fn:()=>run('prof_auto',n)},
      {label:'ต่อเอง (ไม่ต่ออัตโนมัติ)',fn:()=>run('prof_manual',n)},
      {label:'ตั้งเป็นเน็ตไม่จำกัด',fn:()=>run('prof_unmetered',n)},
      {label:'ดูรหัสผ่าน',fn:()=>run('prof_key',n)},
      {label:'ลบเครือข่ายนี้',danger:true,fn:async()=>{if(await confirmBox('ลบเครือข่ายนี้','จะลบ '+n+' ออกจากรายการที่บันทึกไว้ ต้องใส่รหัสผ่านใหม่ถ้าจะเชื่อมต่ออีกครั้ง','ลบ'))run('prof_del',n);}}
    ];
    return [watchdogCard(),
      h('div.bar',{style:'margin-top:18px'},btn('รีเฟรช',()=>run('prof_load'),'','refresh'),btn('รีสตาร์ทบริการ WLAN',()=>run('wlansvc'),'','power')),
      h('h2',null,'เครือข่ายที่บันทึกไว้'),
      h('p.sub',null,'กด "เชื่อมต่อ" เพื่อสลับไปใช้เครือข่ายนั้นทันที และตั้งเป็นตัวที่ระบบต่อเน็ตอัตโนมัติจะเลือกให้เมื่อหลุด · กด ⋮ เพื่อดูตัวเลือกอื่น ๆ'),
      state.profiles.length?h('div.list',null,ordered.map(n=>h('div.row',null,h('span.ico',null,icon('wifi')),
        h('span.grow',null,h('b',null,n),
          (cur===n||tgt===n)&&h('small',null,[cur===n?('กำลังเชื่อมต่อ'+(state.wlan.signal?' · สัญญาณ '+state.wlan.signal+'%':'')):null,tgt===n?'เป้าหมายต่ออัตโนมัติ':null].filter(Boolean).join(' · '))),
        h('div.actions',null,
          cur===n?h('span.badge.ok',null,'เชื่อมต่ออยู่'):btn('เชื่อมต่อ',()=>{state.wdTarget=n;if(!state.wd.on)setWatchdog(true);run('prof_connect',n);},'small primary','wifi'),
          menuButton(moreItems(n),'ตัวเลือกเพิ่มเติมของ '+n)))))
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
        btn('ตรวจแล้วตั้ง IP นี้',async()=>{if(!gate())return;if(await confirmBox('ตั้ง IP '+state.ipInput.trim(),'จะตรวจก่อนว่า IP นี้ใช้ได้ไหม ถ้าผ่านทุกข้อจึงตั้งค่าและทดสอบออกเน็ต ถ้าไม่ผ่านจะย้อนกลับเป็น IP เดิมให้อัตโนมัติ','ตั้งค่า'))run('ip_static',state.ipInput.trim())},'primary','check')));
    if(state.rec&&!state.ipInput) state.ipInput=state.rec, input.value=state.rec;
    return [tiles(items),h('h2',null,'เฉพาะกรณีจำเป็น'),fixed,state.rec&&h('small',{style:'display:block;margin-top:8px;color:var(--muted)'},'IP ที่สแกนแนะนำ: '+state.rec),
      ];
  },
  diag(){
    const L=state.dg||[], bad=L.filter(x=>x.st==='bad').length, warn=L.filter(x=>x.st==='warn').length, busy=state.dgBusy;
    const again=()=>{ state.dg=[]; state.dgFresh=true; state.dgBusy=true; render(); run('diag_all'); };
    const main=bad?L.find(x=>x.st==='bad'):L.find(x=>x.st==='warn');
    const title=busy?'กำลังวินิจฉัยเครือข่าย…':bad?'พบปัญหา '+bad+' รายการ':warn?'ใช้งานได้ แต่มี '+warn+' เรื่องที่ควรปรับ':'เครือข่ายปกติดี ไม่พบสิ่งผิดปกติ';
    const sub=busy?'ตรวจสัญญาณ ปิง DNS พร็อกซี และไดรเวอร์ ใช้เวลาประมาณ 15-30 วินาที':main?'ปัญหาหลัก: '+main.title+' — '+main.detail:'ถ้ายังรู้สึกช้า ลองดูส่วน "เครื่องมือเพิ่มเติม" ด้านล่าง เช่น ทดสอบความเร็วและสแกนช่องสัญญาณ';
    const hero=h('div.hero.dgc',null,radar(busy?'wifi':bad?'wifi':'check'),h('div.grow',null,h('h1',null,title),h('p.sub',null,sub),
      h('div.bar',{style:'margin-top:14px'},btn(busy?'กำลังตรวจ…':'วินิจฉัยใหม่',()=>{ if(!busy) again(); },busy?'':'primary','refresh'),busy?null:chkFixAll(L,again))));
    const more=h('details.dgmore',null,h('summary',null,'เครื่องมือเพิ่มเติม (ทดสอบความเร็ว สแกนช่อง รายงาน WLAN ฯลฯ)'),tiles(DIAG),channelView());
    return [hero,L.length?h('div.dgc',null,h('h2',null,'ผลการตรวจ ('+L.length+' รายการ)'),...chkList(L,'dgPage',again)):null,h('div.dgc',{style:'margin-top:18px'},more)];
  },
  speed(){ return speedView(); },
  bloat(){ return bloatView(); },
  devices(){ return devicesView(); },
  health(){
    const L=state.pre, bad=L.filter(x=>x.st==='bad').length, warn=L.filter(x=>x.st==='warn').length;
    const title=!L.length?'กำลังตรวจ…':bad?'พบปัญหา '+bad+' รายการที่ควรแก้':warn?'ใช้งานได้ มี '+warn+' รายการที่ควรดู':'เครื่องพร้อมใช้งาน';
    const hero=h('div.hero',null,radar(bad?'wifi':'check'),h('div.grow',null,h('h1',null,title),
      h('p.sub',null,'ถ้าโปรแกรมทำงานผิดปกติ กด "สร้างรายงานปัญหา" แล้วส่งไฟล์ที่ได้มา รายงานไม่มีรหัสผ่าน (MAC และชื่อผู้ใช้ถูกปิดบังให้) แต่ก่อนส่งควรเปิดดูว่ามีข้อมูลที่ไม่อยากเปิดเผยไหม เช่นชื่อ Wi-Fi'),
      h('div.bar',{style:'margin-top:14px'},btn('ตรวจใหม่',()=>{state.pre=[];state.preFresh=true;render();run('preflight')},'primary','refresh'),
        btn('สร้างรายงานปัญหา',()=>{toast('กำลังรวบรวมข้อมูล…');send({cmd:'report',text:lines.join('\r\n')})},'','file'))));
    const again=()=>{ state.pre=[]; state.preFresh=true; render(); run('preflight'); };
    const fa=chkFixAll(L,again); if(fa) hero.querySelector('.bar').append(fa);
    return [hero,h('h2',null,'ผลการตรวจ ('+L.length+')'),...(L.length?chkList(L,'prePage',again):[h('div.list',null,h('div.row',null,h('span.grow',null,h('small',null,'กำลังตรวจ…'))))])];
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
      h('h2',null,'ถ้าไม่เจอมือถือ'),
      h('div.panel',null,h('div.sub',{style:'line-height:1.9'},
        '1) ใช้สาย USB ที่ส่งข้อมูลได้ (บางเส้นชาร์จอย่างเดียว)','\n','2) ดึงแถบแจ้งเตือน เลือกโหมด USB เป็น "ถ่ายโอนไฟล์"','\n','3) เปิด ตัวเลือกนักพัฒนา → USB debugging แล้วกด "อนุญาต" ที่ป๊อปอัปบนมือถือ','\n','4) Xiaomi / Redmi / POCO: เปิด "USB debugging (Security settings)" และ "Install via USB" ด้วย','\n','5) ติดตั้งไดรเวอร์ USB ของยี่ห้อมือถือในคอม (Windows บางเครื่องต้องใช้)'),)
    ];
  },
  settings:settingsView,
  tools(){ return [h('h2',null,'สำรองและคืนค่า'),rows(BACKUP),h('h2',null,'เครื่องมือของ Windows'),tiles(WINTOOLS)]; }
};
function stateText(s){ return s==='unauthorized'?'เจอเครื่องแล้ว แต่ต้องกด "อนุญาต" บนหน้าจอมือถือ':s==='offline'?'เครื่องขึ้น offline ลองถอดแล้วเสียบสายใหม่':s==='noadb'?'ไม่พบ adb.exe':'ไม่พบมือถือ ตรวจสายและ USB debugging'; }

function groupOf(pageId){ for(const g of NAVGROUPS){ if(g[3].includes(pageId)) return g; } return null; }
function catTabs(pageId){
  const g=groupOf(pageId); if(!g) return null;
  const ids=g[3];
  return h('div.seg.cattabs',{role:'tablist','aria-label':g[1]},ids.map(id=>{
    const pg=PAGES.find(x=>x[0]===id);
    return h('button'+(id===pageId?'.on':''),{onclick:()=>goPage(id)},h('span.ico',null,icon(pg[1])),h('span',null,pg[2]));
  }));
}
function render(animate){
  const key=state.page==='game'?'quick':state.page;
  const p=state.page==='game'?['game','game','เช็คปิงเกม','เลือกเกมที่เปิดอยู่ แล้ววัดปิงไปที่เซิร์ฟเวอร์ที่เกมใช้จริง']:PAGES.find(x=>x[0]===state.page);
  const body=h('div'+(animate?'.page':''),null,h('header',null,h('h1',null,p[2]),h('p.sub',null,p[3])),catTabs(state.page==='game'?'quick':state.page),VIEWS[state.page]());
  document.querySelectorAll('.ddpop').forEach(x=>x.remove());
  const main=document.getElementById('main'), top=main.scrollTop;
  document.getElementById('view').replaceChildren(body);
  main.scrollTop=animate?0:top;
  paintBusy();
}
/* ---------- v5.2: รายการตรวจ + ปุ่มแก้ไขตอนนี้ (ใช้ร่วมกันหน้าวินิจฉัย/ตรวจระบบ) ---------- */
const FIXLBL={adb_install:'ติดตั้ง adb',fastcli_install:'ติดตั้ง fast-cli',vpn_install:'ติดตั้ง OpenVPN',proxyreset:'รีเซ็ตพร็อกซี',wlansvc:'เปิดบริการ',restartwifi:'รีเซ็ต Wi-Fi',dns_cf:'ใช้ DNS Cloudflare',channels:'สแกนช่องสัญญาณ',devmgmt:'เปิด Device Manager'};
const FIXAUTO=['adb_install','fastcli_install','proxyreset','wlansvc','restartwifi','dns_cf'];
function chkFix(x,again){
  if(!x.act||x.st==='ok') return null;
  const a=x.act, lb=x.label||FIXLBL[a]||'แก้ไขตอนนี้';
  const inst=/install/.test(a);
  return btn(inst?lb:'แก้ไขตอนนี้: '+lb,async()=>{
    if(a.startsWith('page:')){ goPage(a.slice(5)); return; }
    if(a==='vpn_install'){ send({cmd:'vpn_install'}); return; }
    if(!inst&&['proxyreset','restartwifi','wlansvc','dns_cf'].includes(a)&&!(await confirmBox(lb,x.title+'\n\n'+x.detail,lb))) return;
    run(a); if(FIXAUTO.includes(a)) setTimeout(again,a==='adb_install'||a==='fastcli_install'?9000:3500);
  },inst?'small':'small primary',inst?'download':'bolt');
}
const pgBtn=(l,f,dis)=>{ const b=btn(l,f,'small'); if(dis) b.disabled=true; return b; };
function chkList(L,pk,again){
  const ord={bad:0,warn:1,ok:2}, sorted=[...L].sort((a,b)=>ord[a.st]-ord[b.st]);
  const per=6, pages=Math.max(1,Math.ceil(sorted.length/per)); if(state[pk]>=pages) state[pk]=pages-1; const pg=state[pk]||0;
  const bd={ok:['ok','ปกติ'],warn:['warn','ควรดู'],bad:['bad','มีปัญหา']};
  const cards=sorted.slice(pg*per,pg*per+per).map(x=>h('div.row.chk.'+x.st,null,h('span.ico',null,icon(x.st==='ok'?'check':x.st==='bad'?'x':'info')),
    h('span.grow',null,h('b',null,x.title),x.grp?h('small',null,x.grp):null,h('small',null,x.detail+(x.fix?' — '+x.fix:''))),chkFix(x,again),h('span.badge.'+bd[x.st][0],null,bd[x.st][1])));
  const nav=pages>1?h('div.bar',{style:'justify-content:center;margin-top:12px'},pgBtn('ก่อนหน้า',()=>{state[pk]=pg-1;render();},pg===0),h('span.sub',null,'หน้า '+(pg+1)+' / '+pages),pgBtn('ถัดไป',()=>{state[pk]=pg+1;render();},pg>=pages-1)):null;
  return [h('div.list',null,...cards),nav];
}
function chkFixAll(L,again){
  const todo=[...new Set(L.filter(x=>x.st!=='ok'&&FIXAUTO.includes(x.act)).map(x=>x.act))];
  if(!todo.length) return null;
  return btn('แก้ไขทั้งหมดที่แก้ได้ ('+todo.length+')',async()=>{
    if(!(await confirmBox('แก้ไขทั้งหมด','จะทำตามลำดับนี้: '+todo.map(a=>FIXLBL[a]).join(' → ')+(todo.includes('restartwifi')?'\n\nการรีเซ็ต Wi-Fi อาจทำให้เน็ตหลุดสั้นๆ':''),'แก้ไขทั้งหมด'))) return;
    todo.forEach((a,i)=>setTimeout(()=>run(a),i*6000)); setTimeout(again,todo.length*6000+3000);
  },'primary','bolt');
}
/* ---------- v5.3: Bufferbloat ---------- */
function bbGrade(inc){ return inc<30?'A':inc<60?'B':inc<150?'C':inc<300?'D':'F'; }
function bloatView(){
  const B=state.bb, busy=B.run;
  const hero=h('div.hero.dgc',null,radar(busy?'wifi':'pulse'),h('div.grow',null,
    h('h1',null,busy?'กำลังทดสอบ…':B.res?'ผลทดสอบ Bufferbloat: เกรด '+B.worst:'ทดสอบ Bufferbloat'),
    h('p.sub',null,busy?(B.msg||'กรุณารอ ประมาณ 25 วินาที และอย่าเปิดโปรแกรมที่ใช้เน็ตอยู่'):B.res?B.verdict:'วัดว่าปิงพุ่งขึ้นเท่าไรเมื่อเน็ตถูกใช้เต็มท่อ (ดาวน์โหลดและอัปโหลด) ถ้าพุ่งมาก เกมจะกระตุกเวลามีคนโหลดไฟล์หรืออัปรูป ใช้เวลาประมาณ 25 วินาที'),
    h('div.bar',{style:'margin-top:14px'},btn(busy?'กำลังทดสอบ…':B.res?'ทดสอบใหม่':'เริ่มทดสอบ',()=>{ if(busy) return; B.run=true; B.res=null; B.msg=''; render(); run('bloat_run'); },'primary','pulse'))));
  const out=[hero];
  if(B.res){
    const r=B.res, row=(t,v,g)=>h('div.row',null,h('span.grow',null,h('b',null,t),h('small',null,v)),h('span.badge.'+(g<='B'?'ok':g==='C'?'warn':'bad'),null,'เกรด '+g));
    out.push(h('div.dgc',null,h('h2',null,'รายละเอียด'),h('div.list',null,
      h('div.row',null,h('span.grow',null,h('b',null,'ปิงตอนเน็ตว่าง'),h('small',null,r.idle+' ms'))),
      row('ตอนดาวน์โหลดเต็มท่อ','ปิงเฉลี่ย '+r.dl+' ms (สูงสุด '+r.dlMax+' ms, หาย '+r.dlLoss+'%) · เพิ่มขึ้น '+r.dInc+' ms',bbGrade(r.dInc)),
      row('ตอนอัปโหลดเต็มท่อ','ปิงเฉลี่ย '+r.ul+' ms (สูงสุด '+r.ulMax+' ms, หาย '+r.ulLoss+'%) · เพิ่มขึ้น '+r.uInc+' ms',bbGrade(r.uInc))),
      B.worst>'B'?h('div.list',{style:'margin-top:14px'},h('div.row.chk.warn',null,h('span.grow',null,h('b',null,'วิธีแก้'),
        h('small',null,'1) ที่เราท์เตอร์: เปิด QoS / Smart Queue (SQM, fq_codel หรือ CAKE) แล้วตั้งความเร็วรวมต่ำกว่าที่ได้จริงประมาณ 10%'),
        h('small',null,'2) หาโปรแกรมที่โหลด/อัปโหลดอยู่ในเครื่อง แล้วจำกัดความเร็วในหน้า "คุมเน็ตรายโปรแกรม" (ตั้งเป็นลำดับต่ำ)'),
        h('small',null,'3) ถ้าเราท์เตอร์ไม่มี QoS ให้ลดความเร็วโปรแกรมที่โหลดหนักลงเอง หรือใช้สาย LAN เล่นเกม')),
        btn('ไปหน้าคุมเน็ต',()=>goPage('traffic'),'small primary','pulse'))):null));
  }
  return out;
}
function goPage(id){
  if(state.page==='traffic'&&id!=='traffic') ntLeave();
  if(id==='traffic'&&state.page!=='traffic') ntEnter();
  state.page=id; renderNav(); render(true);
  if(id==='quality') run('hist_load',state.histHours);
  if(id==='settings') send({cmd:'autostart',a1:'query'});
  if(id==='vpn'){ run('vpn_env'); vpnLoad(); }
  if(id==='speed'){ state.spd.hist=state.spd.hist; run('speed_hist'); }
  if(id==='devices'&&!state.dev.scanning){ state.dev.fresh=true; run('dev_list'); }
  if(id==='health'){ state.pre=[]; state.preFresh=true; run('preflight'); }
  if(id==='diag'){ state.dg=[]; state.dgFresh=true; state.dgBusy=true; run('diag_all'); }
}
function renderNav(){
  const cur=state.page==='game'?'quick':state.page;
  const mkItem=(id,i)=>{ const p=PAGES.find(x=>x[0]===id); return h('button.item'+(id===cur?'.on':''),{title:p[2],style:'--i:'+(i||0),onclick:()=>goPage(id)},h('span.ni',null,icon(p[1])),h('span.label',null,p[2])); };
  const items=[h('div.brand',null,h('span.logo',null,wbLogo()),h('div',null,h('b',null,'WiFi Booster Pro'),h('small',null,'เร่งความเร็ว Wi-Fi')))];
  NAVTOP.forEach(id=>items.push(mkItem(id)));
  for(const [gid,title,ic,ids] of NAVGROUPS){
    const has=ids.includes(cur);
    const firstId=ids[0];
    items.push(h('button.item.navcat'+(has?'.on':''),{title,onclick:()=>goPage(has?cur:firstId)},h('span.ni',null,icon(ic)),h('span.label',null,title)));
  }
  NAVLAST.forEach(id=>items.push(mkItem(id)));
  items.push(h('div.card-adapter',null,h('span.dot'+(state.up?'.up':'')),state.adapter||'กำลังตรวจการ์ดเครือข่าย…',
    (state.wd.on||state.mon.on)&&h('div',{style:'margin-top:6px;color:var(--ok)'},'ทำงานเบื้องหลัง: '+[state.wd.on&&'ต่อ Wi-Fi',state.mon.on&&'บันทึกเน็ต'].filter(Boolean).join(' · '))));
  document.getElementById('nav').replaceChildren(...items);
}

/* ---------- ข้อความจากโปรแกรม ---------- */
function onLine(line){
  if(!line.startsWith('@@')){ if(line.trim()){ if(line.startsWith('✘')) state.failed=true; log(line); if(state.busy) prog.line=line.replace(/^[=\s]+|[=\s]+$/g,''); } return; }
  const [type,...f]=line.slice(2).split('\t');
  if(type.startsWith('NT')){ ntLine(type,f); return; }
  if(type==='GM'||type==='GMH'){ gmLine(type,f); return; }
  if(type==='ADAPTER'){ state.adapter=f[0]; state.up=f[1]==='Up'; renderNav(); }
  else if(type==='VPNENV'){ state.vpn.env={path:f[0],ver:f[1],drv:+f[2],conn:f[3]==='1'}; if(state.page==='vpn') render(); }
  else if(type==='VPNGEO'){ state.vpn.geo[f[0]]={ip:f[1],cc:f[2],country:f[3]}; if(state.page==='vpn'&&!state.vpn.geoTimer){ state.vpn.geoTimer=setTimeout(()=>{state.vpn.geoTimer=0; if(state.page==='vpn') render();},400); } }
  else if(type==='VPNPING'){ if(f[6]) state.vpn.geo[f[0]]={ip:f[1],cc:f[5],country:f[6]}; state.vpn.ping[f[0]]={ip:f[1],ms:+f[2],loss:+f[3],how:f[4],cc:f[5],country:f[6]}; if(state.page==='vpn'&&!state.vpn.pingTimer){ state.vpn.pingTimer=setTimeout(()=>{state.vpn.pingTimer=0; if(state.page==='vpn') render();},250); } }
  else if(type==='VPNP'){ if(state.vpnFresh){ state.vpn.profiles=[]; state.vpnFresh=false; } state.vpn.profiles.push({name:f[0],auth:f[1]==='1',remote:f[2],blocked:f[3]?f[3].split(','):[],ext:f[4]?f[4].split(','):[]}); }
  else if(type==='VPN'){ const v=state.vpn; v.st=f[0]; v.msg=f[2]||''; if(f[0]==='connected'){ v.ip=f[1]; v.pub=f[2]; v.msg=''; v.t0=Date.now(); } if(f[0]==='connected'){ v.retry=0; v.tried=new Set(); } if(f[0]==='ended'||f[0]==='autherr'){ v.pub=''; v.ip=''; } renderNav(); if(state.page==='vpn') render(); if(f[0]==='ended'||f[0]==='error') vpnAutoRetry(); }
  else if(type==='BBP'){ state.bb.msg=f[1]; if(f[0]==='x'){ state.bb.run=false; } if(state.page==='bloat') render(); }
  else if(type==='BBRES'){ const b=state.bb, v=f.map(Number); b.run=false;
    if(v[0]>=0){ const r={idle:v[0],dl:v[1],dlMax:v[2],dlLoss:v[3],ul:v[4],ulMax:v[5],ulLoss:v[6]}; r.dl=r.dl<0?2000:r.dl; r.ul=r.ul<0?2000:r.ul; r.dInc=Math.max(0,r.dl-r.idle); r.uInc=Math.max(0,r.ul-r.idle);
      const g1=bbGrade(r.dInc), g2=bbGrade(r.uInc); b.worst=g1>g2?g1:g2; b.res=r;
      b.verdict=b.worst<='B'?'ดีมาก ปิงแทบไม่เปลี่ยนตอนเน็ตเต็มท่อ เกมจะไม่กระตุกเวลามีคนโหลดไฟล์':'ปิงพุ่งขึ้น '+Math.max(r.dInc,r.uInc)+' ms ตอนเน็ตเต็มท่อ ('+(r.uInc>r.dInc?'ตอนอัปโหลดแย่สุด':'ตอนดาวน์โหลดแย่สุด')+') นี่คือสาเหตุที่เกมกระตุกเวลามีคนโหลดหนัก'; }
    if(state.page==='bloat') render(); }
  else if(type==='DG'){ if(state.dgFresh){ state.dg=[]; state.dgFresh=false; } state.dg.push({key:f[0],grp:f[1],st:f[2],title:f[3],detail:f[4],act:f[5],label:f[6]}); }
  else if(type==='DGEND'){ state.dgBusy=false; if(state.page==='diag') render(); }
  else if(type==='PRE'){ if(state.preFresh){ state.pre=[]; state.preFresh=false; } state.pre.push({key:f[0],st:f[1],title:f[2],detail:f[3],fix:f[4],act:f[5]}); if(state.page==='health'&&!state.preTimer){ state.preTimer=setTimeout(()=>{state.preTimer=0; if(state.page==='health') render();},200); } }
  else if(type==='VG'){ const g=state.vpn.vg; if(g.fresh){ g.list=[]; g.fresh=false; } g.list.push({ip:f[0],cc:f[1],cn:f[2],ping:+f[3],mbps:+f[4],score:+f[5],ses:+f[6],days:+f[7],log:f[8]||''}); if(state.page==='vpn'&&state.vpn.tab==='vg'&&!g.t){ g.t=setTimeout(()=>{g.t=0; if(state.page==='vpn'&&state.vpn.tab==='vg') render();},300); } }
  else if(type==='VGMETA'){ const g=state.vpn.vg; g.loading=false; g.fresh=false; g.meta={n:+f[0],src:f[1],age:f[2]||''}; if(+f[0]===0) toast('โหลดรายชื่อ VPN Gate ไม่ได้ (เว็บอาจถูกบล็อกในเครือข่ายนี้)','bad'); if(state.page==='vpn') render(); }
  else if(type==='KS'){ state.vpn.ks={st:f[0],msg:f[1]||''}; if(f[0]==='error') toast(f[1],'bad'); else if(f[0]==='off'&&state.vpn.ksAsked){ state.vpn.ksAsked=false; toast('คืนค่าไฟร์วอลล์แล้ว'); } renderNav(); if(state.page==='vpn') render(); }
  else if(type==='DNSLEAK'){ state.vpn.leak={st:f[0],rip:f[1],rcc:f[2],risp:f[3],ecc:f[4],eisp:f[5],why:f[6]||''}; if(state.page==='vpn') render(); }
  else if(type==='SPD'){ const s=state.spd;
    if(f[0]==='phase'){ s.st='run'; s.phase=f[1]; s.pc=0; if(f[1]==='ping'){ s.now=0; } }
    else if(f[0]==='ping'){ s.ping=+f[1]; s.jit=+f[2]; s.how=f[3]; }
    else if(f[0]==='tick'){ s.phase=f[1]; s.now=+f[2]; s.pc=+f[3]; if(f[1]==='down') s.down=+f[2]; if(f[1]==='up') s.up=+f[2]; }
    else if(f[0]==='result'){ s.st='done'; s.down=+f[1]; s.up=+f[2]; s.ping=+f[3]; s.jit=+f[4]; s.loaded=+f[5]; s.grade=f[6]; s.now=0; run('speed_hist'); }
    else if(f[0]==='server'){ s.server=f[1]; }
    else if(f[0]==='have'){ s.have=s.have||{}; s.have[f[1]]=f[2]==='1'; s.checking=false; if(s.have[f[1]]&&f[1]===s.prov){ s.unavail=''; s.unavailMsg=''; if(s.autoRun){ s.autoRun=false; startSpeed(); return; } } render(); }
    else if(f[0]==='unavail'){ s.autoRun=false; s.have=s.have||{}; s.have[f[1]]=false; s.checking=false; s.st='idle'; s.unavail=f[1]; s.unavailMsg=f[2]||''; render(); }
    else if(f[0]==='error'){ s.st='err'; s.err=f[1]; }
    if(state.page==='speed') speedPaint(); }
  else if(type==='SPDH'){ const s=state.spd; if(!s.histFresh){ s.hist=[]; s.histFresh=true; setTimeout(()=>{ s.histFresh=false; if(state.page==='speed'&&s.st!=='run') render(); },400); } s.hist.push({t:f[0],d:+f[1],u:+f[2],p:+f[3],j:+f[4]}); }
  else if(type==='DEV'){ const d=state.dev; if(d.fresh){ d.list=[]; d.fresh=false; } d.list.push({ip:f[0],mac:f[1],host:f[2],gw:f[3]==='1',me:f[4]==='1',name:f[5],vendor:f[6],rnd:f[7]==='1',isNew:f[8]==='1'}); if(state.page==='devices'&&!d.t){ d.t=setTimeout(()=>{ d.t=0; if(state.page==='devices') render(); },250); } }
  else if(type==='DEVMETA'){ const d=state.dev; d.scanning=false; d.vend=false; d.meta={n:+f[0],newN:+f[1],first:f[2]==='1',my:f[3],pl:f[4]}; if(state.page==='devices') render(); }
  else if(type==='DEVERR'){ const d=state.dev; d.scanning=false; d.err=f[0]; toast(f[0],'bad'); if(state.page==='devices') render(); }
  else if(type==='UPDDL'){ state.updl={st:f[0],tag:f[1],msg:f[2]}; state.updBusy=false; if(f[0]==='ok'){ toast('กำลังติดตั้ง '+f[1]+' …'); send({cmd:'upd_apply'}); } else toast(f[2],'bad'); if(state.page==='settings') render(); }
  else if(type==='LINK'){ state.link={mode:f[0],kind:f[1],name:f[2]}; }
  else if(type==='LADP'){ state.ladp[f[0]]={name:f[1],desc:f[2],status:f[3],speed:f[4],duplex:f[5]}; }
  else if(type==='UPD'){ state.upd={cur:f[0],latest:f[1],url:'',newer:f[3]==='1',err:f[4]||''}; const quiet=state.updSilent; state.updSilent=false;
    if(state.upd.newer&&!state.updBusy){
      state.updAsked=state.upd.latest;
      if(quiet){ state.updBusy=true; state.updl=null; toast('พบเวอร์ชันใหม่ '+state.upd.latest+' กำลังอัปเดตให้อัตโนมัติ…'); run('upd_install'); }
      else askUpdate();
    }
    if(state.page==='settings') render(); }
  else if(type==='TWEAK') state.tweaks.push({id:f[0],group:f[1],name:f[2],risk:f[3],desc:f[4]});
  else if(type==='STATUS') state.status[f[0]]=f[1]==='1';
  else if(type==='SUPPORT') state.support[f[0]]={ok:f[1]==='1',why:f[2]||''};
  else if(type==='PRESET') state.presets[f[0]]=f[1].split(',');
  else if(type==='CAP') state.caps[f[0]]={ok:f[1]==='1',note:f[2]||''};
  else if(type==='CHK') state.chk[f[0]]=Number(f[1]);
  else if(type==='DRVREC') state.drvRec[f[0]]=f[1];
  else if(type==='DRV') state.drivers.push({name:f[0],value:f[1],options:f.slice(2).filter(Boolean)});
  else if(type==='PROF') state.profiles.push(f[0]);
  else if(type==='WLAN') state.wlan={connected:f[0]==='1',profile:f[1],signal:f[2]};
  else if(type==='WTARGET') state.wdTarget=f[0]||'';
  else if(type==='REC'){ state.rec=f[0]; state.ipInput=f[0]; }
  else if(type==='STEP') state.steps.push({group:f[0],state:f[1],label:f[2],detail:f[3]||''});
  else if(type==='RESULT') state.res={ok:+f[0],skip:+f[1],fail:+f[2]};
  else if(type==='GAME') state.games.push({pid:f[0],name:f[1],title:f[2],n:Number(f[3])});
  else if(type==='GPING'){ prog.real=Number(f[3])/Number(f[4]); const g=state.gping[f[0]]||(state.gping[f[0]]={label:f[2],s:[]}); g.s.push(Number(f[1])); if(state.page==='game') render(); }
  else if(type==='GSUM') state.gsum={worst:Number(f[0]),verdict:f[1],mode:f[2]};
  else if(type==='PHONE') state.phone={state:f[0],serial:f[1],model:f[2],android:f[3],installed:f[4]==='1',granted:f[5]==='1'};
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
  if(SHOW_RESULT.includes(action)&&state.steps.length){ state.last={name:nameOf(action),steps:state.steps.slice(),res:state.res}; showResultPopup(); }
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
  else if(m.t==='bg'){ applyBgImage(m.s); if(state.page==='settings') render(); }
  else if(m.t==='picked_vpn'){ const files=(m.files||[]).map(x=>({__native:true,name:x.name,size:x.size||0,text:x.text!=null?x.text:null,b64:x.b64||''})); if(!files.length) toast('ไม่ได้เลือกไฟล์','warn'); else importOvpn(files); }
  else if(m.t==='bg_pick_err'){ toast(m.s||'เลือกรูปไม่สำเร็จ','bad'); }
  else if(m.t==='vpn_installed'){ if(m.s==='ok') toast('ติดตั้ง OpenVPN แล้ว'); else toast('ติดตั้ง OpenVPN ไม่สำเร็จ','bad'); run('vpn_env'); }
  else if(m.t==='vpn_end'){ if(state.vpn.st!=='idle'&&state.vpn.st!=='autherr'&&state.vpn.st!=='error'){ state.vpn.st='idle'; state.vpn.pub=''; state.vpn.ip=''; } renderNav(); if(state.page==='vpn') render(); }
  else if(m.t==='mon_end'){ if(state.mon.on){ state.mon.on=false; if(state.page==='quality'&&!state.busy) render(); } }
  else if(m.t==='wd_end'){ if(state.wd.on){ state.wd.state='error'; state.wd.msg='ระบบหยุดทำงาน กดเปิดใหม่'; state.wd.on=false; renderNav(); if(state.page==='profiles'&&!state.busy) render(); } }
});

fxApply(); applyBgImage();
renderNav(); render(true); drawerHead();
/* หน้าเตรียมความพร้อมกลางจอ: ปิดเมื่องานเริ่มต้นเสร็จ (อย่างน้อย 1.3 วินาที ไม่เกิน 9 วินาที) */
(function(){
  const el=document.getElementById('splash'); if(!el) return; try{ const sl=document.getElementById('splashLogo'); if(sl&&!sl.firstChild) sl.append(wbLogo()); }catch(e){}
  const msgs=['กำลังเตรียมความพร้อมโปรแกรม','ตรวจการ์ดเน็ตและการเชื่อมต่อ','โหลดการตั้งค่าของคุณ','เกือบพร้อมแล้ว'];
  const t0=Date.now(); let k=0; const m=document.getElementById('splashMsg');
  const mt=setInterval(()=>{ k=Math.min(k+1,msgs.length-1); if(m) m.textContent=msgs[k]; },1100);
  const chk=setInterval(()=>{ const el_=Date.now()-t0; if((el_>1300&&!state.busy)||el_>9000){ clearInterval(chk); clearInterval(mt); el.classList.add('gone'); setTimeout(()=>el.remove(),600); } },150);
})();
['info','caps','tweaks','drv_load','prof_load','nt_rules_list'].forEach(a=>run(a));
/* ถ้าเคยเปิด Watchdog ไว้ ให้กลับมาทำงานต่อ */
(function(){ const t=setInterval(()=>{ if(state.chk.monitor===1&&!state.mon.on){ state.mon.on=true; send({cmd:'mon_start',a1:'30'}); }
  if(state.chk.watchdog!==undefined){ clearInterval(t); if(state.chk.watchdog===1&&!state.wd.on){ state.wd.on=true; state.wd.state='start'; send({cmd:'wd_start',a1:state.wd.interval}); renderNav(); } } },600); setTimeout(()=>clearInterval(t),30000); })();

(function(){
  const P=window.__prefs||{};
  setTimeout(()=>run('ks_recover'),1500); setTimeout(()=>run('vpn_guifix'),4000);
  if(P['update.auto']!=='0'){
    setTimeout(()=>{ state.updSilent=true; run('upd_check'); },5000);
  }
})();
