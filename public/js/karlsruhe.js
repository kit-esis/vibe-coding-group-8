(() => {
  const places = [
    {id:"schloss",name:"Karlsruher Schloss",short:"Schloss Karlsruhe",category:"Sehenswürdigkeiten",icon:"🏛️",lat:49.0134,lng:8.4044,desc:"Barockes Schloss im Zentrum des Karlsruher Fächers."},
    {id:"marktplatz",name:"Marktplatz mit Pyramide",short:"Marktplatz",category:"Sehenswürdigkeiten",icon:"📍",lat:49.0091,lng:8.4038,desc:"Zentraler Platz mit der markanten Pyramide."},
    {id:"zoo",name:"Zoologischer Stadtgarten",short:"Zoo & Stadtgarten",category:"Parks",icon:"🦒",lat:49.0022,lng:8.3983,desc:"Grüne Parkanlage und Tiergarten nahe dem Hauptbahnhof."},
    {id:"zkm",name:"ZKM | Zentrum für Kunst und Medien",short:"ZKM",category:"Kultur",icon:"🎨",lat:49.0007,lng:8.3858,desc:"Kunst- und Medienzentrum in einer ehemaligen Munitionsfabrik."},
    {id:"kit",name:"KIT Campus Süd",short:"KIT",category:"Campus",icon:"🎓",lat:49.0094,lng:8.4115,desc:"Historischer Südcampus des Karlsruher Instituts für Technologie."},
    {id:"turmberg",name:"Turmberg",short:"Turmberg-Aussicht",category:"Draußen",icon:"🌄",lat:48.9995,lng:8.4757,desc:"Aussicht über Durlach und die Rheinebene."},
    {id:"botanical",name:"Botanischer Garten",short:"Botanischer Garten",category:"Parks",icon:"🌿",lat:49.0154,lng:8.4005,desc:"Ruhiger Garten direkt neben dem Schlossbezirk."},
    {id:"alter",name:"Kreativpark Alter Schlachthof",short:"Alter Schlachthof",category:"Kultur",icon:"🎭",lat:49.0139,lng:8.4250,desc:"Kreativquartier auf dem Gelände des ehemaligen Schlachthofs."}
  ];
  const categories=[["Alle","✦"],["Sehenswürdigkeiten","⌖"],["Parks","♧"],["Kultur","◈"],["Draußen","↟"],["Campus","◎"]];
  const map=L.map("map",{zoomControl:false,scrollWheelZoom:true,maxBounds:[[48.93,8.27],[49.09,8.55]],maxBoundsViscosity:.85}).setView(window.CITY.center,window.CITY.zoom);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>'}).addTo(map);
  L.control.zoom({position:"bottomright"}).addTo(map);
  const markers=new Map(),list=document.getElementById("places"),filters=document.getElementById("filters");
  let activeCategory="Alle",query="",selected=null,routeLayer=null,locationMarker=null;
  const escapeHtml=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const iconFor=(p,active=false)=>L.divIcon({className:"",html:`<div class="pin ${active?"is-selected":""}"><div class="pin-core"><span>${p.icon}</span></div></div>`,iconSize:[36,42],iconAnchor:[18,39],popupAnchor:[0,-36]});
  places.forEach(p=>{
    const marker=L.marker([p.lat,p.lng],{icon:iconFor(p)}).bindPopup(`<div class="pop-title">${escapeHtml(p.name)}</div><div class="pop-meta">${escapeHtml(p.category)} · Karlsruhe</div><button class="pop-btn" onclick="window.kaShowPlace('${p.id}')">Ort ansehen</button>`).addTo(map);
    marker.on("click",()=>selectPlace(p.id,false));
    markers.set(p.id,marker);
  });
  function renderFilters(){
    filters.innerHTML=categories.map(([name,icon])=>`<button class="filter ${activeCategory===name?"active":""}" data-category="${name}"><span class="filter-icon">${icon}</span>${name}</button>`).join("");
    filters.querySelectorAll("button").forEach(button=>button.addEventListener("click",()=>{activeCategory=button.dataset.category;renderFilters();renderPlaces()}));
  }
  function filteredPlaces(){return places.filter(p=>(activeCategory==="Alle"||p.category===activeCategory)&&(!query||`${p.name} ${p.short} ${p.category}`.toLowerCase().includes(query)))}
  function renderPlaces(){
    const visible=filteredPlaces();
    list.innerHTML=visible.length?visible.map(p=>`<button class="place ${selected===p.id?"selected":""}" data-id="${p.id}"><span class="place-icon">${p.icon}</span><span class="place-text"><span class="place-name">${escapeHtml(p.name)}</span><span class="place-meta">${escapeHtml(p.category)} · Karlsruhe</span></span><span class="place-arrow">›</span></button>`).join(""):'<div class="empty">Keine Orte gefunden. Ändere deine Suche.</div>';
    list.querySelectorAll(".place").forEach(button=>button.addEventListener("click",()=>selectPlace(button.dataset.id,true)));
    document.getElementById("count").textContent=`${visible.length} ${visible.length===1?"Ort":"Orte"}`;
    document.getElementById("visible-count").textContent=visible.length;
    places.forEach(p=>{const marker=markers.get(p.id),show=visible.includes(p);if(show&&!map.hasLayer(marker))marker.addTo(map);if(!show&&map.hasLayer(marker))map.removeLayer(marker);marker.setIcon(iconFor(p,selected===p.id))});
  }
  function selectPlace(id,pan=true){
    const place=places.find(p=>p.id===id);if(!place)return;
    selected=id;renderPlaces();
    if(pan){map.flyTo([place.lat,place.lng],Math.max(map.getZoom(),15),{duration:.7});markers.get(id).openPopup()}
    else map.panTo([place.lat,place.lng],{animate:true});
  }
  window.kaShowPlace=id=>selectPlace(id,true);
  renderFilters();renderPlaces();
  document.getElementById("search").addEventListener("input",event=>{query=event.target.value.trim().toLowerCase();renderPlaces()});
  document.addEventListener("keydown",event=>{if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==="k"){event.preventDefault();document.getElementById("search").focus()}if(event.key==="Escape"){document.getElementById("search").value="";query="";renderPlaces();document.getElementById("search").blur()}});
  function notify(message){const status=document.getElementById("status");status.textContent=message;status.classList.add("show");clearTimeout(notify.timer);notify.timer=setTimeout(()=>status.classList.remove("show"),4500)}
  function clearRoute(){if(routeLayer){map.removeLayer(routeLayer);routeLayer=null}}
  async function routeTo(id="turmberg"){
    const destination=places.find(p=>p.id===id),origin=places.find(p=>p.id==="marktplatz");if(!destination)return;
    clearRoute();notify(`Route zum ${destination.short} wird gesucht…`);
    const url=`https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson`;
    try{
      const response=await fetch(url);if(!response.ok)throw Error("route service");
      const data=await response.json();if(!data.routes||!data.routes[0])throw Error("route unavailable");
      const route=data.routes[0];routeLayer=L.geoJSON(route.geometry,{style:{color:"#1f6b50",weight:5,opacity:.85}}).addTo(map);
      map.fitBounds(routeLayer.getBounds(),{padding:[80,80]});notify(`Routenvorschau · ${(route.distance/1000).toFixed(1)} km · Fahrt ab Marktplatz`);
    }catch(error){
      routeLayer=L.polyline([[origin.lat,origin.lng],[destination.lat,destination.lng]],{color:"#1f6b50",weight:4,dashArray:"8 8",opacity:.8}).addTo(map);
      map.fitBounds(routeLayer.getBounds(),{padding:[80,80]});notify("Routing nicht erreichbar – die gestrichelte Linie zeigt die direkte Verbindung.");
    }
  }
  document.getElementById("route").addEventListener("click",()=>routeTo(selected||"turmberg"));
  document.getElementById("tour").addEventListener("click",()=>routeTo("turmberg"));
  document.getElementById("reset").addEventListener("click",()=>{query="";activeCategory="Alle";selected=null;document.getElementById("search").value="";renderFilters();renderPlaces();clearRoute();map.flyTo(window.CITY.center,window.CITY.zoom)});
  document.getElementById("locate").addEventListener("click",()=>{
    if(!navigator.geolocation){notify("Der Standort ist in diesem Browser nicht verfügbar.");return}
    notify("Standort wird gesucht…");
    navigator.geolocation.getCurrentPosition(position=>{
      const point=[position.coords.latitude,position.coords.longitude];
      if(locationMarker)map.removeLayer(locationMarker);
      locationMarker=L.marker(point,{icon:L.divIcon({className:"",html:'<div class="you-pin"></div>',iconSize:[18,18],iconAnchor:[9,9]})}).addTo(map).bindPopup("Du bist hier");
      map.flyTo(point,15);locationMarker.openPopup();notify("Dein Standort wird angezeigt.");
    },()=>notify("Standortfreigabe wurde nicht erteilt."),{enableHighAccuracy:true,timeout:9000});
  });
  window.addEventListener("resize",()=>setTimeout(()=>map.invalidateSize(),150));
  setTimeout(()=>map.invalidateSize(),250);
})();
