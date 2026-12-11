/* PID mapa – 3D pohled nad 3D modelem Prahy od IPR Praha (budovy, terén, základní mapa).
   Načítá se až po zapnutí tlačítka 🏙. Vykresluje se přes ArcGIS Maps SDK for JavaScript.
   Leaflet mapa pod 3D pohledem dál běží a drží stejný výřez (načítání vozidel, zastávek, navigace). */
(function(){
const ARC = 'https://js.arcgis.com/4.31/';
const IPR = 'https://tiles.arcgis.com/tiles/SBTXIEUGWbqzUecw/arcgis/rest/services/';
const SRC = {
  basemap:   IPR + 'zakladni_mapa_3D_model/VectorTileServer',
  buildings: IPR + 'budovy3D_2020_2/SceneServer',
  terrain:   IPR + '3D_model_terenu_WEL/ImageServer',
  mesh:      IPR + 'praha2023_merged_WM/SceneServer',             // fotorealistický model 2023 (barevný, se zelení)
  trees:     IPR + 'stromy_b_wgs_select/SceneServer',             // stromy jako body
  streets:   'https://ags.cuzk.gov.cz/arcgis/rest/services/RUIAN/Prohlizeci_sluzba_nad_daty_RUIAN/MapServer/4',      // RÚIAN ulice (ČÚZK)
  districts: 'https://services-eu1.arcgis.com/hdiEeK2mI0XJkj9t/ArcGIS/rest/services/arccr_v43_view/FeatureServer/1',  // ArcČR městské části
};
const STYLES = {foto:'📷 Fotorealistický 3D model (2023)', model:'🏙 3D model budov se stromy'};
let mods = null, loading = null;

function loadArc(){
  if (mods) return Promise.resolve(mods);
  if (loading) return loading;
  loading = new Promise((ok, fail) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = ARC + 'esri/themes/dark/main.css'; document.head.appendChild(css);
    const s = document.createElement('script'); s.src = ARC; s.onerror = () => { loading = null; fail(new Error('ArcGIS se nenačetl')); };
    s.onload = () => window.require(['esri/Map','esri/views/SceneView','esri/layers/VectorTileLayer','esri/layers/SceneLayer','esri/layers/ElevationLayer',
      'esri/layers/GraphicsLayer','esri/Graphic','esri/Basemap','esri/layers/IntegratedMeshLayer','esri/layers/FeatureLayer'],
      (Map, SceneView, VectorTileLayer, SceneLayer, ElevationLayer, GraphicsLayer, Graphic, Basemap, IntegratedMeshLayer, FeatureLayer) => {
        mods = {Map, SceneView, VectorTileLayer, SceneLayer, ElevationLayer, GraphicsLayer, Graphic, Basemap, IntegratedMeshLayer, FeatureLayer}; ok(mods);
      }, fail);
    document.head.appendChild(s);
  });
  return loading;
}

/* odznak vozidla jako obrázek (barva linky, číslo, rámeček zpoždění) */
const badgeCache = new Map();
function badgeImg(bg, fg, name, type, delayCls, mine){
  const key = [bg, fg, name, type, delayCls, mine].join('|');
  if (badgeCache.has(key)) return badgeCache.get(key);
  const sc = 3, c = document.createElement('canvas'), x = c.getContext('2d');
  x.font = `800 ${12*sc}px Inter, system-ui, sans-serif`;
  const tw = x.measureText(name).width, w = Math.max(30*sc, tw + 14*sc), h = 22*sc, pad = mine ? 5*sc : 2*sc;
  c.width = w + pad*2; c.height = h + pad*2;
  x.font = `800 ${12*sc}px Inter, system-ui, sans-serif`;
  const r = type === 'metro' ? h/2 : type === 'train' ? 3*sc : 7*sc;
  const rr = (X, Y, W, H, R) => { x.beginPath(); x.roundRect(X, Y, W, H, R); };
  if (mine){ x.fillStyle = '#22c55e'; rr(0, 0, c.width, c.height, r + pad); x.fill(); }
  x.fillStyle = delayCls === 'd2' ? '#dc2626' : delayCls === 'd1' ? '#f59e0b' : '#fff';
  rr(pad - 2*sc, pad - 2*sc, w + 4*sc, h + 4*sc, r + 2*sc); x.fill();
  x.fillStyle = bg; rr(pad, pad, w, h, r); x.fill();
  x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(name, pad + w/2, pad + h/2 + sc);
  const out = {url: c.toDataURL(), w: c.width/sc, h: c.height/sc};
  badgeCache.set(key, out);
  return out;
}

const Map3D = {
  on:false, view:null, gVeh:null, gRoute:null, gMe:null, graphics:new Map(), timer:null, syncing:false, routeSig:'',
  async toggle(force){
    const want = force ?? !this.on;
    if (want === this.on) return;
    if (want) await this.enable(); else this.disable();
  },
  async enable(){
    $('#b3d').classList.add('on');
    toast('Načítám 3D model Prahy…', 4000);
    let M;
    try { M = await loadArc(); }
    catch(e){ $('#b3d').classList.remove('on'); toast('3D pohled se nepodařilo načíst (zkontrolujte připojení).'); return; }
    this.on = true; document.body.classList.add('in3d'); store.set('3d', true);
    const el = document.createElement('div'); el.id = 'map3d'; document.body.insertBefore(el, $('#map').nextSibling);
    const terrain = new M.ElevationLayer({url: SRC.terrain});
    const m = new M.Map({
      basemap: new M.Basemap({baseLayers:[new M.VectorTileLayer({url: SRC.basemap})]}),
      ground: {layers:[terrain]},
    });
    terrain.load().catch(() => { m.ground = 'world-elevation'; });   // když terén IPR nejde, použít celosvětový (jinak by budovy visely ve vzduchu)
    const buildings = new M.SceneLayer({url: SRC.buildings, popupEnabled:false,
      renderer:{type:'simple', symbol:{type:'mesh-3d', symbolLayers:[{type:'fill', material:{color:[244,240,232]}, edges:{type:'solid', color:[120,110,100,0.35], size:0.6}}]}}});
    // stromy: koruna (zelená koule) na kmeni
    const trees = new M.SceneLayer({url: SRC.trees, popupEnabled:false,
      renderer:{type:'simple', symbol:{type:'point-3d', symbolLayers:[
        {type:'object', resource:{primitive:'cylinder'}, material:{color:[110,80,50]}, width:0.5, depth:0.5, height:3, anchor:'bottom'},
        {type:'object', resource:{primitive:'sphere'}, material:{color:[78,140,62]}, width:6, depth:6, height:6.5, anchor:'relative', anchorPosition:{x:0, y:0, z:-0.85}}]}}});
    const mesh = new M.IntegratedMeshLayer({url: SRC.mesh});
    // popisky: městské části (větší) a ulice (zblízka)
    const label = (size, color, halo, weight) => ({type:'label-3d', symbolLayers:[{type:'text', material:{color}, halo:{color:halo, size:1.6}, size, font:{family:'Inter, Arial, sans-serif', weight}}]});
    const districts = new M.FeatureLayer({url: SRC.districts, definitionExpression:'obec = 554782', outFields:['nazev'], popupEnabled:false,
      minScale: 150000, maxScale: 0, elevationInfo:{mode:'on-the-ground'},
      renderer:{type:'simple', symbol:{type:'simple-fill', color:[0,0,0,0], outline:{color:[124,58,237,0.7], width:1.5, style:'dash'}}},
      labelingInfo:[{labelExpressionInfo:{expression:'$feature.nazev'}, symbol:label(15, [70,30,140], [255,255,255,0.95], 'bold'), maxScale:2500}]});
    const streets = new M.FeatureLayer({url: SRC.streets, outFields:['nazev'], popupEnabled:false,
      minScale: 7000, maxScale: 0, elevationInfo:{mode:'relative-to-ground', offset:4},
      renderer:{type:'simple', symbol:{type:'simple-line', color:[0,0,0,0], width:0}},
      labelingInfo:[{labelExpressionInfo:{expression:'$feature.nazev'}, symbol:label(11, [30,30,30], [255,255,255,0.95], 'bold')}]});
    this.layers = {buildings, trees, mesh};
    this.gRoute = new M.GraphicsLayer({elevationInfo:{mode:'relative-to-ground', offset:1.5}});
    this.gMe    = new M.GraphicsLayer({elevationInfo:{mode:'relative-to-ground', offset:2}});
    this.gVeh   = new M.GraphicsLayer({elevationInfo:{mode:'relative-to-ground', offset:3}});
    m.addMany([mesh, buildings, trees, districts, streets, this.gRoute, this.gMe, this.gVeh]);
    this.setStyle(store.get('3dstyle', 'foto'), true);
    const c = map.getCenter();
    this.view = new M.SceneView({container: el, map: m,
      qualityProfile: isMobile() ? 'low' : 'medium',
      camera: {position: this.camPos(c, map.getZoom(), 0, 55), heading: 0, tilt: 55},
      environment: {lighting: {type:'sun', directShadowsEnabled: !isMobile()}, atmosphereEnabled: false, starsEnabled: false},
      ui: {components: ['attribution']},
      popupEnabled: false,
      padding: isMobile() ? {top: 60, bottom: Math.round(innerHeight * 0.4)} : {left: 420}});
    this.view.when(() => toast('3D model Prahy · © IPR Praha', 1800)).catch(() => {});
    // klepnutí: výběr cíle (pokud se vybírá), jinak info o vozidle
    this.view.on('click', async ev => {
      if (Pick.which){ const p = ev.mapPoint; if (p) Pick.choose({lat:p.latitude, lng:p.longitude}); return; }
      const hit = await this.view.hitTest(ev, {include:[this.gVeh]});
      const g = hit.results[0]?.graphic; if (g) this.vehInfo(g.attributes.id, g.attributes.o, g.geometry);
    });
    // posun 3D pohledu → stejný výřez v Leafletu (načte vozidla a zastávky)
    this.view.watch('stationary', st => { if (st) this.syncTo2D(); });
    this.view.watch('interacting', i => {
      if (!i) return;
      Veh.follow = false; if (Nav.active) Nav.follow = false;
      if (isMobile()){ if (!panel.classList.contains('hide')) setPanel('hide'); if (Nav.active) $('#nav').classList.add('mini'); }   // jako při posunu 2D mapy
    });
    this.onMove = () => this.syncTo3D();
    map.on('moveend', this.onMove);
    if (!Veh.on) Veh.toggle(true);
    this.timer = setInterval(() => this.draw(), 1000);
    this.draw();
    $('#attrMap').dataset.orig ??= $('#attrMap').innerHTML;
    $('#attrMap').innerHTML = '3D model © <a href="https://geoportalpraha.cz" target="_blank" rel="noopener">IPR Praha</a>';
  },
  /* styl 3D: fotorealistický (barevný, se zelení) ↔ model budov se stromy */
  setStyle(st, quiet){
    this.style = STYLES[st] ? st : 'foto'; store.set('3dstyle', this.style);
    const L3 = this.layers; if (!L3) return;
    L3.mesh.visible = this.style === 'foto';
    L3.buildings.visible = L3.trees.visible = this.style === 'model';
    if (!quiet) toast(STYLES[this.style], 1500);
  },
  cycleStyle(){ this.setStyle(this.style === 'foto' ? 'model' : 'foto'); },
  disable(){
    this.on = false; document.body.classList.remove('in3d'); store.set('3d', false);
    $('#b3d').classList.remove('on');
    clearInterval(this.timer); map.off('moveend', this.onMove);
    if (this.view){ const ctr = this.view.center; if (ctr) map.setView([ctr.latitude, ctr.longitude], map.getZoom(), {animate:false}); this.view.destroy(); this.view = null; }
    $('#map3d')?.remove(); this.graphics.clear(); this.routeSig = ''; this.layers = null;
    if ($('#attrMap').dataset.orig) $('#attrMap').innerHTML = $('#attrMap').dataset.orig;
    map.invalidateSize();
  },
  /* kamera nakloněná za středem mapy tak, aby byl střed uprostřed obrazovky */
  camPos(c, zoom, heading, tilt){
    const alt = 40000000 / Math.pow(2, zoom) * 0.9;                    // výška nad zemí podle zoomu Leafletu
    const back = alt * Math.tan(tilt * Math.PI / 180);                 // jak daleko za středem kamera stojí
    const h = heading * Math.PI / 180;
    const dLat = -back * Math.cos(h) / 111320, dLon = -back * Math.sin(h) / (111320 * Math.cos(c.lat * Math.PI / 180));
    return {latitude: c.lat + dLat, longitude: c.lng + dLon, z: alt + 250};
  },
  syncTo2D(){
    const v = this.view; if (!v?.center) return;
    const z = Math.max(12, Math.min(18, Math.round(v.zoom)));
    this.syncing = true;
    map.setView([v.center.latitude, v.center.longitude], z, {animate:false});
    setTimeout(() => { this.syncing = false; }, 80);
  },
  syncTo3D(){                         // aplikace posunula mapu (navigace, sledování vozu, hledání) → posunout i 3D
    if (this.syncing || !this.view?.center || this.view.interacting) return;
    const c = map.getCenter(), v = this.view;
    if (dist([c.lat, c.lng], [v.center.latitude, v.center.longitude]) < 40) return;
    v.goTo({center:[c.lng, c.lat]}, {animate:true, duration:800}).catch(() => {});
  },
  draw(){
    if (!this.view || !mods) return;
    const {Graphic} = mods, now = Date.now(), alive = new Set();
    let n = 0;
    for (const [id, s] of Veh.current()){
      if (++n > 400) break;
      const t = s.trips[0];
      const o = {routeShortName:t.routeShortName, displayName:t.displayName, routeColor:s.routeColor, mode:s.mode, routeType:s.routeType};
      if (Veh.hidden.has(vtype(o))) continue;
      const frac = now < s.t0 ? 0 : (now - s.t0) / Math.max(1, s.t1 - s.t0);
      const {pos} = posAt(s, frac); if (!pos) continue;
      alive.add(id);
      const delay = s.realTime && s.scheduledDeparture ? Math.round((s.t0 - new Date(s.scheduledDeparture))/60000) : 0;
      const dc = delay >= DELAY_BAD ? 'd2' : delay >= DELAY_WARN ? 'd1' : '';
      const bg = lineColor(o), mine = !!Veh.focus?.trips.has(id);
      const b = badgeImg(bg, textColor(o, bg), String(t.routeShortName || t.displayName || ''), baseType(o), dc, mine);
      const geometry = {type:'point', longitude:pos[1], latitude:pos[0]};
      let g = this.graphics.get(id);
      if (!g || g.attributes.key !== b.url){
        if (g) this.gVeh.remove(g);
        g = new Graphic({geometry, attributes:{id, o, key:b.url}, symbol:{type:'point-3d',
          symbolLayers:[{type:'icon', resource:{href:b.url}, size: b.h * 1.0, anchor:'bottom'}],
          verticalOffset:{screenLength:26, maxWorldLength:120, minWorldLength:8},
          callout:{type:'line', size:1.5, color:[255,255,255,0.9], border:{color:[0,0,0,0.35]}}}});
        this.gVeh.add(g); this.graphics.set(id, g);
      } else g.geometry = geometry;
    }
    for (const [id, g] of this.graphics) if (!alive.has(id)){ this.gVeh.remove(g); this.graphics.delete(id); }
    this.drawMe(); this.drawRoutes(); this.fitPadding();
    // sledování vozu / jízdy: držet ho ve středu
    const followId = Veh.follow ? Veh.sel : (Nav.active?.ride && Nav.follow ? Nav.active.lineObj?.tripId : null);
    const fg = followId && this.graphics.get(followId);
    if (fg && !this.view.interacting){
      const sp = this.view.toScreen(fg.geometry);
      if (!sp || sp.x < innerWidth*0.2 || sp.x > innerWidth*0.8 || sp.y < innerHeight*0.25 || sp.y > innerHeight*0.65)
        this.view.goTo({center:[fg.geometry.longitude, fg.geometry.latitude]}, {animate:true, duration:900}).catch(() => {});
    }
  },
  fitPadding(){                       // střed 3D pohledu nad spodním menu (mění se podle vytažení menu)
    if (!isMobile()) return;
    const b = Math.round(Math.min(innerHeight * 0.6, Math.max(0, innerHeight - panel.getBoundingClientRect().top)));
    if (Math.abs((this.view.padding.bottom || 0) - b) > 30) this.view.padding = {...this.view.padding, bottom: b};
  },
  drawMe(){
    const {Graphic} = mods; this.gMe.removeAll();
    if (!me) return;
    this.gMe.add(new Graphic({geometry:{type:'point', longitude:me[1], latitude:me[0]}, symbol:{type:'point-3d',
      symbolLayers:[{type:'icon', resource:{primitive:'circle'}, size:16, material:{color:'#3b82f6'}, outline:{color:'#fff', size:3}}]}}));
  },
  /* trasy z 2D mapy (spojení, jízda, vybraný spoj) přenést do 3D */
  drawRoutes(){
    const {Graphic} = mods, items = [];
    for (const grp of [gRoute, gTrip]) grp.eachLayer(l => items.push(l));
    const sig = items.map(l => L.stamp(l)).join(',');
    if (sig === this.routeSig) return;
    this.routeSig = sig; this.gRoute.removeAll();
    for (const l of items){
      if (l instanceof L.Polyline && !(l instanceof L.Polygon)){
        const o = l.options; let ll = l.getLatLngs(); if (Array.isArray(ll[0])) ll = ll.flat();
        if (ll.length < 2 || (o.color === '#fff' && o.weight > 7)) continue;          // bílé podkladové linky vynechat
        const dashed = !!o.dashArray;
        this.gRoute.add(new Graphic({geometry:{type:'polyline', paths:[ll.map(p => [p.lng, p.lat])]},
          symbol:{type:'line-3d', symbolLayers:[{type:'line', size:(o.weight||5) * 0.8, material:{color:o.color}, join:'round', cap:'round', pattern: dashed ? {type:'style', style:'dot'} : undefined}]}}));
      } else if (l instanceof L.CircleMarker){
        const p = l.getLatLng(), o = l.options;
        this.gRoute.add(new Graphic({geometry:{type:'point', longitude:p.lng, latitude:p.lat}, symbol:{type:'point-3d',
          symbolLayers:[{type:'icon', resource:{primitive:'circle'}, size:(o.radius||5)*2, material:{color:o.fillColor||'#fff'}, outline:{color:o.color||'#111', size:2}}]}}));
      } else if (l instanceof L.Marker){
        const p = l.getLatLng();
        this.gRoute.add(new Graphic({geometry:{type:'point', longitude:p.lng, latitude:p.lat}, symbol:{type:'point-3d',
          symbolLayers:[{type:'icon', resource:{primitive:'kite'}, size:18, material:{color:'#111'}, outline:{color:'#fff', size:2}}],
          verticalOffset:{screenLength:20}, callout:{type:'line', size:1.5, color:'#111'}}}));
      }
    }
  },
  /* info o vozidle po klepnutí: linka, směr, zpoždění, příští zastávky */
  async vehInfo(id, o, geom){
    const box = $('#v3info'); box.style.display = 'block';
    box.innerHTML = `<div class="row">${badge(o)} <span class="spin"></span><button class="btn sec sm" id="v3x" style="margin-left:auto">✕</button></div>`;
    $('#v3x').onclick = () => { box.style.display = 'none'; Veh.sel = null; Veh.follow = false; gTrip.clearLayers(); };
    Veh.sel = id; Veh.follow = false;
    try{
      const it = await api('/api/v6/trip', {tripId:id, language:'cs'});
      if (Veh.sel !== id) return;
      const legs = it.legs.filter(l => l.tripId || l.mode !== 'WALK'), leg = legs[0] || it.legs[0];
      const head = leg.headsign || legs[legs.length-1].to.name;
      const stops = []; legs.forEach((l, i) => { if (i===0) stops.push(l.from); stops.push(...(l.intermediateStops||[]), l.to); });
      const tOf = p => p.departure || p.arrival, sch = p => p.scheduledDeparture || p.scheduledArrival, now = Date.now();
      const next = stops.filter(p => tOf(p) && new Date(tOf(p)) >= now - 30000);
      const dl = next[0] && sch(next[0]) ? Math.round((new Date(tOf(next[0])) - new Date(sch(next[0])))/60000) : null;
      // trasa spoje do 2D vrstvy → přenese se i do 3D
      gTrip.clearLayers();
      const pts = legs.flatMap(l => l.legGeometry?.points ? decodePoly(l.legGeometry.points, l.legGeometry.precision||6) : []);
      if (pts.length > 1) L.polyline(pts, {color:lineColor(leg), weight:6}).addTo(gTrip);
      box.innerHTML = `<div class="row">${badge(leg)}<b style="flex:1;min-width:0">→ ${esc(head)}</b><button class="btn sec sm" id="v3x">✕</button></div>
        <div class="sm mut" style="margin:4px 0">${dl == null ? 'dle jízdního řádu' : dl > 0 ? `<span class="late">zpoždění ${dl} min</span>` : dl < 0 ? `náskok ${-dl} min` : '<span class="tok">jede včas</span>'}</div>
        ${next.slice(0, 5).map(p => `<div class="sm" style="display:flex;gap:8px;padding:2px 0"><b style="width:40px">${fmtT(tOf(p))}</b><span>${esc(p.name)}</span></div>`).join('') || '<div class="sm">Spoj je na konečné.</div>'}
        <button class="btn sm" id="v3f" style="width:100%;margin-top:6px">📍 Sledovat</button>`;
      $('#v3x').onclick = () => { box.style.display = 'none'; Veh.sel = null; Veh.follow = false; gTrip.clearLayers(); };
      $('#v3f').onclick = () => { Veh.follow = !Veh.follow; $('#v3f').textContent = Veh.follow ? '🔒 Sleduji' : '📍 Sledovat'; };
    } catch(e){ box.innerHTML = `${badge(o)} Trasu spoje se nepodařilo načíst. <button class="btn sec sm" id="v3x">✕</button>`; $('#v3x').onclick = () => { box.style.display = 'none'; }; }
  },
};
window.Map3D = Map3D;
})();
