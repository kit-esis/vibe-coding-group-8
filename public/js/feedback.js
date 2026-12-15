(() => {
  const questions = [
    {id:"usefulness1",group:"usefulness",text:"Die StadtApp hilft mir, mich meiner Stadt verbunden zu fühlen."},
    {id:"usefulness2",group:"usefulness",text:"Mit der StadtApp fühle ich mich meiner Stadt stärker verbunden."},
    {id:"usefulness3",group:"usefulness",text:"Mit der StadtApp entdecke ich, was mich mit meiner Stadt verbindet."},
    {id:"usefulness4",group:"usefulness",text:"Ich finde die StadtApp nützlich, um mich meiner Stadt verbunden zu fühlen."},
    {id:"ease1",group:"ease",text:"Meine Interaktion mit der StadtApp ist klar und verständlich."},
    {id:"ease2",group:"ease",text:"Die Nutzung der StadtApp erfordert keine große geistige Anstrengung."},
    {id:"ease3",group:"ease",text:"Es fällt mir leicht, mit der StadtApp Orte und Touren zu entdecken und anzulegen."},
    {id:"ease4",group:"ease",text:"Ich finde die StadtApp leicht zu bedienen."}
  ];
  const $ = id => document.getElementById(id);
  let records = [];
  const esc = s => String(s ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function renderQuestions() {
    for (const group of ["usefulness","ease"]) {
      $(group+"-questions").innerHTML = questions.filter(q=>q.group===group).map((q,i)=>`
        <article class="question" data-question="${q.id}">
          <p class="question-text">${i+1}. ${q.text}</p>
          <div class="rating-row" role="radiogroup" aria-label="Bewertung 1 bis 7">${[1,2,3,4,5,6,7].map(n=>`<label class="rating-option"><input type="radio" name="${q.id}" value="${n}"><span>${n}</span></label>`).join("")}</div>
          <div class="rating-hints"><span>Stimme überhaupt nicht zu</span><span>Stimme voll und ganz zu</span></div>
          <div class="reason"><label for="reason-${q.id}">Warum genau dieser Wert?</label><input id="reason-${q.id}" type="text" maxlength="2000" placeholder="Begründung / möglichst wörtliches Zitat"></div>
        </article>`).join("");
    }
  }
  function selectedParticipant() { return $("participant").value; }
  function loadParticipant() {
    const record=records.find(r=>r.participant===selectedParticipant());
    $("participant-name").value=record?.participantName||"";
    $("additional").value=record?.additional||"";
    for(const q of questions){
      document.querySelectorAll(`input[name="${q.id}"]`).forEach(el=>el.checked=Number(el.value)===record?.answers?.[q.id]?.score);
      $("reason-"+q.id).value=record?.answers?.[q.id]?.reason||"";
    }
    updateProgress();
  }
  function updateProgress(){
    const count=questions.filter(q=>document.querySelector(`input[name="${q.id}"]:checked`)).length;
    $("progress").textContent=count+" / 8 beantwortet";
  }
  async function refresh(){
    try{const r=await fetch("/api/feedback");if(!r.ok)throw Error();records=await r.json();renderResults();loadParticipant();}
    catch(e){$("save-status").textContent="Antworten konnten nicht geladen werden.";}
  }
  function average(ids){
    const vals=records.flatMap(r=>ids.map(id=>r.answers?.[id]?.score).filter(v=>Number.isInteger(v)&&v>=1&&v<=7));
    return {mean:vals.length?(vals.reduce((a,b)=>a+b,0)/vals.length).toFixed(2):"–",count:vals.length};
  }
  function renderResults(){
    for(const group of ["usefulness","ease"]){
      const a=average(questions.filter(q=>q.group===group).map(q=>q.id));
      $(group+"-average").textContent=a.mean;
      $(group+"-count").textContent=a.count+" Bewertungen";
    }
    $("participant-status").textContent=records.length+" von 3 Personen mit gespeicherten Antworten.";
    $("question-averages").innerHTML=questions.map(q=>{
      const a=average([q.id]);return `<div class="question-average"><span>${esc(q.text)}</span><strong>${a.mean} · n=${a.count}</strong></div>`;
    }).join("");
  }
  $("feedback-form").addEventListener("change",updateProgress);
  $("participant").addEventListener("change",loadParticipant);
  $("feedback-form").addEventListener("submit",async e=>{
    e.preventDefault();
    const answers={};
    for(const q of questions){
      const checked=document.querySelector(`input[name="${q.id}"]:checked`);
      if(!checked){$("save-status").textContent="Bitte alle acht Aussagen bewerten.";document.querySelector(`[data-question="${q.id}"]`).scrollIntoView({behavior:"smooth",block:"center"});return;}
      answers[q.id]={score:Number(checked.value),reason:$("reason-"+q.id).value.trim()};
    }
    const button=$("save-button");button.disabled=true;$("save-status").textContent="Speichert …";
    try{
      const response=await fetch("/api/feedback",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({participant:selectedParticipant(),participantName:$("participant-name").value,answers,additional:$("additional").value})});
      const data=await response.json();if(!response.ok)throw Error(data.error||"Speichern fehlgeschlagen");
      $("save-status").textContent="Antworten gespeichert.";await refresh();
    }catch(err){$("save-status").textContent=err.message;}
    finally{button.disabled=false;}
  });
  $("export-csv").addEventListener("click",()=>{
    const rows=[["Person","Name","Aussage","Bewertung","Begründung","Zusätzliche Notizen","Zeitpunkt"]];
    for(const r of records)for(const q of questions)rows.push([r.participant,r.participantName||"",q.text,r.answers?.[q.id]?.score??"",r.answers?.[q.id]?.reason||"",r.additional||"",r.createdAt||""]);
    const csv=rows.map(row=>row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(";")).join("\r\n");
    const url=URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");a.href=url;a.download="stadtapp-feedback.csv";a.click();URL.revokeObjectURL(url);
  });
  renderQuestions();refresh();
})();