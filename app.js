/* Mappe RethinkMOB — generatore browser
   Dati: OpenStreetMap. Base locale precompilata oppure scaricata dal vivo via Overpass.
   Routing Dijkstra sulla rete stradale reale. */

const C = {
  paper:"#F4F8F6", ink:"#0B1F1A", signal:"#00B26A", forest:"#0F5E5A",
  forestDeep:"#073B38", mint:"#6EE7B7", lime:"#C8FF6B", sky:"#2E8BFF",
  skySoft:"#BBE0FF", ice:"#E5F2EE", coral:"#FF7A59",
  grey:"#5A6763", lgrey:"#9AA6A1"
};
const SANS = "Inter, 'Helvetica Neue', Arial, sans-serif";
const MONO = "'JetBrains Mono', 'SF Mono', Consolas, monospace";
const W = 1600, H = 900, PAD = {l:72, r:72, t:212, b:132};
/* fasce verticali. La mappa è ritagliata con abbondanza oltre il riquadro
   di inquadratura, così sfonda ai bordi senza toccare titolo e piè. */
const HEAD_EYEBROW = 74, HEAD_TITLE = 134, HEAD_RULE = 172;
const MAP_TOP = 192, MAP_BOT = H - 96;
const FURN_Y = H - 128;
const FOOT_RULE = H - 68, FOOT_TEXT = H - 40;
const R = 6378137, SCALE = 100000;

const CLASS_W = [4.2, 3.0, 2.0, 1.5, 1.3, 0.6, 0.7];
const FOOT_CLASSES = new Set([1,2,3,4,5,6]);
const ROAD_CLASSES = new Set([0,1,2,3]);
const ROAD_CLASS = {
  motorway:0, trunk:0, primary:0,
  secondary:1, tertiary:1,
  motorway_link:2, trunk_link:2, primary_link:2, secondary_link:2, tertiary_link:2,
  residential:3, unclassified:3, living_street:3, pedestrian:3,
  cycleway:4,
  footway:5, path:5, steps:5,
  service:6
};

let D = null, ROADS = [], GRAPH = null, GRAPH_SIG = "";
let CURF = null, CENTER = null;

const state = {
  eyebrow:"", title:"", subtitle:"",
  accent: C.signal,
  network:"road", streets:[],
  A:null, B:null, vias:[], route:null, km:0,
  pins:[], pickMode:null,
  margin:0.30, showKm:true, showBuildings:true, showCycle:true
};

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const say = m => { const el=$("#status"); if(el) el.textContent = m; };
const areaSay = m => { const el=$("#areaStatus"); if(el) el.textContent = m; };

/* ---------- geometria ---------- */
function decode(arr, from){
  const out=[]; let x=0, y=0;
  for(let i=from;i<arr.length;i+=2){ x+=arr[i]; y+=arr[i+1]; out.push([x,y]); }
  return out;
}
function merc(lng, lat){
  return [lng*Math.PI/180*R, Math.log(Math.tan(Math.PI/4 + lat*Math.PI/360))*R];
}
const mercI = p => merc(p[0]/SCALE, p[1]/SCALE);
const toI = (lng, lat) => [Math.round(lng*SCALE), Math.round(lat*SCALE)];

function frame(pts, margin){
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const p of pts){ const [x,y]=mercI(p);
    if(x<x0)x0=x; if(x>x1)x1=x; if(y<y0)y0=y; if(y>y1)y1=y; }
  const cx=(x0+x1)/2, cy=(y0+y1)/2;
  const sx=Math.max(x1-x0,300)*(1+margin*2), sy=Math.max(y1-y0,300)*(1+margin*2);
  const bw=W-PAD.l-PAD.r, bh=H-PAD.t-PAD.b;
  const s=Math.min(bw/sx, bh/sy), ox=PAD.l+bw/2, oy=PAD.t+bh/2;
  return {
    s, mpp(lat){ return Math.cos(lat*Math.PI/180)/s; },
    xy(p){ const [x,y]=mercI(p); return [ox+(x-cx)*s, oy-(y-cy)*s]; },
    inv(px,py){
      const x=(px-ox)/s+cx, y=(oy-py)/s+cy;
      const lng=x/R*180/Math.PI;
      const lat=(2*Math.atan(Math.exp(y/R))-Math.PI/2)*180/Math.PI;
      return toI(lng, lat);
    }
  };
}

/* ---------- grafo ---------- */
const nkey = p => p[0]*1e7 + p[1];

function buildGraph(){
  const sig = state.network+"|"+state.streets.slice().sort().join(",")+"|"+(D&&D._stamp);
  if(GRAPH && GRAPH_SIG===sig) return GRAPH;
  const allowed = state.network==="foot" ? FOOT_CLASSES : ROAD_CLASSES;
  const names = new Set(state.streets);
  const g=new Map(), coord=new Map();
  for(const r of ROADS){
    const base = allowed.has(r.cls) ? 1 : 30;
    const mult = names.size ? (names.has(r.name) ? base : base*40) : base;
    for(let i=0;i<r.pts.length-1;i++){
      const a=r.pts[i], b=r.pts[i+1], ka=nkey(a), kb=nkey(b);
      const [ax,ay]=mercI(a), [bx,by]=mercI(b);
      const d=Math.hypot(bx-ax,by-ay)*mult;
      if(!g.has(ka)){ g.set(ka,[]); coord.set(ka,a); }
      if(!g.has(kb)){ g.set(kb,[]); coord.set(kb,b); }
      g.get(ka).push([kb,d]); g.get(kb).push([ka,d]);
    }
  }
  GRAPH={g,coord}; GRAPH_SIG=sig;
  return GRAPH;
}

function nearestNode(pt){
  const {coord}=buildGraph();
  let best=null,bd=Infinity;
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

function dijkstra(a,b){
  const {g,coord}=buildGraph();
  const dist=new Map([[a,0]]), prev=new Map(), done=new Set(), pq=new Heap();
  pq.push([0,a]);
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
  const lat=pts.reduce((s,p)=>s+p[1],0)/pts.length/SCALE;
  return t*Math.cos(lat*Math.PI/180);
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
    esc(o.upper?String(s).toUpperCase():s)+"</text>";
}

function buildSVG(){
  const s=[];
  s.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`);
  s.push(`<defs><clipPath id="cp"><rect x="0" y="${MAP_TOP}" width="${W}" height="${MAP_BOT-MAP_TOP}"/></clipPath></defs>`);
  s.push(`<rect width="${W}" height="${H}" fill="${C.paper}"/>`);

  if(!D){
    s.push(T(W/2, H/2, "Nessuna area caricata", {size:26, fill:C.lgrey, anchor:"middle"}));
    s.push(`</svg>`);
    return {svg:s.join(""), F:null};
  }

  const focus = state.route && state.route.length>1 ? state.route : D._extent;
  const F = frame(focus, state.route ? state.margin : 0.02);
  const a = state.accent;
  s.push(`<g clip-path="url(#cp)">`);

  if(D._shore.length>1){
    const pts=D._shore.map(p=>F.xy(p));
    let d="M "+pts.map(([x,y])=>`${(x+D._shoreOff).toFixed(1)},${y.toFixed(1)}`).join(" L ");
    d+=` L ${W+500},${pts[pts.length-1][1].toFixed(1)} L ${W+500},${pts[0][1].toFixed(1)} Z`;
    s.push(`<path d="${d}" fill="${C.skySoft}" opacity="0.5"/>`);
  }
  for(const g of D._greens) s.push(`<path d="${pathD(F,g,true)}" fill="${C.mint}" opacity="0.30"/>`);
  for(const w of D._waters) s.push(`<path d="${pathD(F,w,true)}" fill="${C.skySoft}" opacity="0.75"/>`);
  for(const r of D._river) s.push(`<path d="${pathD(F,r)}" fill="none" stroke="${C.skySoft}" stroke-width="26" stroke-linecap="round" opacity="0.75"/>`);
  if(state.showBuildings)
    for(const b of D._buildings) s.push(`<path d="${pathD(F,b,true)}" fill="${C.ice}" opacity="0.95"/>`);

  for(const r of ROADS){
    if(CLASS_W[r.cls] >= 1.4) continue;
    const cyc = r.cls===4 && state.showCycle;
    s.push(`<path d="${pathD(F,r.pts)}" fill="none" stroke="${cyc?a:C.lgrey}" stroke-width="${CLASS_W[r.cls]}" opacity="0.5"${cyc?' stroke-dasharray="5 4"':""}/>`);
  }
  for(const r of ROADS){
    if(CLASS_W[r.cls] < 1.4) continue;
    if(r.cls===4 && state.showCycle)
      s.push(`<path d="${pathD(F,r.pts)}" fill="none" stroke="${a}" stroke-width="${CLASS_W[r.cls]}" stroke-dasharray="7 5" opacity="0.7"/>`);
    else
      s.push(`<path d="${pathD(F,r.pts)}" fill="none" stroke="${C.grey}" stroke-width="${CLASS_W[r.cls]}" stroke-linecap="round" opacity="0.85"/>`);
  }

  if(state.route){
    s.push(`<path d="${pathD(F,state.route)}" fill="none" stroke="${C.paper}" stroke-width="17" stroke-linecap="round" stroke-linejoin="round"/>`);
    s.push(`<path d="${pathD(F,state.route)}" fill="none" stroke="${a}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>`);
  }

  /* tre famiglie di segni: estremi pieni, transiti ad anello (stanno sul
     tracciato), attivazioni piene scure (stanno fuori dal tracciato) */
  const marks=[];
  if(state.A) marks.push({p:state.A, lab:"Partenza", n:"A", kind:"term"});
  state.vias.forEach((v,i)=>marks.push({p:v.p, lab:v.label, n:String(i+1), kind:"via"}));
  if(state.B) marks.push({p:state.B, lab:"Arrivo", n:"B", kind:"term"});
  state.pins.forEach((pin,i)=>marks.push({p:pin.p, lab:pin.label, n:String(i+1), kind:"pin"}));
  for(const m of marks){
    const [x,y]=F.xy(m.p);
    const r = m.kind==="term" ? 21 : m.kind==="via" ? 16 : 15;
    const cx=x.toFixed(1), cy=y.toFixed(1);
    s.push(`<circle cx="${cx}" cy="${cy}" r="${r+4}" fill="${C.paper}"/>`);
    if(m.kind==="via")
      s.push(`<circle cx="${cx}" cy="${cy}" r="${r-2}" fill="${C.paper}" stroke="${a}" stroke-width="5"/>`);
    else
      s.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${m.kind==="term"?a:C.ink}"/>`);
    s.push(T(x, y+(m.kind==="term"?7:5), m.n, {size:m.kind==="term"?17:14,
      fill:m.kind==="via"?C.ink:C.paper, font:MONO, weight:700, anchor:"middle"}));
    /* vicino al bordo destro l'etichetta si ribalta, così non esce dal foglio */
    const flip = x > W-340;
    s.push(T(flip ? x-(r+13) : x+(r+13), y-4, m.lab,
      {size:19, weight:700, anchor:flip?"end":"start"}));
  }
  s.push(`</g>`);

  /* testata: occhiello e titolo a filo sinistro, sottotitolo a filo destro
     sulla stessa linea di base del titolo, poi il filetto che stacca la mappa */
  s.push(T(PAD.l, HEAD_EYEBROW, state.eyebrow, {size:16, fill:a, font:MONO, weight:700, sp:4, upper:true}));
  s.push(T(PAD.l, HEAD_TITLE, state.title, {size:44, weight:700}));
  if(state.subtitle) s.push(T(W-PAD.r, HEAD_TITLE, state.subtitle, {size:18, fill:C.grey, anchor:"end"}));
  s.push(`<line x1="${PAD.l}" y1="${HEAD_RULE}" x2="${W-PAD.r}" y2="${HEAD_RULE}" stroke="${C.ink}" stroke-width="1" opacity="0.15"/>`);

  if(state.showKm && state.route){
    const bw=190, bx=W-PAD.r-bw, by=MAP_TOP+26;
    s.push(`<rect x="${bx}" y="${by}" width="${bw}" height="72" rx="36" fill="${a}"/>`);
    s.push(T(bx+bw/2, by+48, (state.km/1000).toFixed(2)+" km", {size:34, fill:C.paper, weight:700, anchor:"middle"}));
  }

  s.push(`<line x1="${PAD.l}" y1="${FOOT_RULE}" x2="${W-PAD.r}" y2="${FOOT_RULE}" stroke="${C.ink}" stroke-width="1" opacity="0.15"/>`);
  s.push(T(PAD.l, FOOT_TEXT, "RethinkMOB", {size:18, weight:700}));
  s.push(T(PAD.l+118, FOOT_TEXT, "· tracciato calcolato sulla rete stradale · da validare con gli uffici comunali", {size:14, fill:C.grey}));
  s.push(T(W-PAD.r, FOOT_TEXT, "Map data © OpenStreetMap contributors · ODbL", {size:13, fill:C.lgrey, font:MONO, anchor:"end"}));

  /* scala e rosa dei venti sulla stessa riga, agli estremi del margine */
  const mpp=F.mpp(focus[0][1]/SCALE);
  let t=500, px=t/mpp;
  for(const cand of [5000,2000,1000,500,250,100,50]){ const p=cand/mpp; if(p>=110&&p<=300){ t=cand; px=p; break; } }
  const sx=PAD.l, sy=FURN_Y;
  s.push(`<line x1="${sx}" y1="${sy}" x2="${(sx+px).toFixed(1)}" y2="${sy}" stroke="${C.ink}" stroke-width="3"/>`);
  s.push(`<line x1="${sx}" y1="${sy-6}" x2="${sx}" y2="${sy+6}" stroke="${C.ink}" stroke-width="3"/>`);
  s.push(`<line x1="${(sx+px).toFixed(1)}" y1="${sy-6}" x2="${(sx+px).toFixed(1)}" y2="${sy+6}" stroke="${C.ink}" stroke-width="3"/>`);
  s.push(T(sx+px/2, sy+22, t<1000?`${t} m`:`${t/1000} km`, {size:14, font:MONO, weight:500, anchor:"middle", sp:1}));

  const nx=W-PAD.r-7;
  s.push(`<line x1="${nx}" y1="${sy}" x2="${nx}" y2="${sy-34}" stroke="${C.ink}" stroke-width="2"/>`);
  s.push(`<path d="M ${nx},${sy-46} L ${nx-7},${sy-31} L ${nx+7},${sy-31} Z" fill="${C.ink}"/>`);
  s.push(T(nx, sy+22, "N", {size:14, font:MONO, weight:700, anchor:"middle", sp:1}));

  s.push(`</svg>`);
  return {svg:s.join(""), F};
}

function draw(){
  const {svg,F}=buildSVG();
  CURF=F;
  $("#canvas").innerHTML=svg;
  const el=$("#canvas svg");
  if(el) el.addEventListener("click", onMapClick);
}

/* ---------- caricamento dati ---------- */
function adoptPacked(json){
  D = {
    _stamp: Math.random(),
    _buildings: json.buildings.map(a=>decode(a,0)),
    _greens:    json.greens.map(a=>decode(a,0)),
    _waters:    json.waters.map(a=>decode(a,0)),
    _river:     json.river.map(a=>decode(a,0)),
    _shore:     decode(json.shore,0),
    _shoreOff:  90,
    anchors:    json.anchors || {},
    _extent: [toI(json.bbox[1], json.bbox[0]), toI(json.bbox[3], json.bbox[2])]
  };
  ROADS = json.roads.map(a=>({cls:a[0], name:a[1]>=0?json.names[a[1]]:null, pts:decode(a,2)}));
  GRAPH=null;
  afterLoad(json.names);
}

function adoptOverpass(elements, bbox){
  const buildings=[], greens=[], waters=[], river=[], roads=[], coast=[];
  const names=new Set();
  for(const el of elements){
    if(!el.geometry || el.geometry.length<2) continue;
    const pts = el.geometry.map(g=>toI(g.lon, g.lat));
    const t = el.tags || {};
    if(t.highway){
      const cls = ROAD_CLASS[t.highway];
      if(cls===undefined) continue;
      if(t.name) names.add(t.name);
      roads.push({cls, name:t.name||null, pts});
    } else if(t.building){
      buildings.push(pts);
    } else if(t.natural==="coastline"){
      coast.push(...pts);
    } else if(t.natural==="water" || t.waterway==="riverbank" || t.waterway==="boatyard"){
      waters.push(pts);
    } else if(t.waterway==="river" || t.waterway==="stream"){
      river.push(pts);
    } else if(t.leisure || t.landuse){
      greens.push(pts);
    }
  }
  coast.sort((a,b)=>a[1]-b[1]);
  D = {
    _stamp: Math.random(),
    _buildings:buildings, _greens:greens, _waters:waters, _river:river,
    _shore:coast, _shoreOff:0, anchors:{},
    _extent:[toI(bbox[1],bbox[0]), toI(bbox[3],bbox[2])]
  };
  ROADS = roads;
  GRAPH=null;
  afterLoad([...names]);
  areaSay(`${roads.length} strade · ${buildings.length} edifici caricati`);
}

function afterLoad(names){
  const dl=$("#streetList"); dl.innerHTML="";
  [...new Set(names)].sort((a,b)=>a.localeCompare(b,"it")).forEach(n=>{
    const o=document.createElement("option"); o.value=n; dl.append(o);
  });
  const sel=$("#anchorSel");
  sel.innerHTML='<option value="">—</option>';
  const keys=Object.keys(D.anchors||{});
  keys.forEach(k=>{
    const o=document.createElement("option"); o.value=k; o.textContent=k; sel.append(o);
  });
  const row=$("#anchorRow");
  if(row) row.style.display = keys.length ? "" : "none";
  /* i punti sono coordinate della vecchia area: cambiando base vanno azzerati */
  state.A=state.B=state.route=null;
  state.vias=[]; state.pins=[];
  renderVias(); renderPins();
  $("#labA").textContent="nessuna"; $("#labB").textContent="nessuno";
  say("Pronto");
  draw();
}

const OVERPASS = "https://overpass-api.de/api/interpreter";

function overpassQuery(bbox){
  const b = bbox.join(",");
  return `[out:json][timeout:90];(`+
    `way["building"](${b});`+
    `way["highway"](${b});`+
    `way["natural"~"water|coastline"](${b});`+
    `way["waterway"](${b});`+
    `way["leisure"~"park|garden|pitch"](${b});`+
    `way["landuse"~"grass|forest|recreation_ground"](${b});`+
    `);out geom;`;
}

async function loadArea(lat, lng, km){
  const dLat = km/111, dLng = km/(111*Math.cos(lat*Math.PI/180));
  const bbox = [lat-dLat, lng-dLng, lat+dLat, lng+dLng];
  areaSay("Scarico da OpenStreetMap, può richiedere un minuto…");
  say("Scarico l'area…");
  try{
    const res = await fetch(OVERPASS, {
      method:"POST",
      headers:{"Content-Type":"application/x-www-form-urlencoded"},
      body:"data="+encodeURIComponent(overpassQuery(bbox))
    });
    if(!res.ok) throw new Error("Overpass ha risposto "+res.status);
    const json = await res.json();
    if(!json.elements || !json.elements.length) throw new Error("nessun dato in quest'area");
    adoptOverpass(json.elements, bbox);
  }catch(e){
    areaSay("Non ci sono riuscito: "+e.message+". Riprova fra un minuto o riduci il raggio.");
    say("Errore nel caricamento");
  }
}

async function geocode(q){
  areaSay("Cerco…");
  const url="https://nominatim.openstreetmap.org/search?format=json&limit=1&q="+encodeURIComponent(q);
  try{
    const res=await fetch(url);
    const j=await res.json();
    if(!j.length){ areaSay("Nessun risultato per «"+q+"»."); return null; }
    CENTER=[parseFloat(j[0].lat), parseFloat(j[0].lon)];
    areaSay("Trovato: "+j[0].display_name.split(",").slice(0,3).join(","));
    return CENTER;
  }catch(e){
    areaSay("Ricerca non riuscita: "+e.message);
    return null;
  }
}

/* ---------- interazione ---------- */
function onMapClick(e){
  if(!state.pickMode || !D) return;
  const svg=e.currentTarget, r=svg.getBoundingClientRect();
  const px=(e.clientX-r.left)*(W/r.width), py=(e.clientY-r.top)*(H/r.height);
  const raw=CURF.inv(px,py);
  if(state.pickMode==="pin"){
    state.pins.push({p:raw, label:"Punto "+(state.pins.length+1)});
    setPick(null); renderPins(); draw(); return;
  }
  const {coord}=buildGraph();
  const snapped=coord.get(nearestNode(raw));
  if(state.pickMode==="via"){
    state.vias.push({p:snapped, label:"Transito "+(state.vias.length+1)});
    setPick(null); renderVias(); recompute(); return;
  }
  if(state.pickMode==="A"){ state.A=snapped; $("#labA").textContent="dalla mappa"; }
  else { state.B=snapped; $("#labB").textContent="dalla mappa"; }
  setPick(null); recompute();
}

/* Il percorso è la catena partenza → transiti (nell'ordine della lista) → arrivo.
   Ogni tratta è un Dijkstra a sé: riordinare la lista cambia il tracciato. */
function routeThrough(){
  const nodes=[state.A, ...state.vias.map(v=>v.p), state.B].map(nearestNode);
  const out=[];
  for(let i=0;i<nodes.length-1;i++){
    if(nodes[i]===nodes[i+1]) continue;
    const leg=dijkstra(nodes[i], nodes[i+1]);
    if(!leg) return null;
    out.push(...(out.length ? leg.slice(1) : leg));
  }
  return out.length>1 ? out : null;
}

function recompute(){
  if(!(state.A && state.B)){ state.route=null; draw(); return; }
  say("Calcolo il percorso…");
  setTimeout(()=>{
    const path=routeThrough();
    if(!path){ state.route=null; $("#routeNote").textContent="Nessun percorso su questa rete: prova a togliere un transito o a cambiare rete."; }
    else{
      state.route=path; state.km=geoLen(path);
      const v=state.vias.length;
      $("#routeNote").textContent=`Percorso di ${(state.km/1000).toFixed(2)} km su ${path.length} nodi`
        + (v ? `, per ${v} punt${v===1?"o":"i"} di transito.` : ".");
    }
    say("Pronto"); draw();
  },10);
}

function setPick(mode){
  state.pickMode=mode;
  $("#pickA").setAttribute("aria-pressed", String(mode==="A"));
  $("#pickB").setAttribute("aria-pressed", String(mode==="B"));
  $("#pickVia").setAttribute("aria-pressed", String(mode==="via"));
  $("#pickPin").setAttribute("aria-pressed", String(mode==="pin"));
  say(mode ? "Clicca sulla mappa" : "Pronto");
}

/* riga di lista condivisa da transiti e attivazioni: numero, etichetta,
   frecce di riordino, rimozione. Dopo ogni modifica si ridisegna da capo,
   così i numeri restano allineati alla posizione nell'elenco. */
function listRow(item, i, arr, onChange, cls){
  const li=document.createElement("li");
  if(cls) li.className=cls;
  const n=document.createElement("span"); n.className="n"; n.textContent=String(i+1);
  const inp=document.createElement("input"); inp.value=item.label;
  inp.addEventListener("input",()=>{ item.label=inp.value; draw(); });
  const ord=document.createElement("span"); ord.className="ord";
  [["↑",-1,"Sposta su",i===0],["↓",1,"Sposta giù",i===arr.length-1]].forEach(([g,d,tip,off])=>{
    const b=document.createElement("button");
    b.textContent=g; b.title=tip; b.disabled=off;
    b.addEventListener("click",()=>{ [arr[i],arr[i+d]]=[arr[i+d],arr[i]]; onChange(); });
    ord.append(b);
  });
  const del=document.createElement("button"); del.className="del"; del.textContent="×"; del.title="Rimuovi";
  del.addEventListener("click",()=>{ arr.splice(i,1); onChange(); });
  li.append(n, inp, ord, del);
  return li;
}

function renderPins(){
  const ul=$("#pinList"); ul.innerHTML="";
  state.pins.forEach((pin,i)=>
    ul.append(listRow(pin, i, state.pins, ()=>{ renderPins(); draw(); })));
}

function renderVias(){
  const ul=$("#viaList"); ul.innerHTML="";
  state.vias.forEach((v,i)=>
    ul.append(listRow(v, i, state.vias, ()=>{ renderVias(); recompute(); }, "via")));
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

/* ---------- binding ---------- */
function bindInputs(){
  const sync=(id,key)=>{ const el=$("#"+id);
    state[key]=el.value; el.addEventListener("input",()=>{ state[key]=el.value; draw(); }); };
  sync("eyebrow","eyebrow"); sync("title","title"); sync("subtitle","subtitle");

  const sw=$("#swatches");
  [["signal",C.signal],["forest",C.forest],["sky",C.sky],["coral",C.coral],
   ["lime",C.lime],["mint",C.mint],["ink",C.ink]].forEach(([n,hex])=>{
    const b=document.createElement("button");
    b.className="sw"; b.style.background=hex; b.title=n;
    b.setAttribute("aria-pressed", String(hex===state.accent));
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
    e.preventDefault();
    const v=e.target.value.trim();
    if(v && !state.streets.includes(v)){ state.streets.push(v); GRAPH=null; renderChips(); recompute(); }
    e.target.value="";
  });

  $("#pickA").addEventListener("click",()=>setPick(state.pickMode==="A"?null:"A"));
  $("#pickB").addEventListener("click",()=>setPick(state.pickMode==="B"?null:"B"));
  $("#pickVia").addEventListener("click",()=>setPick(state.pickMode==="via"?null:"via"));
  $("#pickPin").addEventListener("click",()=>setPick(state.pickMode==="pin"?null:"pin"));

  $("#anchorSel").addEventListener("change",e=>{
    const k=e.target.value; if(!k || !D) return;
    const [lat,lng]=D.anchors[k];
    const {coord}=buildGraph();
    const snapped=coord.get(nearestNode(toI(lng,lat)));
    if(!state.A){ state.A=snapped; $("#labA").textContent=k; }
    else { state.B=snapped; $("#labB").textContent=k; }
    e.target.value=""; recompute();
  });

  $("#areaSearch").addEventListener("click", async ()=>{
    const q=$("#areaQuery").value.trim();
    if(!q){ areaSay("Scrivi una città, una via o un indirizzo."); return; }
    const c=await geocode(q);
    if(c) await loadArea(c[0], c[1], +$("#areaKm").value);
  });
  $("#areaQuery").addEventListener("keydown",e=>{
    if(e.key==="Enter"){ e.preventDefault(); $("#areaSearch").click(); }
  });
  $("#areaReload").addEventListener("click", async ()=>{
    if(!CENTER){ areaSay("Cerca prima una città o un indirizzo."); return; }
    await loadArea(CENTER[0], CENTER[1], +$("#areaKm").value);
  });
  $("#fileInput").addEventListener("change",e=>{
    const f=e.target.files[0]; if(!f) return;
    const rd=new FileReader();
    rd.onload=()=>{
      try{ adoptPacked(JSON.parse(rd.result)); areaSay("Base locale caricata dal file."); }
      catch(err){ areaSay("File non valido: "+err.message); }
    };
    rd.readAsText(f);
  });

  $("#dlSvg").addEventListener("click",()=>{
    download(new Blob([buildSVG().svg],{type:"image/svg+xml"}), `rethinkmob-mappa-${slug(state.title)}.svg`);
  });
  $("#dlPng").addEventListener("click",()=>{
    const svg=buildSVG().svg, img=new Image();
    img.onload=()=>{
      const cv=document.createElement("canvas"); cv.width=W*2; cv.height=H*2;
      cv.getContext("2d").drawImage(img,0,0,cv.width,cv.height);
      cv.toBlob(b=>download(b,`rethinkmob-mappa-${slug(state.title)}.png`));
    };
    img.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);
  });
}

/* ---------- avvio ---------- */
bindInputs();
renderChips(); renderVias(); renderPins(); draw();

fetch("data/pescara.json")
  .then(r=>{ if(!r.ok) throw new Error("HTTP "+r.status); return r.json(); })
  .then(json=>{ adoptPacked(json); areaSay("Base locale: Pescara."); })
  .catch(err=>{
    say("Nessuna area caricata");
    areaSay("Base locale non trovata ("+err.message+"). Cerca una città qui sopra, oppure carica il file pescara.json.");
    const row=$("#fileRow"); if(row) row.style.display="";
    console.warn("data/pescara.json non caricato:", err);
  });
