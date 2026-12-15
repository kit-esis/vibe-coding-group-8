(() => {
  const questions=[
    ["usefulness1","Die StadtApp hilft mir, mich meiner Stadt verbunden zu fühlen."],["usefulness2","Mit der StadtApp fühle ich mich meiner Stadt stärker verbunden."],["usefulness3","Mit der StadtApp entdecke ich, was mich mit meiner Stadt verbindet."],["usefulness4","Ich finde die StadtApp nützlich, um mich meiner Stadt verbunden zu fühlen."],["ease1","Meine Interaktion mit der StadtApp ist klar und verständlich."],["ease2","Die Nutzung der StadtApp erfordert keine große geistige Anstrengung."],["ease3","Es fällt mir leicht, mit der StadtApp Orte und Touren zu entdecken und anzulegen."],["ease4","Ich finde die StadtApp leicht zu bedienen."]
  ];
  const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let records=[];const names={"Person 1":"Teilnehmer A","Person 2":"Teilnehmer B","Person 3":"Teilnehmer C"};
  function render(){
    const root=document.getElementById("admin-records");
    if(!records.length){root.innerHTML="<p>Noch keine Feedback-Antworten vorhanden.</p>";return;}
    root.innerHTML=records.map(r=>'<article class="admin-record"><h3>'+esc(names[r.participant]||"Teilnehmer")+'</h3><div class="admin-meta">Gespeichert: '+esc(r.createdAt?new Date(r.createdAt).toLocaleString("de-DE"):"–")+'</div>'+
      questions.map(([id,text],i)=>{const a=r.answers?.[id]||{};return '<div class="admin-answer"><p><strong>'+(i+1)+'. '+esc(text)+'</strong></p><p>Bewertung: <strong>'+esc(a.score??"–")+' / 7</strong></p><p><strong>Persönliche Begründung:</strong></p><div class="admin-reason">'+esc(a.reason||"Keine Begründung angegeben.")+'</div></div>';}).join("")+
      '<div class="admin-answer"><p><strong>Zusätzliche Antworten und Gesprächsnotizen</strong></p><div class="admin-reason">'+esc(r.additional||"Keine zusätzlichen Notizen.")+'</div></div></article>').join("");
  }
  fetch("/api/admin/feedback").then(async r=>{if(r.status===401){location.href="/admin";return;}if(!r.ok)throw Error();records=await r.json();document.getElementById("admin-status").textContent=records.length+" gespeicherte Teilnehmer-Datensätze";render();}).catch(()=>{document.getElementById("admin-status").textContent="Daten konnten nicht geladen werden. Bitte erneut anmelden.";});
  document.getElementById("admin-export").addEventListener("click",()=>{const rows=[["Teilnehmer","Aussage","Bewertung","Persönliche Begründung","Zusätzliche Notizen","Zeitpunkt"]];for(const r of records)for(const [id,text] of questions)rows.push([names[r.participant]||"Teilnehmer",text,r.answers?.[id]?.score??"",r.answers?.[id]?.reason||"",r.additional||"",r.createdAt||""]);const csv=rows.map(row=>row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(";")).join("\r\n");const url=URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="stadtapp-feedback-admin.csv";a.click();URL.revokeObjectURL(url);});
})();