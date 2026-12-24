(function(){
"use strict";

/* BASE se carga desde js/phrases.js */

var K_PROG="englishtype.progress.v1",K_CUSTOM="englishtype.custom.v1",K_SET="englishtype.settings.v1";
var DAY=86400000;

function lsGet(k,d){try{var v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}}
function lsSet(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
function $(s){return document.querySelector(s)}

var K_DAYS="englishtype.days.v1",K_ERR="englishtype.errors.v1";
var INTERVALS=[0,1,3,7,14,30]; /* días hasta el siguiente repaso según la etapa alcanzada */
var LEARNED_STAGE=4;           /* aprendida = 4 aciertos en días distintos */
var retryQ=[],served=0,needCopy=false;
var days=lsGet(K_DAYS,{});
function dayKey(t){var d=new Date(t);return d.getFullYear()+"-"+("0"+(d.getMonth()+1)).slice(-2)+"-"+("0"+d.getDate()).slice(-2)}
function logDay(pass){
  var k=dayKey(Date.now()),d=days[k]||(days[k]={n:0,ok:0});
  d.n++;if(pass)d.ok++;
  lsSet(K_DAYS,days);
}
function streak(){
  var t=Date.now(),n=0;
  if(!days[dayKey(t)])t-=DAY; /* hoy aún no cuenta si no has practicado */
  while(days[dayKey(t)]){n++;t-=DAY}
  return n;
}
function accuracy(){
  var n=0,ok=0;
  Object.keys(days).forEach(function(k){n+=days[k].n;ok+=days[k].ok});
  return n?Math.round(ok/n*100)+"%":"–";
}
var progress=lsGet(K_PROG,{});
var errors=lsGet(K_ERR,{});
function migrate(){
  var now=Date.now();
  Object.keys(progress).forEach(function(k){
    var p=progress[k];
    if(!p||p.v===2)return;
    if(p.stage>=3){p.stage=LEARNED_STAGE;p.due=now+INTERVALS[4]*DAY} /* esquema anterior: 3 = aprendida */
    p.v=2;
  });
  lsSet(K_PROG,progress);
}
migrate();
var customLines=lsGet(K_CUSTOM,[]);
var settings=lsGet(K_SET,{rate:1.0,level:"all",voice:""});
var sentences=[];
var cur=null,submitted=false,inputs=[],targets=[];

function norm(s){
  return String(s).toLowerCase().replace(/[\u2018\u2019]/g,"'").replace(/-/g," ").replace(/[^a-z0-9' ]/g,"").replace(/\s+/g," ").trim();
}
var ONES=["zero","one","two","three","four","five","six","seven","eight","nine","ten","eleven","twelve","thirteen","fourteen","fifteen","sixteen","seventeen","eighteen","nineteen"];
var TENS=["","","twenty","thirty","forty","fifty","sixty","seventy","eighty","ninety"];
function numWords(n){
  if(n<20)return [ONES[n]];
  if(n<100)return n%10?[TENS[Math.floor(n/10)],ONES[n%10]]:[TENS[Math.floor(n/10)]];
  if(n<1000){var r=n%100;return [ONES[Math.floor(n/100)],"hundred"].concat(r?numWords(r):[])}
  var r=n%1000;return numWords(Math.floor(n/1000)).concat(["thousand"],r?numWords(r):[]);
}
function tokens(t){
  var n=norm(t);if(!n)return [];
  var out=[];
  n.split(" ").forEach(function(w){
    if(/^\d+$/.test(w)&&Number(w)<=9999)out=out.concat(numWords(Number(w)));
    else out.push(w);
  });
  return out;
}
/* Forma de comparación: sin apóstrofes y con dígitos como palabras */
function cmp(s){
  var n=norm(s).replace(/'/g,"");
  if(/^\d+$/.test(n)&&Number(n)<=9999)return numWords(Number(n)).join(" ");
  return n;
}
function lev(a,b){
  if(a===b)return 0;
  var prev=[],i,j;
  for(j=0;j<=b.length;j++)prev[j]=j;
  for(i=1;i<=a.length;i++){
    var row=[i];
    for(j=1;j<=b.length;j++)row[j]=Math.min(prev[j]+1,row[j-1]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));
    prev=row;
  }
  return prev[b.length];
}
/* 2 = correcta, 1 = errata leve (palabras de 5+ letras, 1 letra de diferencia), 0 = incorrecta */
function grade(value,target){
  var a=cmp(value),b=cmp(target);
  if(a===b)return 2;
  if(a&&b.length>=5&&lev(a,b)===1)return 1;
  return 0;
}

function buildSentences(){
  var list=BASE.map(function(r){return {id:r[1],level:r[0],text:r[1]}});
  customLines.forEach(function(line){
    var m=/^\s*(A1|A2|B1|B2|C1|C2)\s*\|\s*(.+)$/i.exec(line);
    var level=m?m[1].toUpperCase():"Propia";
    var text=(m?m[2]:line).trim();
    if(text&&!list.some(function(s){return s.id===text}))list.push({id:text,level:level,text:text});
  });
  sentences=list;
}
function pool(){
  var lv=settings.level;
  return sentences.filter(function(s){
    if(tokens(s.text).length===0||noAudio[s.id])return false;
    if(lv==="all")return true;
    if(lv==="Propia")return s.level==="Propia";
    if(lv==="Errores")return hasErrorWord(s);
    return s.level===lv;
  });
}

function stats(){
  var now=Date.now(),due=0,nw=0,learned=0,list=pool();
  list.forEach(function(s){
    var p=progress[s.id];
    if(!p)nw++;
    else if(p.due>0&&p.due<=now)due++;
    else if(p.stage>=LEARNED_STAGE)learned++;
  });
  return {due:due,nw:nw,learned:learned,total:list.length};
}
function renderStats(){
  var s=stats(),pct=s.total?Math.round(s.learned/s.total*100):0;
  $("#bar").style.width=pct+"%";$("#prog").setAttribute("aria-valuenow",pct);
  if($("#progCount"))$("#progCount").textContent=pct+"%";
  if($("#customCount"))$("#customCount").textContent=customLines.length;
  var st=streak();
  $("#hud").innerHTML=
    '<span class="pill hot" title="Practice day streak"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 1.5c.4 3-1.2 4.6-2.7 6.2C9.3 9.3 8 10.9 8 13.2c0 1.4.6 2.5 1.5 3.2-.2-1.7.5-3 1.7-4.2 1.4 1.5 3.3 2.4 3.3 5 0 .5-.1 1-.3 1.4 1.8-.9 3.3-2.8 3.3-5.5 0-3.6-2.4-5.8-4-7.7-.6-.7-.9-1.4-1-2.1zM6 14.5C6 18.6 9 22 12.2 22 9.6 21 8 18.700 8 16.500c-1-.7-2-1.200-2-2z"/></svg><span>'+st+'</span></span>'+
    '<span class="pill acc" title="Accuracy rate"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 4a6 6 0 1 1-6 6 6 6 0 0 1 6-6zm0 3a3 3 0 1 0 3 3 3 3 0 0 0-3-3z"/></svg><span>'+accuracy()+'</span></span>';
  $("#stats").innerHTML=
    '<span>Reviews <b>'+s.due+'</b></span>'+
    '<span>New <b>'+s.nw+'</b></span>'+
    '<span>Learned <b>'+s.learned+'/'+s.total+'</b></span>';
}

/* Errores por palabra: {palabra:{n:veces vista, m:veces fallada}} */
function topErrors(){
  return Object.keys(errors).filter(function(w){return errors[w].m>0})
    .sort(function(a,b){return errors[b].m-errors[a].m||(errors[b].m/errors[b].n)-(errors[a].m/errors[a].n)})
    .slice(0,8);
}
function hasErrorWord(s){
  var top=topErrors();
  return tokens(s.text).some(function(w){return top.indexOf(cmp(w))>=0});
}
function renderErrors(){
  var top=topErrors(),box=$("#errList");box.innerHTML="";
  $("#errHint").textContent=top.length?"Your most missed words. Practice the sentences that contain them.":"No mistakes recorded yet. They will appear here as you practice.";
  top.forEach(function(w){
    var s=document.createElement("span");s.className="tag";
    s.appendChild(document.createTextNode(w+" "));
    var b=document.createElement("b");b.textContent=errors[w].m+"/"+errors[w].n;
    s.appendChild(b);box.appendChild(s);
  });
  $("#errPractice").disabled=!top.length;
  if($("#errCount"))$("#errCount").textContent=top.length;
}

function pickNext(){
  var now=Date.now(),list=pool();
  /* 1) repetir hoy los fallos recientes (tras 3 frases de otras) */
  for(var r=0;r<retryQ.length;r++){
    if(retryQ[r].at<=served){
      var q=retryQ[r],hit=list.filter(function(s){return s.id===q.id})[0];
      retryQ.splice(r,1);
      if(hit)return {s:hit,mode:"retry",tries:q.tries};
      r--;
    }
  }
  /* 2) repasos vencidos */
  var due=list.filter(function(s){var p=progress[s.id];return p&&p.due>0&&p.due<=now})
    .sort(function(a,b){return progress[a.id].due-progress[b.id].due});
  if(due.length)return {s:due[0],mode:"review"};
  /* 3) frases nuevas */
  var nw=list.filter(function(s){return !progress[s.id]});
  if(nw.length)return {s:nw[Math.floor(Math.random()*nw.length)],mode:"new"};
  /* 4) práctica libre: primero las menos dominadas */
  if(list.length){
    var s,tries=0,pool2=list.slice().sort(function(a,b){return (progress[a.id]?progress[a.id].stage:0)-(progress[b.id]?progress[b.id].stage:0)}).slice(0,Math.max(3,Math.ceil(list.length/3)));
    do{s=pool2[Math.floor(Math.random()*pool2.length)];tries++}while(pool2.length>1&&cur&&s.id===cur.id&&tries<20);
    return {s:s,mode:"practice"};
  }
  return null;
}

/* Repaso espaciado: etapas 0-5. Acierto en frase nueva o repaso: +1 etapa. Fallo: -1 etapa y vuelve mañana. */
function record(pass){
  if(cur.mode==="retry")return; /* la repetición del mismo día no altera el calendario */
  var now=Date.now(),p=progress[cur.id],isNew=!p;
  if(!p)p=progress[cur.id]={v:2,stage:0,due:0,seen:0,ok:0};
  p.seen++;
  if(pass)p.ok++;
  if(!pass){p.stage=Math.max(0,p.stage-1);p.due=now+1*DAY}
  else if(isNew||cur.mode==="review"){p.stage=Math.min(5,p.stage+1);p.due=now+INTERVALS[p.stage]*DAY}
  lsSet(K_PROG,progress);
}
function recordWords(grades){
  targets.forEach(function(t,i){
    var w=cmp(t),e=errors[w]||(errors[w]={n:0,m:0});
    e.n++;if(grades[i]!==2)e.m++;
  });
  lsSet(K_ERR,errors);
}

var audioEl=null,noAudio={};
function slug(t){return t.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")}
function note(msg){var n=$("#nospeech");n.textContent=msg;n.hidden=!msg}
/* Solo audios generados con IA (audio/<frase>.mp3 o .wav). Una frase sin audio se omite. */
function speak(){
  if(!cur)return;
  try{if(audioEl){audioEl.pause();audioEl=null}}catch(e){}
  $("#play").classList.remove("on");
  var id=cur.id,base="audio/"+slug(cur.text);
  playFile(base+".mp3",function(){playFile(base+".wav",function(){
    noAudio[id]=true;
    renderSentence();
    note("A sentence was skipped because it does not have AI audio yet.");
  })});
}
function playFile(src,fail){
  var a=new Audio(src);
  audioEl=a;
  var btn=$("#play");
  /* Las barras solo se animan mientras el audio realmente suena */
  a.addEventListener("playing",function(){if(audioEl===a){btn.classList.add("on");setAssistantSpeaking(true)}});
  ["ended","pause","error"].forEach(function(ev){a.addEventListener(ev,function(){if(audioEl===a||ev!=="pause"){btn.classList.remove("on");setAssistantSpeaking(false)}})});
  a.playbackRate=Number(settings.rate)||1.0;
  a.addEventListener("error",function(){if(audioEl===a){audioEl=null;fail()}});
  var p=a.play();
  if(p&&p.catch)p.catch(function(){if(audioEl===a&&a.error){audioEl=null;fail()}});
}

function confetti(){
  if(window.matchMedia&&matchMedia("(prefers-reduced-motion:reduce)").matches)return;
  var r=$("#words").getBoundingClientRect(),box=document.createElement("div");
  box.className="confetti";box.style.left=(r.left+r.width/2)+"px";box.style.top=(r.top+r.height/2)+"px";
  var cols=["#14b8a6","#4f7cff","#f59e0b","#e5484d","#a78bfa"];
  for(var i=0;i<28;i++){
    var p=document.createElement("i"),ang=Math.random()*Math.PI*2,d=70+Math.random()*130;
    p.style.background=cols[i%cols.length];
    p.style.setProperty("--dx",Math.cos(ang)*d+"px");
    p.style.setProperty("--dy",(Math.sin(ang)*d-40+Math.random()*120)+"px");
    p.style.setProperty("--rot",(Math.random()*720-360)+"deg");
    p.style.animationDelay=Math.random()*.1+"s";
    box.appendChild(p);
  }
  document.body.appendChild(box);
  setTimeout(function(){box.remove()},1500);
}
function renderLevels(){
  var box=$("#levels");box.innerHTML="";
  [["all","All"],["A1","A1"],["A2","A2"],["B1","B1"],["B2","B2"],["Propia","My sentences"],["Errores","Mistakes"]].forEach(function(l){
    var b=document.createElement("button");
    b.type="button";b.textContent=l[1];b.setAttribute("aria-pressed",settings.level===l[0]);
    b.addEventListener("click",function(){
      settings.level=l[0];lsSet(K_SET,settings);
      renderLevels();note("");renderSentence();
    });
    box.appendChild(b);
  });
}
function focusInput(i){
  if(inputs[i]){inputs[i].focus();inputs[i].select()}
}

function renderSentence(){
  var n=pickNext(),box=$("#words");
  box.innerHTML="";inputs=[];targets=[];submitted=false;needCopy=false;
  $("#feedback").textContent="";$("#feedback").className="";
  $("#copy").hidden=true;$("#copyIn").value="";$("#copyIn").disabled=false;$("#copyMsg").textContent="";$("#copyMsg").className="hint";
  $("#next").disabled=true;$("#next").classList.remove("ready");
  renderStats();
  if(!n){
    cur=null;
    $("#mode").textContent=settings.level==="Errores"?"No mistakes to practice yet.":"No sentences in this filter.";
    return;
  }
  cur={id:n.s.id,level:n.s.level,text:n.s.text,mode:n.mode,tries:n.tries||0};
  served++;
  var label=n.mode==="review"?"Review":n.mode==="new"?"New sentence":n.mode==="retry"?"Retry mistake":"Free practice";
  $("#mode").textContent=label+" · "+(cur.level==="Propia"?"custom":"level "+cur.level);
  targets=tokens(cur.text);
  targets.forEach(function(w,i){
    var wrap=document.createElement("div");wrap.className="w";
    var inp=document.createElement("input");
    inp.type="text";inp.autocomplete="off";inp.autocapitalize="off";inp.spellcheck=false;
    inp.setAttribute("aria-label","Word "+(i+1)+" of "+targets.length);
    inp.style.width=Math.max(4,w.length+2)+"ch";
    inp.addEventListener("keydown",function(e){onKey(e,i)});
    inp.addEventListener("input",function(){onInput(i)});
    inp.addEventListener("blur",function(){setTimeout(refreshMarks,0)});
    var small=document.createElement("small");
    wrap.appendChild(inp);wrap.appendChild(small);box.appendChild(wrap);
    inputs.push(inp);
  });
  $("#submit").disabled=false;$("#show").disabled=false;
  updateWordCount();
  focusInput(0);
  setTimeout(speak,200);
}

function onKey(e,i){
  if(e.key===" "){e.preventDefault();if(!submitted)focusInput(Math.min(i+1,inputs.length-1));return}
  if(e.key==="Enter"){e.preventDefault();if(submitted)renderSentence();else submit();return}
  if(e.key==="Backspace"&&inputs[i].value===""&&i>0&&!submitted){e.preventDefault();focusInput(i-1);return}
  if(e.key==="ArrowLeft"&&inputs[i].selectionStart===0&&inputs[i].selectionEnd===0&&i>0){e.preventDefault();focusInput(i-1);return}
  if(e.key==="ArrowRight"&&inputs[i].selectionStart===inputs[i].value.length&&i<inputs.length-1){e.preventDefault();focusInput(i+1)}
}
function onInput(i){
  if(submitted)return;
  var v=inputs[i].value;
  if(/\s/.test(v)){
    var parts=v.split(/\s+/).filter(Boolean);
    inputs[i].value=parts[0]||"";
    var j=i;
    for(var k=1;k<parts.length&&j+1<inputs.length;k++){j++;inputs[j].value=parts[k]}
    focusInput(Math.min(j+1,inputs.length-1));
  }
  refreshMarks();
}
function updateWordCount(){
  var el=$("#wordCount");if(!el)return;
  if(!targets.length){el.textContent="";return}
  var ok=inputs.filter(function(inp,i){return inp.value&&grade(inp.value,targets[i])===2}).length;
  el.textContent=ok+"/"+targets.length+" words";
}
/* Marcado en vivo: verde al acertar la palabra; rojo si te equivocas (al escribir una letra que no encaja o al salir de la casilla) */
function refreshMarks(){
  if(submitted)return;
  var active=document.activeElement;
  inputs.forEach(function(inp,i){
    var v=inp.value,t=cur?targets[i]:"",cls="";
    if(v){
      var a=cmp(v),b=cmp(t),g=grade(v,t);
      if(g===2)cls="ok";
      else if(inp!==active)cls=g===1?"near":"bad";
      else if(b.indexOf(a)!==0&&g!==1)cls="bad";
    }
    if(inp.className!==cls){inp.className=cls}
  });
  updateWordCount();
}

function finish(revealOnly){
  submitted=true;
  var ok=0,near=0,bad=0,grades=[];
  inputs.forEach(function(inp,i){
    var g=grade(inp.value,targets[i]);
    grades.push(g);
    if(g===2)ok++;else if(g===1)near++;else bad++;
    inp.disabled=true;
    inp.className=g===2?"ok":g===1?"near":"bad";
    var small=inp.parentNode.querySelector("small");
    small.textContent=g===2?"\u2713":(g===1?"\u2248 ":"\u2717 ")+targets[i];
    small.className=g===2?"":g===1?"nearTxt":"badTxt";
  });
  /* Ortografía estricta: una errata cuenta como error */
  var total=targets.length,pass=!revealOnly&&ok===total;
  var fb=$("#feedback"),retryNote="";
  if(!pass&&(cur.tries||0)<2){retryQ.push({id:cur.id,at:served+3,tries:(cur.tries||0)+1});retryNote=" You will retry it later today and again tomorrow."}
  else if(!pass)retryNote=" Back for review tomorrow.";
  if(revealOnly){
    fb.innerHTML="Answer: <b></b>"+retryNote;
    fb.querySelector("b").textContent=cur.text;
  }else if(pass){
    fb.textContent="Correct: "+ok+" of "+total+" exact words.";
  }else{
    fb.textContent=ok+" of "+total+" exact words."+(near?" "+near+" with typos: spelling must be exact.":"")+retryNote;
  }
  fb.className=pass?"ok":(bad===0&&near>0&&!revealOnly?"near":"bad");
  if(pass)confetti();else{var wd=$("#words");wd.classList.remove("shake");void wd.offsetWidth;wd.classList.add("shake")}
  record(pass);
  if(cur.mode!=="retry")logDay(pass);
  recordWords(grades);
  renderStats();renderErrors();
  $("#submit").disabled=true;$("#show").disabled=true;
  if(pass){$("#next").disabled=false;$("#next").classList.add("ready");$("#next").focus()}
  else{
    /* Práctica activa: escuchar de nuevo y escribir la frase correcta completa antes de continuar */
    needCopy=true;
    $("#copyText").textContent=cur.text;
    $("#copy").hidden=false;
    setTimeout(speak,500);
    $("#copyIn").focus();
  }
}
function verifyCopy(){
  if(!needCopy||!cur)return;
  var typed=tokens($("#copyIn").value).join(" "),want=tokens(cur.text).join(" "),msg=$("#copyMsg");
  if(typed===want){
    needCopy=false;
    msg.textContent="Well done. You typed it correctly.";msg.className="hint ok";
    $("#copyIn").disabled=true;
    $("#next").disabled=false;$("#next").classList.add("ready");$("#next").focus();
  }else{
    msg.textContent="There are still differences. Compare with the sentence and type it again.";msg.className="hint bad";
    $("#copyIn").select();
  }
}
function submit(){if(cur&&!submitted)finish(false)}
function showAnswer(){if(cur&&!submitted)finish(true)}

/* Eventos */
$("#play").addEventListener("click",function(){speak();if(!submitted)focusInput(0)});
$("#submit").addEventListener("click",submit);
$("#show").addEventListener("click",showAnswer);
$("#next").addEventListener("click",function(){if(needCopy||!submitted)return;note("");renderSentence()});
if($("#newSession"))$("#newSession").addEventListener("click",function(){note("");renderSentence()});
$("#copyOk").addEventListener("click",verifyCopy);
$("#copyIn").addEventListener("keydown",function(e){if(e.key==="Enter"){e.preventDefault();verifyCopy()}});
$("#errPractice").addEventListener("click",function(){settings.level="Errores";lsSet(K_SET,settings);renderLevels();note("");renderSentence()});
document.addEventListener("keydown",function(e){
  if(e.key==="Escape"){e.preventDefault();speak();return}
  if(e.key==="Enter"&&submitted&&!needCopy&&cur){
    var tag=document.activeElement?document.activeElement.tagName:"";
    if(tag!=="TEXTAREA"&&tag!=="BUTTON"){e.preventDefault();note("");renderSentence()}
  }
});

function setMsg(sel,text,ok){
  var el=$(sel);if(!el)return;
  el.textContent=text;
  el.className="hint"+(text?(ok?" ok":" bad"):"");
}
function confirmTwice(btn,defaultLabel,onConfirm){
  var timer=null;
  btn.addEventListener("click",function(){
    if(btn.dataset.armed==="1"){
      clearTimeout(timer);btn.dataset.armed="";btn.textContent=defaultLabel;
      onConfirm();
      return;
    }
    btn.dataset.armed="1";btn.textContent="Click again to confirm";
    timer=setTimeout(function(){btn.dataset.armed="";btn.textContent=defaultLabel},4000);
  });
}

$("#rate").addEventListener("input",function(){settings.rate=this.value;$("#rateVal").textContent=Number(this.value).toFixed(1)+"x";lsSet(K_SET,settings)});

$("#saveCustom").addEventListener("click",function(){
  customLines=$("#custom").value.split(/\r?\n/).map(function(l){return l.trim()}).filter(Boolean);
  lsSet(K_CUSTOM,customLines);
  buildSentences();renderSentence();
  setMsg("#customMsg","Sentences saved ("+customLines.length+").",true);
});
confirmTwice($("#clearCustom"),"Clear my sentences",function(){
  customLines=[];lsSet(K_CUSTOM,customLines);$("#custom").value="";
  buildSentences();renderSentence();
  setMsg("#customMsg","Your custom sentences have been cleared.",true);
});

$("#export").addEventListener("click",function(){
  var data=JSON.stringify({version:3,progress:progress,custom:customLines,days:days,errors:errors},null,2);
  var a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([data],{type:"application/json"}));
  a.download="echotype-progress.json";
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(function(){URL.revokeObjectURL(a.href)},1000);
  setMsg("#progMsg","Progress exported.",true);
});
$("#importBtn").addEventListener("click",function(){$("#importFile").click()});
$("#importFile").addEventListener("change",function(){
  var f=this.files[0];if(!f)return;
  var r=new FileReader();
  r.onload=function(){
    try{
      var d=JSON.parse(r.result);
      if(!d||typeof d.progress!=="object")throw new Error("format");
      progress=d.progress;
      if(Array.isArray(d.custom))customLines=d.custom; /* keep existing sentences if file has none */
      if(d.days&&typeof d.days==="object"){days=d.days;lsSet(K_DAYS,days)}
      if(d.errors&&typeof d.errors==="object"){errors=d.errors;lsSet(K_ERR,errors)}
      migrate();
      lsSet(K_PROG,progress);lsSet(K_CUSTOM,customLines);
      $("#custom").value=customLines.join("\n");
      buildSentences();renderSentence();
      setMsg("#progMsg","Progress imported successfully.",true);
    }catch(e){setMsg("#progMsg","Invalid file format.",false)}
  };
  r.readAsText(f);
  this.value="";
});
confirmTwice($("#reset"),"Reset progress",function(){
  progress={};days={};errors={};retryQ=[];lsSet(K_PROG,progress);lsSet(K_DAYS,days);lsSet(K_ERR,errors);renderErrors();renderSentence();
  setMsg("#progMsg","Progress reset.",true);
});

/* Inicio */
var orbSpeaking=false,orbEnergy=0;
function setAssistantSpeaking(on){
  orbSpeaking=!!on;
  var st=$("#assistantStatus");
  if(st)st.textContent=on?"Speaking...":"Ready to speak";
}
(function initOrb(){
  var cv=$("#orbCanvas");if(!cv||!window.THREE)return;
  var THREE=window.THREE,host=cv.parentElement,reduced=window.matchMedia&&matchMedia("(prefers-reduced-motion:reduce)").matches;
  var w=host.clientWidth||560,h=host.clientHeight||360;
  var renderer;
  try{
    renderer=new THREE.WebGLRenderer({canvas:cv,alpha:true,antialias:true,powerPreference:"high-performance"});
  }catch(e){return}
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
  renderer.setSize(w,h,false);
  if(THREE.SRGBColorSpace)renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.25;

  var scene=new THREE.Scene();
  var camera=new THREE.PerspectiveCamera(38,w/h,0.1,100);
  camera.position.set(0,0,7.7);

  var root=new THREE.Group();
  scene.add(root);

  var uniforms={
    uTime:{value:0},
    uSpeed:{value:0.55},
    uGlow:{value:0.72},
    uResolution:{value:new THREE.Vector2(w,h)}
  };

  var vertexShader=[
    "varying vec3 vPos;varying vec3 vNormal;varying vec3 vCamLocal;varying vec3 vView;",
    "void main(){",
    "  vPos=position;",
    "  vNormal=normalize(normalMatrix*normal);",
    "  vec4 mv=modelViewMatrix*vec4(position,1.0);",
    "  vView=normalize(-mv.xyz);",
    "  vCamLocal=(inverse(modelMatrix)*vec4(cameraPosition,1.0)).xyz;",
    "  gl_Position=projectionMatrix*mv;",
    "}"
  ].join("\n");

  var fragmentShader=[
    "uniform float uTime;uniform float uSpeed;uniform float uGlow;",
    "varying vec3 vPos;varying vec3 vNormal;varying vec3 vCamLocal;varying vec3 vView;",
    "float hash(vec3 p){p=fract(p*0.3183099+0.1);p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}",
    "float noise(vec3 x){",
    "  vec3 i=floor(x);vec3 f=fract(x);f=f*f*(3.0-2.0*f);",
    "  return mix(mix(mix(hash(i+vec3(0,0,0)),hash(i+vec3(1,0,0)),f.x),",
    "                 mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),",
    "             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),",
    "                 mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);",
    "}",
    "void main(){",
    "  vec3 rd=normalize(vPos-vCamLocal);",
    "  vec3 p=vPos/1.48;",
    "  float t=uTime*uSpeed*0.75;",
    "  vec3 accum=vec3(0.025,0.012,0.08);",
    "  float alphaAcc=0.0;",
    "  for(int i=0;i<18;i++){",
    "    vec3 sp=p+rd*(float(i)*0.095);",
    "    float r2=dot(sp,sp);",
    "    if(r2>1.02)continue;",
    "    float r=sqrt(r2);",
    "    float mask=smoothstep(1.0,0.48,r);",
    "    float twist=r*3.4-t*0.75;",
    "    float c=cos(twist),s=sin(twist);",
    "    vec3 tp=vec3(sp.x*c-sp.y*s,sp.x*s+sp.y*c,sp.z);",
    "    float n=noise(tp*2.5+vec3(t*0.35,-t*0.25,t*0.2));",
    "    float wave=sin(tp.x*3.6+n*3.0+t)*cos(tp.y*3.2-n*2.5-t*0.7);",
    "    float veil=pow(max(0.0,1.0-abs(wave)),3.0)*mask;",
    "    vec3 cBlue=vec3(0.20,0.52,1.0);",
    "    vec3 cViolet=vec3(0.56,0.25,1.0);",
    "    vec3 cPink=vec3(0.96,0.38,0.94);",
    "    vec3 vCol=mix(cBlue,cViolet,smoothstep(-0.6,0.6,tp.x));",
    "    vCol=mix(vCol,cPink,smoothstep(-0.3,0.7,tp.y+n*0.4));",
    "    float coreGlow=exp(-r2*4.5)*(0.45+uGlow*0.35);",
    "    accum+=(vCol*veil*0.21+vec3(0.88,0.78,1.0)*coreGlow*0.10);",
    "    alphaAcc+=veil*0.16+coreGlow*0.09;",
    "  }",
    "  float ndv=max(0.0,dot(vNormal,vView));",
    "  float fresnel=pow(1.0-ndv,3.8);",
    "  vec3 l1=normalize(vec3(-0.55,0.8,0.6));",
    "  vec3 l2=normalize(vec3(0.45,0.85,0.35));",
    "  float spec1=pow(max(0.0,dot(vNormal,normalize(l1+vView))),72.0);",
    "  float spec2=pow(max(0.0,dot(vNormal,normalize(l2+vView))),28.0)*0.45;",
    "  vec3 rimCol=mix(vec3(0.45,0.68,1.0),vec3(0.9,0.55,1.0),fresnel);",
    "  vec3 finalCol=accum+rimCol*fresnel*(1.45+uGlow*0.3)+vec3(1.0)*(spec1+spec2);",
    "  float finalAlpha=clamp(0.52+alphaAcc*0.6+fresnel*0.9+spec1,0.0,1.0);",
    "  gl_FragColor=vec4(finalCol,finalAlpha);",
    "}"
  ].join("\n");

  var core=new THREE.Mesh(
    new THREE.SphereGeometry(1.48,96,96),
    new THREE.ShaderMaterial({uniforms:uniforms,vertexShader:vertexShader,fragmentShader:fragmentShader,transparent:true,depthWrite:true})
  );
  core.renderOrder=1;
  root.add(core);

  var shell=new THREE.Mesh(
    new THREE.SphereGeometry(1.52,64,64),
    new THREE.MeshBasicMaterial({color:0x000000,transparent:true,opacity:0,depthWrite:false})
  );
  root.add(shell);

  var innerHalo=new THREE.Mesh(
    new THREE.SphereGeometry(1.61,48,48),
    new THREE.MeshBasicMaterial({
      color:0x8d45ff,transparent:true,opacity:0.055,
      side:THREE.BackSide,blending:THREE.AdditiveBlending,depthWrite:false
    })
  );
  root.add(innerHalo);

  var orbitGroup=new THREE.Group();
  orbitGroup.renderOrder=2;
  scene.add(orbitGroup);
  var orbitA=new THREE.Mesh(
    new THREE.TorusGeometry(2.02,0.009,12,200),
    new THREE.MeshBasicMaterial({color:0x9c5cff,transparent:true,opacity:0.75,blending:THREE.AdditiveBlending,depthWrite:false})
  );
  orbitA.rotation.x=1.18;orbitA.rotation.y=-0.24;orbitA.renderOrder=2;
  var orbitB=new THREE.Mesh(
    new THREE.TorusGeometry(2.18,0.006,12,200),
    new THREE.MeshBasicMaterial({color:0x4c8dff,transparent:true,opacity:0.55,blending:THREE.AdditiveBlending,depthWrite:false})
  );
  orbitB.rotation.x=1.42;orbitB.rotation.y=0.55;orbitB.rotation.z=0.28;orbitB.renderOrder=2;
  orbitGroup.add(orbitA,orbitB);

  var platform=new THREE.Group();
  platform.position.y=-1.92;
  scene.add(platform);
  [1.7,1.95,2.22].forEach(function(radius,index){
    var ring=new THREE.Mesh(
      new THREE.TorusGeometry(radius,index===1?0.012:0.007,8,200),
      new THREE.MeshBasicMaterial({
        color:index===1?0xa45cff:0x5544d8,transparent:true,
        opacity:index===1?0.7:0.42,blending:THREE.AdditiveBlending
      })
    );
    ring.rotation.x=Math.PI/2;ring.position.y=-index*0.035;
    platform.add(ring);
  });

  var particleCount=240,positions=new Float32Array(particleCount*3);
  for(var i=0;i<particleCount;i++){
    var radius=2.1+Math.random()*2.5,angle=Math.random()*Math.PI*2;
    positions[i*3]=Math.cos(angle)*radius;
    positions[i*3+1]=(Math.random()-0.5)*4.8;
    positions[i*3+2]=(Math.random()-0.5)*2.2;
  }
  var particleGeometry=new THREE.BufferGeometry();
  particleGeometry.setAttribute("position",new THREE.BufferAttribute(positions,3));
  var particles=new THREE.Points(
    particleGeometry,
    new THREE.PointsMaterial({
      color:0x9c78ff,size:0.024,transparent:true,opacity:0.8,
      blending:THREE.AdditiveBlending,depthWrite:false
    })
  );
  scene.add(particles);

  scene.add(new THREE.AmbientLight(0x6040b0,0.65));
  var keyLight=new THREE.PointLight(0x9d4dff,30,12);keyLight.position.set(-2,2,3);scene.add(keyLight);
  var blueLight=new THREE.PointLight(0x315fff,18,10);blueLight.position.set(2,-1,2);scene.add(blueLight);

  if(window.ResizeObserver){
    new ResizeObserver(function(){
      var rw=host.clientWidth,rh=host.clientHeight;
      if(!rw||!rh)return;
      camera.aspect=rw/rh;camera.updateProjectionMatrix();
      renderer.setSize(rw,rh,false);
      uniforms.uResolution.value.set(rw,rh);
    }).observe(host);
  }

  var clock=new THREE.Clock();
  function animate(){
    var elapsed=clock.getElapsedTime();
    var targetSpeed=orbSpeaking?1.35:0.55;
    var targetGlow=orbSpeaking?1.25:0.72;
    uniforms.uTime.value=elapsed;
    uniforms.uSpeed.value+=(targetSpeed-uniforms.uSpeed.value)*0.035;
    uniforms.uGlow.value+=(targetGlow-uniforms.uGlow.value)*0.035;

    core.rotation.y=elapsed*0.075;
    core.rotation.x=Math.sin(elapsed*0.16)*0.045;
    shell.rotation.y=-elapsed*0.035;
    shell.rotation.z=elapsed*0.022;
    orbitGroup.rotation.y=elapsed*0.055;
    orbitGroup.rotation.z=Math.sin(elapsed*0.12)*0.06;
    platform.rotation.z=Math.sin(elapsed*0.18)*0.012;
    particles.rotation.y=elapsed*0.012;

    var pulse=1+Math.sin(elapsed*(orbSpeaking?2.4:1.4))*0.014;
    root.scale.setScalar(pulse);
    keyLight.intensity=25+uniforms.uGlow.value*9+Math.sin(elapsed*1.8)*3;
    blueLight.intensity=14+uniforms.uGlow.value*5;

    renderer.render(scene,camera);
    if(!reduced)requestAnimationFrame(animate);
  }
  animate();
})();
renderLevels();renderErrors();
$("#rate").value=settings.rate;
$("#rateVal").textContent=Number(settings.rate).toFixed(1)+"x";
$("#custom").value=customLines.join("\n");
buildSentences();
renderSentence();
})();
