(() => {
  const questions=[
    ["usefulness1","Die StadtApp hilft mir, mich meiner Stadt verbunden zu fühlen."],["usefulness2","Mit der StadtApp fühle ich mich meiner Stadt stärker verbunden."],["usefulness3","Mit der StadtApp entdecke ich, was mich mit meiner Stadt verbindet."],["usefulness4","Ich finde die StadtApp nützlich, um mich meiner Stadt verbunden zu fühlen."],["ease1","Meine Interaktion mit der StadtApp ist klar und verständlich."],["ease2","Die Nutzung der StadtApp erfordert keine große geistige Anstrengung."],["ease3","Es fällt mir leicht, mit der StadtApp Orte und Touren zu entdecken und anzulegen."],["ease4","Ich finde die StadtApp leicht zu bedienen."]
  ];
  const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let records=[];
  const score=(r,id)=>{const n=Number(r.answers?.[id]?.score);return Number.isInteger(n)&&n>=1&&n<=7?n:null;};
  const values=id=>records.map(r=>score(r,id)).filter(v=>v!==null);
  const mean=arr=>arr.length?(arr.reduce((a,b)=>a+b,0)/arr.length):null;
  function renderOverview(){
    const root=document.getElementById("admin-overview");
    const overall=questions.map(([id])=>({id,avg:mean(values(id)),n:values(id).length}));
    const group=(title,subset)=>'<div class="admin-chart-group"><h3>'+title+'</h3>'+subset.map(q=>'<div class="admin-mean-row"><span>'+esc(questions.find(x=>x[0]===q.id)[1])+'</span><div class="admin-mean-track"><div class="admin-mean-fill" style="width:'+((q.avg||0)/7*100)+'%"></div></div><strong>'+(q.avg===null?'–':q.avg.toFixed(2).replace(".",","))+' / 7</strong></div>').join("")+'</div>';
    const allValues=overall.flatMap(q=>values(q.id));
    const overallAvg=mean(allValues);
    let html='<div class="admin-kpis"><div><strong>'+records.length+'</strong><span>Feedback-Einsendungen</span></div><div><strong>'+(overallAvg===null?'–':overallAvg.toFixed(2).replace(".",","))+' / 7</strong><span>Gesamtdurchschnitt</span></div></div>';
    html+='<h3>Alle acht Fragen im Vergleich</h3><p class="admin-chart-note">Durchschnitt je Frage auf einer Skala von 1 bis 7.</p>'+group("Alle Fragen",overall);
    for(const [title,subset] of [["Verbundensein / Nützlichkeit",overall.slice(0,4)],["Bedienbarkeit / Einfachheit",overall.slice(4)]]) html+=group(title,subset);
    html+='<h3>Antwortverteilung je Frage</h3><p class="admin-chart-note">Wie oft wurde jede Bewertung von 1 bis 7 vergeben?</p>';
    html+='<div class="admin-distributions">'+questions.map(([id,text],i)=>{const vs=values(id);const counts=Array.from({length:7},(_,k)=>vs.filter(v=>v===k+1).length);const max=Math.max(1,...counts);return '<div class="admin-dist"><strong>'+(i+1)+'. '+esc(text)+'</strong><div class="admin-bars">'+counts.map((n,k)=>'<div class="admin-bar-col"><span>'+n+'</span><div class="admin-bar-track"><div class="admin-bar-fill" style="height:'+(n/max*100)+'%"></div></div><small>'+(k+1)+'</small></div>').join("")+'</div><small class="admin-chart-note">'+vs.length+' Bewertungen · Durchschnitt '+(mean(vs)===null?'–':mean(vs).toFixed(2).replace(".",","))+'</small></div>';}).join("")+'</div>';
    root.innerHTML=html;
  }
  function renderRecords(){
    const root=document.getElementById("admin-records");
    if(!records.length){root.innerHTML="<p>Noch keine Feedback-Antworten vorhanden.</p>";return;}
    root.innerHTML=records.slice().reverse().map((r,index)=>{const number=records.length-index;return '<details class="admin-record"><summary><span><strong>Feedback-Einsendung '+number+'</strong><span class="admin-meta"> · '+esc(r.createdAt?new Date(r.createdAt).toLocaleString("de-DE"):"Zeitpunkt unbekannt")+'</span></span><span class="admin-open-hint">Antworten anzeigen</span></summary><div class="admin-record-body">'+questions.map(([id,text],i)=>{const a=r.answers?.[id]||{};return '<div class="admin-answer"><p><strong>'+(i+1)+'. '+esc(text)+'</strong></p><p>Bewertung: <strong>'+esc(a.score??"–")+' / 7</strong></p><p><strong>Persönliche Begründung:</strong></p><div class="admin-reason">'+esc(a.reason||"Keine Begründung angegeben.")+'</div></div>';}).join("")+'<section class="admin-free-text"><h3>Freitextantworten im Überblick</h3><p class="admin-free-text-intro">Hier findest du alle zusätzlich eingetippten Antworten und Begründungen dieser Einsendung gesammelt.</p>'+questions.map(([id,text],i)=>{const reason=(r.answers?.[id]?.reason||"").trim();return reason?'<div class="admin-free-text-item"><strong>'+ (i+1)+'. '+esc(text)+'</strong><p>'+esc(reason)+'</p></div>':"";}).join("")+'<div class="admin-free-text-item admin-additional-text"><strong>Zusätzliche Antworten / Gesprächsnotizen</strong><p>'+esc((r.additional||"").trim()||"Keine zusätzlichen Antworten eingetragen.")+'</p></div></section></div></details>';}).join("");
  }
  fetch("/api/admin/feedback").then(async r=>{if(r.status===401){location.href="/admin";return;}if(!r.ok)throw Error();records=await r.json();document.getElementById("admin-status").textContent=records.length+" gespeicherte Feedback-Einsendungen";renderOverview();renderRecords();}).catch(()=>{document.getElementById("admin-status").textContent="Daten konnten nicht geladen werden. Bitte erneut anmelden.";});
  document.getElementById("admin-export").addEventListener("click",()=>{const rows=[["Feedback-Einsendung","Aussage","Bewertung","Persönliche Begründung","Zusätzliche Notizen","Zeitpunkt"]];records.forEach((r,i)=>questions.forEach(([id,text])=>rows.push(["Feedback-Einsendung "+(i+1),text,r.answers?.[id]?.score??"",r.answers?.[id]?.reason||"",r.additional||"",r.createdAt||""])));const csv=rows.map(row=>row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(";")).join("\r\n");const url=URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="stadtapp-feedback-admin.csv";a.click();URL.revokeObjectURL(url);});
})();
