/* Mappe RethinkMOB — generatore browser
   Dati: OpenStreetMap via Overpass (ODbL). Routing Dijkstra sulla rete reale. */

const C = {
  paper:"#F4F8F6", ink:"#0B1F1A", signal:"#00B26A", forest:"#0F5E5A",
  forestDeep:"#073B38", mint:"#6EE7B7", lime:"#C8FF6B", sky:"#2E8BFF",
  skySoft:"#BBE0FF", ice:"#E5F2EE", coral:"#FF7A59",
  grey:"#5A6763", lgrey:"#9AA6A1"
};
const SANS = "Inter, 'Helvetica Neue', Arial, sans-serif";
const MONO = "'JetBrains Mono', 'SF Mono', Consolas, monospace";
const W = 1600, H = 900, PAD = {l:70, r:70, t:150, b:120};
const R = 6378137;

// larghezze per classe: 0 principali, 1 secondarie, 2 rampe, 3 locali, 4 ciclabili, 5 pedonali, 6 servizio
const CLASS_W = [4.2, 3.0, 2.0, 1.5, 1.3, 0.6, 0.7];
const FOOT_CLASSES = new Set([1,2,3,4,5,6]);
const ROAD_CLASSES = new Set([0,1,2,3]);

let D = null, ROADS = [], GRAPH = null, GRAPH_SIG = "";
const state = {
  eyebrow:"", title:"", subtitle:"",
  accent: C.signal,
  network:"road", streets:[],
  A:null, B:null, route:null, km:0,
  pins:[], pickMode:null,
  margin:0.30, showKm:true, showBuildings:true, showCycle:true
};

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");

/* ---------- decodifica ---------- */
function decode(arr, from){
  const out = []; let x = 0, y = 0;
  for(let i = from; i < arr.length; i += 2){ x += arr[i]; y += arr[i+1]; out.push([x, y]); }
  return out;                                   // coordinate intere (1e-5 gradi)
}
const toLL = p => [p[0]/D.scale, p[1]/D.scale]; // [lng, lat]
function merc(lng, lat){
  return [lng * Math.PI/180 * R, Math.log(Math.tan(Math.PI/4 + lat*Math.PI/360)) * R];
}
const mercI = p => merc(p[0]/D.scale, p[1]/D.scale);

/* ---------- inquadratura ---------- */
function frame(pts, margin){
  const m = pts.map(mercI);
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const [x,y] of m){ if(x<x0)x0=x; if(x>x1)x1=x; if(y<y0)y0=y; if(y>y1)y1=y; }
  const cx=(x0+x1)/2, cy=(y0+y1)/2;
  const sx=Math.max(x1-x0,300)*(1+margin*2), sy=Math.max(y1-y0,300)*(1+margin*2);
  const bw=W-PAD.l-PAD.r, bh=H-PAD.t-PAD.b;
  const s=Math.min(bw/sx, bh/sy);
  const ox=PAD.l+bw/2, oy=PAD.t+bh/2;
  return {
    s, cx, cy, ox, oy,
    xy(p){ const [x,y]=mercI(p); return [ox+(x-cx)*s, oy-(y-cy)*s]; },
    inv(px,py){                                   // schermo → coordinate intere
      const x=(px-ox)/s+cx, y=(oy-py)/s+cy;
      const lng=x/R*180/Math.PI;
      const lat=(2*Math.atan(Math.exp(y/R))-Math.PI/2)*180/Math.PI;
      return [Math.round(lng*D.scale), Math.round(lat*D.scale)];
    },
    mpp(lat){ return Math.cos(lat*Math.PI/180)/s; }
  };
}

/* ---------- grafo e routing ---------- */
const nkey = p => p[0]*1e7 + p[1];

function buildGraph(){
  const sig = state.network + "|" + state.streets.slice().sort().join(",");
  if(GRAPH && GRAPH_SIG === sig) return GRAPH;
  const allowed = state.network === "foot" ? FOOT_CLASSES : ROAD_CLASSES;
  const names = new Set(state.streets);
  const g = new Map(), coord = new Map();
  for(const r of ROADS){
    const base = allowed.has(r.cls) ? 1 : 30;
    const mult = names.size ? (names.has(r.name) ? base : base*40) : base;
    const pts = r.pts;
    for(let i=0;i<pts.length-1;i++){
      const a=pts[i], b=pts[i+1], ka=nkey(a), kb=nkey(b);
      const [ax,ay]=mercI(a), [bx,by]=mercI(b);
      const d=Math.hypot(bx-ax,by-ay)*mult;
      if(!g.has(ka)){ g.set(ka,[]); coord.set(ka,a); }
      if(!g.has(kb)){ g.set(kb,[]); coord.set(kb,b); }
      g.get(ka).push([kb,d]); g.get(kb).push([ka,d]);
    }
  }
  GRAPH = {g, coord}; GRAPH_SIG = sig;
  return GRAPH;
}

function nearestNode(pt){
  const {coord} = buildGraph();
  let best=null, bd=Infinity;
  for(const [k,c] of coord){
    const dx=c[0]-pt[0], dy=c[1]-pt[1], d=dx*dx+dy*dy;
    if(d<bd){ bd=d; best=k; }
  }
  return best;
}

class Heap{
  constructor(){ this.a=[]; }
  get size(){ return this.a.length; }
  push(v){ const a=this.a; a.push(v); let i=a.length-1;
    while(i>0){ const p=(i-1)>>1; if(a[p][0]<=a[i][0])break; [a[p],a[i]]=[a[i],a[p]]; i=p; } }
  pop(){ const a=this.a, top=a[0], last=a.pop();
    if(a.length){ a[0]=last; let i=0;
      for(;;){ const l=2*i+1, r=l+1; let m=i;
        if(l<a.length&&a[l][0]<a[m][0])m=l;
        if(r<a.length&&a[r][0]<a[m][0])m=r;
        if(m===i)break; [a[m],a[i]]=[a[i],a[m]]; i=m; } }
    return top; }
}

function dijkstra(a, b){
  const {g, coord} = buildGraph();
  const dist=new Map([[a,0]]), prev=new Map(), done=new Set();
  const pq=new Heap(); pq.push([0,a]);
  while(pq.size){
    const [d,u]=pq.pop();
    if(done.has(u)) continue;
    done.add(u);
    if(u===b) break;
    for(const [v,w] of (g.get(u)||[])){
      const nd=d+w;
      if(nd < (dist.get(v) ?? Infinity)){ dist.set(v,nd); prev.set(v,u); pq.push([nd,v]); }
    }
  }
  if(!dist.has(b)) return null;
  const path=[b];
  while(path[path.length-1]!==a) path.push(prev.get(path[path.length-1]));
  return path.reverse().map(k=>coord.get(k));
}

function geoLen(pts){
  let t=0;
  for(let i=0;i<pts.length-1;i++){
    const [ax,ay]=mercI(pts[i]), [bx,by]=mercI(pts[i+1]);
    t+=Math.hypot(bx-ax,by-ay);
  }
  const latAvg = pts.reduce((s,p)=>s+p[1],0)/pts.length/D.scale;
  return t*Math.cos(latAvg*Math.PI/180);
}

/* ---------- rendering ---------- */
function pathD(F, pts, close){
  const a=[];
  for(const p of pts){ const [x,y]=F.xy(p); a.push(`${x.toFixed(1)},${y.toFixed(1)}`); }
  return "M "+a.join(" L ")+(close?" Z":"");
}
function T(x,y,s,o={}){
  return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-family="${o.font||SANS}" `+
    `font-size="${o.size||17}" font-weight="${o.weight||400}" fill="${o.fill||C.ink}" `+
    `text-anchor="${o.anchor||"start"}" letter-spacing="${o.sp||0}" opacity="${o.op??1}">`+
    esc(o.upper ? String(s).toUpperCase() : s)+"</text>";
}

function buildSVG(){
  const focus = state.route && state.route.length>1
    ? state.route
    : [[Math.round(D.bbox[1]*D.scale), Math.round(D.bbox[0]*D.scale)],
       [Math.round(D.bbox[3]*D.scale), Math.round(D.bbox[2]*D.scale)]];
  const F = frame(focus, state.route ? state.margin : 0.02);
  const a = state.accent;
  const s = [];
  s.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`);
  s.push(`<defs><clipPath id="cp"><rect x="0" y="${PAD.t-40}" width="${W}" height="${H-PAD.t-PAD.b+90}"/></clipPath></defs>`);
  s.push(`<rect width="${W}" height="${H}" fill="${C.paper}"/>`);
  s.push(`<g clip-path="url(#cp)">`);

  // mare, ricavato dal lungomare mappato
  if(D._shore.length>1){
    const pts=D._shore.map(p=>F.xy(p));
    let d="M "+pts.map(([x,y])=>`${(x+90).toFixed(1)},${y.toFixed(1)}`).join(" L ");
    d+=` L ${W+500},${pts[pts.length-1][1].toFixed(1)} L ${W+500},${pts[0][1].toFixed(1)} Z`;
    s.push(`<path d="${d}" fill="${C.skySoft}" opacity="0.5"/>`);
  }
  for(const g of D._greens) s.push(`<path d="${pathD(F,g,true)}" fill="${C.mint}" opacity="0.30"/>`);
  for(const w of D._waters) s.push(`<path d="${pathD(F,w,true)}" fill="${C.skySoft}" opacity="0.75"/>`);
  for(const r of D._river) s.push(`<path d="${pathD(F,r)}" fill="none" stroke="${C.skySoft}" stroke-width="26" stroke-linecap="round" opacity="0.75"/>`);
  if(state.showBuildings)
    for(const b of D._buildings) s.push(`<path d="${pathD(F,b,true)}" fill="${C.ice}" opacity="0.95"/>`);

  for(const r of ROADS){
    const w = CLASS_W[r.cls];
    if(w >= 1.4) continue;
    const cyc = r.cls===4 && state.showCycle;
    s.push(`<path d="${pathD(F,r.pts)}" fill="none" stroke="${cyc?a:C.lgrey}" stroke-width="${w}" opacity="0.5"${cyc?' stroke-dasharray="5 4"':""}/>`);
  }
  for(const r of ROADS){
    const w = CLASS_W[r.cls];
    if(w < 1.4) continue;
    if(r.cls===4 && state.showCycle)
      s.push(`<path d="${pathD(F,r.pts)}" fill="none" stroke="${a}" stroke-width="${w}" stroke-dasharray="7 5" opacity="0.7"/>`);
    else
      s.push(`<path d="${pathD(F,r.pts)}" fill="none" stroke="${C.grey}" stroke-width="${w}" stroke-linecap="round" opacity="0.85"/>`);
  }

  if(state.route){
    s.push(`<path d="${pathD(F,state.route)}" fill="none" stroke="${C.paper}" stroke-width="17" stroke-linecap="round" stroke-linejoin="round"/>`);
    s.push(`<path d="${pathD(F,state.route)}" fill="none" stroke="${a}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>`);
  }

  const marks = [];
  if(state.A) marks.push({p:state.A, lab:"Partenza", n:"A", term:true});
  state.pins.forEach((pin,i)=>marks.push({p:pin.p, lab:pin.label, n:String(i+1)}));
  if(state.B) marks.push({p:state.B, lab:"Arrivo", n:"B", term:true});

  for(const m of marks){
    const [x,y]=F.xy(m.p), r=m.term?21:17;
    s.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r+4}" fill="${C.paper}"/>`);
    s.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${m.term?a:C.ink}"/>`);
    s.push(T(x, y+6, m.n, {size:m.term?17:15, fill:C.paper, font:MONO, weight:700, anchor:"middle"}));
    s.push(T(x+30, y-4, m.lab, {size:19, weight:700}));
  }
  s.push(`</g>`);

  s.push(T(PAD.l, 58, state.eyebrow, {size:16, fill:a, font:MONO, weight:700, sp:4, upper:true}));
  s.push(T(PAD.l, 106, state.title, {size:44, weight:700}));
  if(state.subtitle) s.push(T(W-PAD.r, 106, state.subtitle, {size:18, fill:C.grey, anchor:"end"}));

  if(state.showKm && state.route){
    const bx=W-PAD.r-190, by=PAD.t+6;
    s.push(`<rect x="${bx}" y="${by}" width="190" height="72" rx="36" fill="${a}"/>`);
    s.push(T(bx+95, by+48, (state.km/1000).toFixed(2)+" km", {size:34, fill:C.paper, weight:700, anchor:"middle"}));
  }

  s.push(`<line x1="${PAD.l}" y1="${H-70}" x2="${W-PAD.r}" y2="${H-70}" stroke="${C.ink}" stroke-width="1" opacity="0.15"/>`);
  s.push(T(PAD.l, H-42, "RethinkMOB", {size:18, weight:700}));
  s.push(T(PAD.l+112, H-42, "· tracciato calcolato sulla rete stradale · da validare con gli uffici comunali", {size:14, fill:C.grey}));
  s.push(T(W-PAD.r, H-42, "Map data © OpenStreetMap contributors · ODbL", {size:13, fill:C.lgrey, font:MONO, anchor:"end"}));

  const nx=W-PAD.r-26, ny=PAD.t+130;
  s.push(`<line x1="${nx}" y1="${ny}" x2="${nx}" y2="${ny-40}" stroke="${C.ink}" stroke-width="2"/>`);
  s.push(`<path d="M ${nx},${ny-50} L ${nx-6},${ny-36} L ${nx+6},${ny-36} Z" fill="${C.ink}"/>`);
  s.push(T(nx, ny+18, "N", {size:14, font:MONO, weight:700, anchor:"middle", sp:1}));

  const latRef = focus[0][1]/D.scale, mpp=F.mpp(latRef);
  let t=1000, px=t/mpp;
  for(const cand of [2000,1000,500,250,100,50]){ const p=cand/mpp; if(p>=110&&p<=300){ t=cand; px=p; break; } }
  const sx=PAD.l, sy=H-100;
  s.push(`<line x1="${sx}" y1="${sy}" x2="${(sx+px).toFixed(1)}" y2="${sy}" stroke="${C.ink}" stroke-width="3"/>`);
  s.push(`<line x1="${sx}" y1="${sy-6}" x2="${sx}" y2="${sy+6}" stroke="${C.ink}" stroke-width="3"/>`);
  s.push(`<line x1="${(sx+px).toFixed(1)}" y1="${sy-6}" x2="${(sx+px).toFixed(1)}" y2="${sy+6}" stroke="${C.ink}" stroke-width="3"/>`);
  s.push(T(sx+px/2, sy+22, t<1000?`${t} m`:`${t/1000} km`, {size:14, font:MONO, weight:500, anchor:"middle", sp:1}));

  s.push(`</svg>`);
  return {svg:s.join(""), F};
}

let CURF = null;
function draw(){
  const {svg, F} = buildSVG();
  CURF = F;
  $("#canvas").innerHTML = svg;
  $("#canvas svg").addEventListener("click", onMapClick);
}

/* ---------- interazione ---------- */
function onMapClick(e){
  if(!state.pickMode) return;
  const svg=e.currentTarget, r=svg.getBoundingClientRect();
  const px=(e.clientX-r.left)*(W/r.width), py=(e.clientY-r.top)*(H/r.height);
  const raw=CURF.inv(px,py);
  if(state.pickMode==="pin"){
    state.pins.push({p:raw, label:"Punto "+(state.pins.length+1)});
    setPick(null); renderPins(); draw(); return;
  }
  const {coord}=buildGraph();
  const k=nearestNode(raw);
  const snapped=coord.get(k);
  if(state.pickMode==="A"){ state.A=snapped; $("#labA").textContent="dalla mappa"; }
  else { state.B=snapped; $("#labB").textContent="dalla mappa"; }
  setPick(null); recompute();
}

function recompute(){
  if(state.A && state.B){
    $("#status").textContent="Calcolo il percorso…";
    setTimeout(()=>{
      const {coord}=buildGraph();
      const path=dijkstra(nearestNode(state.A), nearestNode(state.B));
      if(!path){ state.route=null; $("#routeNote").textContent="Nessun percorso fra questi due punti su questa rete."; }
      else { state.route=path; state.km=geoLen(path);
        $("#routeNote").textContent=`Percorso di ${(state.km/1000).toFixed(2)} km su ${path.length} nodi.`; }
      $("#status").textContent="Pronto";
      draw();
    },10);
  } else draw();
}

function setPick(mode){
  state.pickMode=mode;
  $("#pickA").setAttribute("aria-pressed", mode==="A");
  $("#pickB").setAttribute("aria-pressed", mode==="B");
  $("#pickPin").setAttribute("aria-pressed", mode==="pin");
  $("#status").textContent = mode ? "Clicca sulla mappa" : "Pronto";
}

function renderPins(){
  const ul=$("#pinList"); ul.innerHTML="";
  state.pins.forEach((pin,i)=>{
    const li=document.createElement("li");
    li.innerHTML=`<span class="n">${i+1}</span>`;
    const inp=document.createElement("input"); inp.value=pin.label;
    inp.addEventListener("input",()=>{ pin.label=inp.value; draw(); });
    const del=document.createElement("button"); del.textContent="×"; del.title="Rimuovi";
    del.addEventListener("click",()=>{ state.pins.splice(i,1); renderPins(); draw(); });
    li.append(inp, del); ul.append(li);
  });
}

function renderChips(){
  const box=$("#streetChips"); box.innerHTML="";
  state.streets.forEach((n,i)=>{
    const c=document.createElement("span"); c.className="chip"; c.textContent=n;
    const b=document.createElement("button"); b.textContent="×"; b.title="Rimuovi";
    b.addEventListener("click",()=>{ state.streets.splice(i,1); GRAPH=null; renderChips(); recompute(); });
    c.append(b); box.append(c);
  });
}

/* ---------- export ---------- */
function download(blob, name){
  const u=URL.createObjectURL(blob), a=document.createElement("a");
  a.href=u; a.download=name; a.click(); URL.revokeObjectURL(u);
}
const slug = s => (s||"mappa").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"")
  .replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");

$("#dlSvg").addEventListener("click",()=>{
  download(new Blob([buildSVG().svg],{type:"image/svg+xml"}), `rethinkmob-mappa-${slug(state.title)}.svg`);
});
$("#dlPng").addEventListener("click",()=>{
  const svg=buildSVG().svg;
  const img=new Image();
  img.onload=()=>{
    const cv=document.createElement("canvas"); cv.width=W*2; cv.height=H*2;
    const ctx=cv.getContext("2d"); ctx.drawImage(img,0,0,cv.width,cv.height);
    cv.toBlob(b=>download(b,`rethinkmob-mappa-${slug(state.title)}.png`));
  };
  img.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);
});

/* ---------- avvio ---------- */
function bindInputs(){
  const sync=(id,key)=>{ const el=$("#"+id);
    state[key]=el.value; el.addEventListener("input",()=>{ state[key]=el.value; draw(); }); };
  sync("eyebrow","eyebrow"); sync("title","title"); sync("subtitle","subtitle");

  const sw=$("#swatches");
  [["signal",C.signal],["forest",C.forest],["sky",C.sky],["coral",C.coral],
   ["lime",C.lime],["mint",C.mint],["ink",C.ink]].forEach(([n,hex])=>{
    const b=document.createElement("button");
    b.className="sw"; b.style.background=hex; b.title=n;
    b.setAttribute("aria-pressed", hex===state.accent);
    b.addEventListener("click",()=>{ state.accent=hex;
      sw.querySelectorAll(".sw").forEach(x=>x.setAttribute("aria-pressed","false"));
      b.setAttribute("aria-pressed","true"); draw(); });
    sw.append(b);
  });

  $("#network").addEventListener("change",e=>{ state.network=e.target.value; GRAPH=null; recompute(); });
  $("#margin").addEventListener("input",e=>{ state.margin=+e.target.value/100;
    $("#marginVal").textContent=e.target.value+"%"; draw(); });
  ["showKm","showBuildings","showCycle"].forEach(k=>
    $("#"+k).addEventListener("change",e=>{ state[k]=e.target.checked; draw(); }));

  $("#streetInput").addEventListener("keydown",e=>{
    if(e.key!=="Enter") return;
    const v=e.target.value.trim();
    if(v && !state.streets.includes(v)){ state.streets.push(v); GRAPH=null; renderChips(); recompute(); }
    e.target.value="";
  });

  $("#pickA").addEventListener("click",()=>setPick(state.pickMode==="A"?null:"A"));
  $("#pickB").addEventListener("click",()=>setPick(state.pickMode==="B"?null:"B"));
  $("#pickPin").addEventListener("click",()=>setPick(state.pickMode==="pin"?null:"pin"));

  $("#anchorSel").addEventListener("change",e=>{
    const k=e.target.value; if(!k) return;
    const [lat,lng]=D.anchors[k];
    const raw=[Math.round(lng*D.scale), Math.round(lat*D.scale)];
    const {coord}=buildGraph(); const snapped=coord.get(nearestNode(raw));
    if(!state.A){ state.A=snapped; $("#labA").textContent=k; }
    else { state.B=snapped; $("#labB").textContent=k; }
    e.target.value=""; recompute();
  });
}

fetch("data/pescara.json").then(r=>r.json()).then(json=>{
  D=json;
  D._buildings=json.buildings.map(a=>decode(a,0));
  D._greens=json.greens.map(a=>decode(a,0));
  D._waters=json.waters.map(a=>decode(a,0));
  D._river=json.river.map(a=>decode(a,0));
  D._shore=decode(json.shore,0);
  ROADS=json.roads.map(a=>({cls:a[0], name:a[1]>=0?json.names[a[1]]:null, pts:decode(a,2)}));

  const dl=$("#streetList");
  [...json.names].sort((a,b)=>a.localeCompare(b,"it")).forEach(n=>{
    const o=document.createElement("option"); o.value=n; dl.append(o);
  });
  const sel=$("#anchorSel");
  Object.keys(json.anchors).forEach(k=>{
    const o=document.createElement("option"); o.value=k; o.textContent=k; sel.append(o);
  });

  bindInputs();
  state.eyebrow=$("#eyebrow").value; state.title=$("#title").value; state.subtitle=$("#subtitle").value;
  $("#status").textContent="Pronto";
  draw();
}).catch(err=>{
  $("#status").textContent="Non riesco a caricare i dati della mappa.";
  console.error(err);
});
