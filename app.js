(()=>{
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
let S={};try{S=JSON.parse(localStorage.getItem('md')||'{}')}catch(e){}
const save=()=>{try{localStorage.setItem('md',JSON.stringify(S))}catch(e){}};
const pad=n=>String(n).padStart(2,'0');

function show(id){$$('.view').forEach(v=>v.classList.toggle('active',v.id===id));$$('#nav button').forEach(b=>b.classList.toggle('on',b.dataset.go===id));}
$$('[data-go]').forEach(b=>b.onclick=()=>show(b.dataset.go));

/* Clock and ride timer */
const T={run:false,dist:0,ms:0,since:0,last:null};
function tick(){
  const d=new Date();
  $('#clock').textContent=pad(d.getHours())+':'+pad(d.getMinutes());
  $('#date').textContent=d.toLocaleDateString([], {weekday:'long',day:'numeric',month:'long'});
  const ms=T.ms+(T.run?Date.now()-T.since:0),s=Math.floor(ms/1000);
  $('#dur').textContent=pad(Math.floor(s/3600))+':'+pad(Math.floor(s/60)%60)+':'+pad(s%60);
}
setInterval(tick,1000);tick();

/* Connection and battery */
function net(){const c=navigator.connection;$('#netStat').textContent=navigator.onLine?('Online'+(c&&c.effectiveType?' '+c.effectiveType.toUpperCase():'')):'Offline';}
addEventListener('online',()=>{net();weather()});addEventListener('offline',net);net();
if(navigator.getBattery){navigator.getBattery().then(b=>{const u=()=>$('#batStat').textContent=Math.round(b.level*100)+'%'+(b.charging?' charging':'');u();b.onlevelchange=u;b.onchargingchange=u;}).catch(()=>$('#batStat').textContent='Not available');}
else $('#batStat').textContent='Not supported';

/* Weather (Open-Meteo, no key) */
const WC={0:'Clear',1:'Mostly clear',2:'Partly cloudy',3:'Overcast',45:'Fog',48:'Fog',51:'Light drizzle',53:'Drizzle',55:'Heavy drizzle',61:'Light rain',63:'Rain',65:'Heavy rain',80:'Showers',81:'Showers',82:'Heavy showers',95:'Thunderstorm',96:'Thunderstorm',99:'Thunderstorm'};
function drawW(w,old){$('#wTemp').textContent=Math.round(w.t)+'°C';$('#wDesc').textContent=(WC[w.c]||'Unknown')+', wind '+Math.round(w.w)+' km/h'+(old?' (saved)':'');}
if(S.w)drawW(S.w,true);
let pos=S.pos||null;
async function weather(){
  if(!pos||!navigator.onLine)return;
  try{
    const r=await fetch('https://api.open-meteo.com/v1/forecast?latitude='+pos.lat.toFixed(2)+'&longitude='+pos.lon.toFixed(2)+'&current=temperature_2m,weather_code,wind_speed_10m');
    const j=(await r.json()).current;S.w={t:j.temperature_2m,c:j.weather_code,w:j.wind_speed_10m};save();drawW(S.w,false);
  }catch(e){}
}
function remember(lat,lon){pos={lat,lon};S.pos=pos;save();}
setInterval(weather,900000);weather();

/* Navigation */
function renderRecent(){const r=$('#recent');r.innerHTML='';(S.recent||[]).forEach(t=>{const b=document.createElement('button');b.className='btn';b.textContent=t;b.onclick=()=>{$('#dest').value=t;goMaps()};r.appendChild(b);});}
function goMaps(){
  const q=$('#dest').value.trim();if(!q){$('#dest').focus();return;}
  S.recent=[q,...(S.recent||[]).filter(x=>x!==q)].slice(0,4);save();renderRecent();
  window.open('https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(q)+'&travelmode=two-wheeler','_blank');
}
$('#go').onclick=goMaps;$('#dest').addEventListener('keydown',e=>{if(e.key==='Enter')goMaps()});renderRecent();

/* GPS */
let watch=null,gpsHeading=null,compassHeading=null,speedKmh=null;
function gps(txt,cls,note){[$('#gpsStat'),$('#gpsMini')].forEach(e=>{e.textContent=txt;e.className='pill '+cls});if(note!==undefined)$('#gpsNote').textContent=note;}
function hav(a,b){const R=6371000,r=Math.PI/180,dl=(b.latitude-a.latitude)*r,dn=(b.longitude-a.longitude)*r,x=Math.sin(dl/2)**2+Math.cos(a.latitude*r)*Math.cos(b.latitude*r)*Math.sin(dn/2)**2;return 2*R*Math.asin(Math.sqrt(x));}
function onPos(p){
  const c=p.coords,acc=c.accuracy;
  speedKmh=(c.speed!=null&&!isNaN(c.speed))?Math.max(0,c.speed*3.6):null;
  $('#speed').textContent=speedKmh==null?'--':Math.round(speedKmh<2?0:speedKmh);
  gps(acc<=20?'GPS good':acc<=50?'GPS fair':'GPS weak',acc<=20?'ok':'warn','Accuracy about '+Math.round(acc)+' m');
  if(T.run&&T.last&&acc<=30){const d=hav(T.last,c);if(d>=4&&d<500){T.dist+=d;$('#trip').textContent=(T.dist/1000).toFixed(1)+' km';}}
  T.last=c;remember(c.latitude,c.longitude);
  if(c.heading!=null&&!isNaN(c.heading)&&speedKmh>5){gpsHeading=c.heading;drawHeading();}
  if(!S.w)weather();
}
function onErr(e){
  if(e.code===1){gps('Denied','bad','Location is blocked. Allow it in Chrome: lock icon, Permissions, Location.');stopGPS();}
  else if(e.code===2){gps('No signal','bad','Position unavailable. Move to open sky.');}
  else gps('Searching','warn','Waiting for a GPS fix…');
}
function startGPS(){
  if(!('geolocation' in navigator)){gps('Unsupported','bad','This browser has no GPS support.');return;}
  if(watch!==null)return;gps('Searching','warn','Waiting for a GPS fix…');$('#gpsBtn').textContent='GPS on';
  watch=navigator.geolocation.watchPosition(onPos,onErr,{enableHighAccuracy:true,maximumAge:0,timeout:20000});
  startCompass();
}
function stopGPS(){if(watch!==null)navigator.geolocation.clearWatch(watch);watch=null;speedKmh=null;$('#speed').textContent='--';$('#gpsBtn').textContent='Enable GPS';}
$('#gpsBtn').onclick=()=>watch===null?startGPS():(stopGPS(),gps('GPS off','',"GPS stopped."));

/* Compass: GPS heading while moving, otherwise device sensor */
const DIR=['N','NE','E','SE','S','SW','W','NW'];
function drawHeading(){
  const h=(speedKmh>5&&gpsHeading!=null)?gpsHeading:compassHeading;
  if(h==null){$('#card').textContent='--';$('#deg').textContent='Not supported';return;}
  $('#needle').style.transform='rotate('+h+'deg)';
  $('#card').textContent=DIR[Math.round(h/45)%8];$('#deg').textContent=Math.round(h)+'°';
}
let compassOn=false;
function startCompass(){
  if(compassOn)return;compassOn=true;
  const h=e=>{let a=null;if(e.webkitCompassHeading!=null)a=e.webkitCompassHeading;else if(e.absolute&&e.alpha!=null)a=(360-e.alpha)%360;if(a!=null){compassHeading=a;drawHeading();}};
  addEventListener('deviceorientationabsolute',h,true);addEventListener('deviceorientation',h,true);
  setTimeout(drawHeading,3000);
}

/* Trip controls */
$('#tStart').onclick=()=>{
  if(!T.run){T.run=true;T.since=Date.now();T.last=null;$('#tStart').textContent='Pause trip';if(watch===null)startGPS();}
  else{T.ms+=Date.now()-T.since;T.run=false;$('#tStart').textContent='Resume trip';}
};
$('#tReset').onclick=()=>{T.run=false;T.dist=0;T.ms=0;T.last=null;$('#trip').textContent='0.0 km';$('#tStart').textContent='Start trip';tick();};

/* Music: local files with Media Session */
const au=$('#audio');let list=[],idx=0;
function load(i){
  if(!list.length)return;idx=(i+list.length)%list.length;au.src=list[idx].url;
  $('#track').textContent=list[idx].name;
  if('mediaSession' in navigator)navigator.mediaSession.metadata=new MediaMetadata({title:list[idx].name,artist:'MOTODRIVE'});
  au.play().catch(()=>{});
}
$('#files').onchange=e=>{list=[...e.target.files].map(f=>({name:f.name.replace(/\.[^.]+$/,''),url:URL.createObjectURL(f)}));if(list.length)load(0);};
const toggle=()=>{if(!au.src)return;au.paused?au.play():au.pause();};
$('#play').onclick=toggle;$('#prev').onclick=()=>load(idx-1);$('#next').onclick=()=>load(idx+1);
au.onplay=()=>$('#play').innerHTML='&#9208;';au.onpause=()=>$('#play').innerHTML='&#9654;';au.onended=()=>load(idx+1);
if('mediaSession' in navigator){[['play',()=>au.play()],['pause',()=>au.pause()],['previoustrack',()=>load(idx-1)],['nexttrack',()=>load(idx+1)]].forEach(([a,f])=>{try{navigator.mediaSession.setActionHandler(a,f)}catch(e){}});}

/* Settings */
function theme(t){document.documentElement.dataset.theme=t;$('#theme').textContent=t==='day'?'Day':'Night';document.querySelector('meta[name=theme-color]').content=t==='day'?'#f2f1ee':'#0b0b0c';S.theme=t;save();}
$('#theme').onclick=()=>theme(S.theme==='day'?'night':'day');theme(S.theme||'night');
$('#fs').onclick=()=>{if(document.fullscreenElement)document.exitFullscreen();else if(document.documentElement.requestFullscreen)document.documentElement.requestFullscreen().catch(()=>{});else $('#fs').textContent='Unsupported';};
document.addEventListener('fullscreenchange',()=>$('#fs').textContent=document.fullscreenElement?'Exit':'Enter');
let lock=null;
async function wake(on){
  if(!('wakeLock' in navigator)){$('#wake').textContent='Unsupported';return;}
  try{if(on){lock=await navigator.wakeLock.request('screen');lock.onrelease=()=>{lock=null};}else if(lock){await lock.release();lock=null;}S.wake=on;save();$('#wake').textContent=on?'On':'Off';}catch(e){$('#wake').textContent='Blocked';}
}
$('#wake').onclick=()=>wake(!S.wake);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&S.wake&&!lock)wake(true);});
if(S.wake)wake(true);
function perm(){
  if(!navigator.permissions)return;
  navigator.permissions.query({name:'geolocation'}).then(p=>{
    const u=()=>{$('#perm').textContent=p.state;$('#permHelp').textContent=p.state==='denied'?'Blocked. In Chrome tap the lock icon by the address bar, then Permissions, then Location, then Allow.':'';if(p.state==='granted'&&watch===null)startGPS();};
    u();p.onchange=u;
  }).catch(()=>{});
}
$('#permBtn').onclick=()=>{startGPS();perm();};perm();

if('serviceWorker' in navigator)addEventListener('load',()=>navigator.serviceWorker.register('service-worker.js').catch(()=>{}));
})();
