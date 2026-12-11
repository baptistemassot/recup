/* Synchronisation Récup / Mesure entre appareils.
   Les données sont rangées dans Supabase sous une clé = hash du code de synchronisation.
   Sans le code, rien n'est lisible ni modifiable. */
(function(){
const URL_='https://faqiigfvexdvmefalyjo.supabase.co';
const ANON='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZhcWlpZ2Z2ZXhkdm1lZmFseWpvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ0NjMzNzYsImV4cCI6MjExMDAzOTM3Nn0.a29Wb-IbShjSmgp0BSgl9oYSnCvSozEUr-PI5GShbNQ';
const AL='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const J=(k,d)=>{try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}};
const W=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
const norm=c=>String(c||'').toUpperCase().replace(/[^A-Z2-9]/g,'');
const fmt=c=>norm(c).replace(/(.{4})(?=.)/g,'$1-');
const state={status:'',busy:false,onMerged:null,onStatus:null,timer:null,at:J('recup-sync-at',0)};
const setStatus=s=>{state.status=s;state.onStatus&&state.onStatus(s)};
const code=()=>{const c=norm(localStorage.getItem('recup-sync-code')||'');return c.length>=24?c:''};
async function rpc(fn,args){
  const r=await fetch(URL_+'/rest/v1/rpc/'+fn,{method:'POST',headers:{apikey:ANON,Authorization:'Bearer '+ANON,'Content-Type':'application/json'},body:JSON.stringify(args)});
  if(!r.ok)throw new Error('HTTP '+r.status);
  return r.json();
}
function snapshot(){return{v:1,recup:J('recup.v1',null),hist:J('hrv-hist',[]),rr:J('hrv-rr',{}),del:J('hrv-del',[])}}
const ser=o=>JSON.stringify(o);
function mergeRecup(a,b){
  if(!a)return b;if(!b)return a;
  const newer=(a.updated||0)>=(b.updated||0)?a:b,older=newer===a?b:a;
  const out=Object.assign({},older,newer);
  out.days=Object.assign({},older.days||{},newer.days||{});
  const dis=[...new Set([...(a.dismissed||[]),...(b.dismissed||[])])];out.dismissed=dis;
  const m=new Map();[...(older.sessions||[]),...(newer.sessions||[])].forEach(s=>{if(s&&s.id&&!dis.includes(s.id))m.set(s.id,s)});
  out.sessions=[...m.values()];
  out.profile=Object.assign({},older.profile||{},newer.profile||{});out.plan=Object.assign({},older.plan||{},newer.plan||{});
  out.updated=Math.max(a.updated||0,b.updated||0);
  return out;
}
function merge(a,b){
  b=b||{};
  const del=[...new Set([...(a.del||[]),...(b.del||[])])];
  const m=new Map();[...(b.hist||[]),...(a.hist||[])].forEach(e=>{if(e&&e.id!=null&&!del.includes(e.id)&&!m.has(e.id))m.set(e.id,e)});
  const hist=[...m.values()].sort((x,y)=>y.id-x.id);
  const rr=Object.assign({},b.rr||{},a.rr||{});Object.keys(rr).forEach(k=>{if(del.includes(+k)||del.includes(k))delete rr[k]});
  return{v:1,recup:mergeRecup(a.recup,b.recup),hist,rr,del};
}
function apply(s){
  if(s.recup)W('recup.v1',s.recup);
  W('hrv-hist',s.hist);W('hrv-rr',s.rr);W('hrv-del',s.del);
}
async function run(){
  const c=code();if(!c){setStatus('');return false}
  if(state.busy)return false;state.busy=true;setStatus('Synchronisation…');
  try{
    const local=snapshot();
    const res=await rpc('recup_get',{code:c});
    const remote=res&&res.data&&Object.keys(res.data).length?res.data:null;
    const merged=merge(local,remote);
    const changedLocal=ser(merged)!==ser(local);
    if(changedLocal)apply(merged);
    if(!remote||ser(merged)!==ser(merge(remote,null))){await rpc('recup_put',{code:c,payload:merged})}
    state.at=Date.now();W('recup-sync-at',state.at);
    setStatus('Synchronisé à '+new Date(state.at).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}));
    if(changedLocal&&state.onMerged)state.onMerged();
    return true;
  }catch(e){setStatus('Hors ligne ou erreur ('+(e.message||e)+'). Les données restent sur cet appareil et seront envoyées plus tard.');return false}
  finally{state.busy=false}
}
const RSync={
  init(o){state.onMerged=o&&o.onMerged;state.onStatus=o&&o.onStatus;
    if(code()){setStatus(state.at?'Dernière synchro : '+new Date(state.at).toLocaleString('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'');run()}
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)run()});
    addEventListener('online',run)},
  touch(){if(!code())return;clearTimeout(state.timer);state.timer=setTimeout(run,1500)},
  now:run,
  code:()=>fmt(code()),
  linked:()=>!!code(),
  generate(){const b=new Uint8Array(32);crypto.getRandomValues(b);const c=[...b].map(x=>AL[x%32]).join('');localStorage.setItem('recup-sync-code',c);return run().then(()=>fmt(c))},
  link(c){c=norm(c);if(c.length<24)throw new Error('code trop court');localStorage.setItem('recup-sync-code',c);return run()},
  unlink(){localStorage.removeItem('recup-sync-code');localStorage.removeItem('recup-sync-at');state.at=0;setStatus('')},
  status:()=>state.status
};
window.RSync=RSync;
})();
