(function(){
'use strict';
function h(i){var x=Math.sin(i*127.1+311.7)*43758.5453;return x-Math.floor(x)}
function clamp(v,a,b){return Math.max(a,Math.min(b,v))}
function mmss(m){var s=Math.round(m*60);return ('0'+Math.floor(s/60)).slice(-2)+':'+('0'+(s%60)).slice(-2)}
function interp(keys,t){
  if(t<=keys[0].t)return keys[0];var L=keys[keys.length-1];if(t>=L.t)return L;
  for(var i=0;i<keys.length-1;i++){var a=keys[i],b=keys[i+1];if(t>=a.t&&t<=b.t){var f=(t-a.t)/(b.t-a.t),o={t:t};
    Object.keys(a).forEach(function(k){if(k==='t')return;if(typeof a[k]==='number')o[k]=a[k]+(b[k]-a[k])*f;else if(Array.isArray(a[k]))o[k]=a[k].map(function(v,j){return v+(b[k][j]-v)*f});else o[k]=f<.5?a[k]:b[k]});return o}}
}
var SC={};

/* ---------------- RETAIL ---------------- */
SC.retail={
  title:'Retail counter: a 20-minute peak-hour simulation',
  sub:'A busy Saturday afternoon in a store with an entrance display, a promotion table and a checkout counter. Customers appear only as anonymous dots; every number is a zone-level group measure.',
  dur:20,unit:'Zone attention and queue pressure, 14:00 to 14:20',curve:'Store attention index',
  keys:[{t:0,e:62,z:[.6,.5,.3],q:1,d:22},{t:4,e:71,z:[.7,.8,.35],q:2,d:34},{t:8,e:58,z:[.55,.6,.6],q:3,d:18},{t:12,e:44,z:[.4,.3,.95],q:6,d:9},{t:16,e:49,z:[.45,.35,.85],q:5,d:11},{t:20,e:66,z:[.6,.65,.4],q:2,d:27}],
  read:function(v){return[['Clock','14:'+mmss(v.t).slice(0,2)],['Store attention',Math.round(v.e)+'%',v.e<50],['Checkout queue',Math.round(v.q)+' people',v.q>=5],['Promo table dwell',Math.round(v.d)+' s',v.d<12]]},
  moments:[{t:4,k:'Peak',title:'Promo table draws the crowd',desc:'About 80% of attention is on the promotion table, with an average dwell of 34 seconds. This is the best moment of the hour for conversion.'},
    {t:8,k:'Shift',title:'Attention moves to the counter',desc:'The first queue forms at checkout and attention begins to leave the shop floor.'},
    {t:12,k:'Friction',title:'Queue reaches 6 people',desc:'Checkout attention is at its highest while the promotion table and entrance display lose their audience. Dwell falls to 9 seconds.'},
    {t:16,k:'Response',title:'Greeter steps out to the queue',desc:'Attention at checkout stays high, but the queue is easing from 6 to 5 people.'},
    {t:20,k:'Recovery',title:'Floor attention recovers',desc:'The queue clears to 2 and the promotion table is drawing visitors again.'}],
  actions:[['Open a second till when the queue reaches 4','The friction window began at minute 8 and ran for about 10 minutes.'],['Move the promotion sign closer to the entrance','It captured 80% of zone attention at the peak, then lost it.'],['Place a greeter at the queue from minute 10','Attention stayed high at checkout but dwell elsewhere fell by 70%.']],
  summary:'Peak-hour friction map',
  scene:function(t,v){
    var Z=[{n:'ENTRANCE DISPLAY',x:30,y:30,w:230,h:110},{n:'PROMO TABLE',x:300,y:30,w:230,h:110},{n:'CHECKOUT',x:560,y:150,w:210,h:130}];
    var o='<rect class="wall" x="12" y="12" width="776" height="276" rx="10"/><path d="M12 288 H110" stroke="rgb(var(--c-paper))" stroke-width="5"/><text x="20" y="282" class="t-ink" style="font-size:9px">ENTRY</text>';
    Z.forEach(function(z,i){var hv=v.z[i];o+='<rect class="zone" style="fill-opacity:'+(.1+.6*hv).toFixed(2)+'" x="'+z.x+'" y="'+z.y+'" width="'+z.w+'" height="'+z.h+'" rx="12"/><text x="'+(z.x+12)+'" y="'+(z.y+20)+'">'+z.n+'</text><text class="t-acc" x="'+(z.x+z.w-12)+'" y="'+(z.y+22)+'" text-anchor="end" style="font-size:16px">'+Math.round(hv*100)+'%</text>'});
    var tot=v.z[0]+v.z[1]+v.z[2],N=20,qn=Math.round(v.q),qi=0,free=0;
    for(var i=0;i<N;i++){var u=h(i+1),c=u*tot,zi=c<v.z[0]?0:c<v.z[0]+v.z[1]?1:2,x,y;
      if(zi===2){if(qi<qn){x=590+(qi%6)*24;y=262-Math.floor(qi/6)*20;qi++}else{zi=1}}
      if(zi!==2){var z=Z[zi],w=Math.sin(t*1.7+i*2.3)*7;x=z.x+24+h(i+9)*(z.w-48)+w;y=z.y+36+h(i+19)*(z.h-72)+Math.cos(t*1.3+i)*5}
      o+='<circle class="dot" cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="5"/>'}
    o+='<text x="560" y="144" style="font-size:9px">QUEUE LINE</text>';
    return o},
  vb:'0 0 800 300',stageCap:['Store floor plan, top view','Anonymous dots · zone shading = attention']
};

/* ---------------- SALON ---------------- */
SC.salon={
  title:'Salon consultation: a 15-minute client session',
  sub:'A first-visit colour consultation, reviewed afterwards by the stylist. The view shows who leads the conversation, how long the pauses are and when engagement rises or falls. Nothing that is said is recorded or kept.',
  dur:15,unit:'Consultation phases and interaction balance',curve:'Client engagement signal',
  phases:[['Greeting',0,2],['Needs',2,6],['Options',6,10],['Decision',10,13],['Booking',13,15]],
  keys:[{t:0,e:70,s:60,p:1.2},{t:2,e:78,s:45,p:1.8},{t:4,e:84,s:35,p:2.1},{t:6,e:66,s:70,p:1.1},{t:8,e:52,s:82,p:.8},{t:10,e:46,s:75,p:3.4},{t:12,e:68,s:50,p:2.2},{t:15,e:80,s:45,p:1.6}],
  read:function(v,S){var ph='';S.phases.forEach(function(p){if(v.t>=p[1]&&v.t<=p[2]&&!ph)ph=p[0]});return[['Phase',ph||'Booking'],['Client engagement',Math.round(v.e)+'%',v.e<50],['Stylist lead share',Math.round(v.s)+'%',v.s>70],['Avg pause',v.p.toFixed(1)+' s',v.p>3]]},
  moments:[{t:4,k:'Strength',title:'Client leads the discovery',desc:'The client speaks for about 65% of this phase and engagement peaks at 84%. This is the pattern stylists should aim for.'},
    {t:8,k:'Dip',title:'Stylist presents options at length',desc:'The stylist holds about 82% of the conversation while engagement slips from 84% to 52%.'},
    {t:10,k:'Hesitation',title:'Long pause before the decision',desc:'The average pause rises to 3.4 seconds, a window where the client is weighing the choice. Engagement is at its lowest of the session, 46%.'},
    {t:12,k:'Recovery',title:'A clarifying question restores the balance',desc:'The stylist asks what matters most to the client. The share is even again and engagement rises to 68%.'},
    {t:15,k:'Close',title:'Booking confirmed',desc:'Engagement ends at 80% with an even conversation balance.'}],
  actions:[['Pause and ask after every two options','The dip began when options ran longer than two minutes without a client turn.'],['State the price before a long pause','The 3.4-second pause arrived just as the price came up.'],['Keep the client lead share above 40% during discovery','Discovery was the most engaged phase of the session.']],
  summary:'Consultation coaching notes',
  scene:function(t,v,S){
    var o='',W=760,x0=20,y0=26;
    S.phases.forEach(function(p){var x=x0+p[1]/S.dur*W,w=(p[2]-p[1])/S.dur*W-4,on=t>=p[1]&&t<p[2]||(t>=S.dur&&p[2]===S.dur);
      o+='<rect class="seg'+(on?' on':'')+'" x="'+x+'" y="'+y0+'" width="'+w+'" height="38" rx="8"/><text class="'+(on?'t-acc':'')+'" x="'+(x+10)+'" y="'+(y0+23)+'">'+p[0].toUpperCase()+'</text>'});
    o+='<text x="20" y="18">CONSULTATION PHASES</text>';
    var s=v.s;o+='<text x="20" y="102">WHO LEADS THE CONVERSATION</text><rect class="laneA" x="20" y="112" width="'+(W*s/100).toFixed(1)+'" height="30" rx="8"/><rect class="laneB" x="'+(20+W*s/100).toFixed(1)+'" y="112" width="'+(W*(100-s)/100).toFixed(1)+'" height="30" rx="8"/>';
    o+='<text x="30" y="132" style="fill:#fff">STYLIST '+Math.round(s)+'%</text><text x="'+(W+10)+'" y="132" text-anchor="end" style="fill:#fff">CLIENT '+Math.round(100-s)+'%</text>';
    o+='<text x="20" y="178">PAUSE LENGTH</text><rect class="seg" x="20" y="188" width="'+W+'" height="14" rx="7"/><rect class="laneA" x="20" y="188" width="'+(W*clamp(v.p/5,0,1)).toFixed(1)+'" height="14" rx="7"/>';
    var tx=20+W*3/5;o+='<line class="hair" x1="'+tx+'" x2="'+tx+'" y1="182" y2="208" stroke-dasharray="3 3"/><text x="'+(tx+6)+'" y="222">3 s HESITATION WINDOW</text>';
    var cx=120+Math.sin(t)*2;o+='<circle cx="'+(W-100)+'" cy="258" r="'+(10+s/100*16).toFixed(1)+'" class="laneA" opacity=".85"/><circle cx="'+(W-40)+'" cy="258" r="'+(10+(100-s)/100*16).toFixed(1)+'" class="laneB"/><text x="'+(W-140)+'" y="262" text-anchor="end">VOICE SHARE</text>';
    return o},
  vb:'0 0 800 290',stageCap:['Consultation view, group-level measures','No speech content is analysed or kept']
};

/* ---------------- SALES CALL ---------------- */
SC.sales={
  title:'Sales call: a 30-minute discovery and demo',
  sub:'A recorded video call with a new prospect, reviewed by the sales team. The view shows who is speaking, where silences fall and how engagement moves through the call. Nothing that is said is transcribed or kept.',
  dur:30,unit:'Talk balance and engagement through the call',curve:'Prospect engagement signal',
  phases:[['Rapport',0,4],['Discovery',4,12],['Demo',12,21],['Objection',21,26],['Close',26,30]],
  keys:[{t:0,e:60,r:55,m:.6},{t:4,e:72,r:45,m:.8},{t:9,e:82,r:38,m:.9},{t:12,e:70,r:62,m:1.4},{t:17,e:48,r:90,m:4.5},{t:21,e:54,r:70,m:2},{t:22,e:40,r:60,m:1.2},{t:26,e:66,r:50,m:1},{t:30,e:78,r:45,m:.8}],
  read:function(v,S){var ph='';S.phases.forEach(function(p){if(v.t>=p[1]&&v.t<=p[2]&&!ph)ph=p[0]});return[['Phase',ph||'Close'],['Prospect engagement',Math.round(v.e)+'%',v.e<50],['Rep talk share',Math.round(v.r)+'%',v.r>75],['Longest turn',v.m.toFixed(1)+' min',v.m>3]]},
  moments:[{t:9,k:'Strength',title:'Prospect does most of the talking',desc:'The prospect holds about 62% of the discovery phase and engagement peaks at 82%.'},
    {t:17,k:'Dip',title:'A 4.5 minute demo monologue',desc:'The rep speaks for about 90% of this stretch. Engagement falls from 70% to 48%.'},
    {t:22,k:'Silence',title:'A 5.8 second pause after the price',desc:'A long silence follows the pricing slide. Engagement reaches its lowest of the call, 40%.'},
    {t:26,k:'Recovery',title:'A recap in the prospect\'s own terms',desc:'The rep summarises what the prospect said they need. The balance evens out and engagement climbs to 66%.'},
    {t:30,k:'Close',title:'Next step agreed',desc:'The call ends with an even balance and engagement at 78%.'}],
  actions:[['Break demos into 90-second segments with a check-in','Engagement fell as one turn ran past four minutes.'],['Leave the silence after pricing, then ask an open question','The 5.8 second pause came right before the call\'s lowest point.'],['Recap the prospect\'s own words before closing','It restored the balance and lifted engagement by 26 points.']],
  summary:'Call review notes',
  scene:function(t,v,S){
    var W=760,x0=20,n=S.dur*2,u=W/n,o='<text x="20" y="18">REP</text><text x="20" y="150">PROSPECT</text>';
    for(var i=0;i<n;i++){var tm=i/2,k=interp(S.keys,tm),rep=h(i*3.7+1)<k.r/100,x=x0+i*u,cls=tm<t?'':' opacity=".28"';
      o+=rep?'<rect class="laneA" x="'+x.toFixed(1)+'" y="26" width="'+(u-1.2).toFixed(1)+'" height="100" rx="2"'+cls+'/>':'<rect class="laneB" x="'+x.toFixed(1)+'" y="158" width="'+(u-1.2).toFixed(1)+'" height="100" rx="2"'+cls+'/>'}
    [[22,'5.8 s pause']].forEach(function(p){var x=x0+p[0]/S.dur*W;o+='<path class="flag" d="M'+x+' 130 l7 12 l-7 12 l-7 -12z"/><text x="'+(x+12)+'" y="146" class="t-acc">'+p[1].toUpperCase()+'</text>'});
    S.phases.forEach(function(p){var x=x0+p[1]/S.dur*W;o+='<line class="hair" x1="'+x+'" x2="'+x+'" y1="264" y2="274"/><text x="'+(x+4)+'" y="286">'+p[0].toUpperCase()+'</text>'});
    return o},
  vb:'0 0 800 296',stageCap:['Talk balance by half-minute, group-level','Illustrative: no words are recorded']
};

/* ---------------- RENDER ---------------- */
var panel=null,cur=null,tNow=0,raf=0,playing=false,last=0;
function el(tag,cls,html){var e=document.createElement(tag);if(cls)e.className=cls;if(html!=null)e.innerHTML=html;return e}
function build(key){
  var S=SC[key];cur={key:key,S:S};tNow=S.moments[2].t;
  panel.innerHTML='<div class="sc-head"><div><span class="sc-badge mono">● Illustrative sample data <span style="opacity:.75">— simulated, not a real customer</span></span><h3>'+S.title+'</h3><p>'+S.sub+'</p></div><button type="button" class="sc-back mono" id="sc-back">Return to classroom</button></div>'+
  '<div class="sc-grid"><div>'+
  '<div class="sc-tiles" id="sc-tiles"></div>'+
  '<div class="sc-stage"><div class="cap mono"><span>'+S.stageCap[0]+'</span><span>'+S.stageCap[1]+'</span></div><svg id="sc-scene" viewBox="'+S.vb+'" role="img" aria-label="'+S.stageCap[0]+'"></svg>'+
  '<div class="cap mono" style="border-top:1px solid rgb(var(--c-ink)/.1);border-bottom:0"><span>'+S.curve+'</span><span>Tap the line to scrub</span></div><svg id="sc-curve" viewBox="0 0 800 110" role="img" aria-label="'+S.curve+' over time" style="cursor:pointer"></svg></div>'+
  '<div class="sc-callout" id="sc-call"></div>'+
  '<div class="sc-ctl"><button type="button" class="pp mono" id="sc-play">▶ Auto-play</button><input type="range" id="sc-range" min="0" max="'+S.dur+'" step="0.05" aria-label="Scenario timeline in minutes"><span class="mono" id="sc-time" style="min-width:90px;text-align:right"></span></div>'+
  '<div class="sc-moms" id="sc-moms"></div></div>'+
  '<aside><div class="sc-report"><span class="mono" style="color:rgb(var(--c-mute))">What you get · sample</span><h4>'+S.summary+'</h4><ol>'+
  S.moments.filter(function(m){return m.k==='Friction'||m.k==='Dip'||m.k==='Hesitation'||m.k==='Silence'||m.k==='Strength'||m.k==='Peak'}).slice(0,3).map(function(m){return'<li><b>'+mmss(m.t)+' · '+m.title+'</b><span>'+m.desc.split('. ')[0].replace(/\.$/,'')+'.</span></li>'}).join('')+
  '</ol><div class="sub mono">Recommended actions</div><ol>'+S.actions.map(function(a){return'<li><b>'+a[0]+'</b><span>'+a[1]+'</span></li>'}).join('')+'</ol><p class="foot">Illustrative sample data. Reports are group-level and never name, rank or grade individuals.</p></div></aside></div>';
  var ms=panel.querySelector('#sc-moms');
  S.moments.forEach(function(m,i){var b=el('button',null,'<span class="tm">'+mmss(m.t)+' · '+Math.round(interp(S.keys,m.t).e)+'%</span><span class="tt">'+m.title+'</span>');b.type='button';b.dataset.i=i;b.addEventListener('click',function(){stop();set(m.t)});ms.appendChild(b)});
  var rg=panel.querySelector('#sc-range');rg.addEventListener('input',function(){stop();set(parseFloat(rg.value))});
  panel.querySelector('#sc-play').addEventListener('click',function(){playing?stop():play()});
  panel.querySelector('#sc-back').addEventListener('click',function(){var b=document.querySelector('[data-scenario="classroom"]');if(b)b.click()});
  var cv=panel.querySelector('#sc-curve');
  function seek(e){var r=cv.getBoundingClientRect();stop();set(clamp((e.clientX-r.left)/r.width,0,1)*S.dur)}
  cv.addEventListener('pointerdown',function(e){seek(e);var mv=function(ev){seek(ev)},up=function(){removeEventListener('pointermove',mv);removeEventListener('pointerup',up)};addEventListener('pointermove',mv);addEventListener('pointerup',up)});
  set(tNow);
}
function curvePath(S){var d='',n=Math.round(S.dur*6);for(var i=0;i<=n;i++){var t=i/n*S.dur,e=interp(S.keys,t).e;d+=(i?'L':'M')+(i/n*800).toFixed(1)+' '+(100-e*.9).toFixed(1)}return d}
function set(t){
  var S=cur.S;tNow=clamp(t,0,S.dur);var v=interp(S.keys,tNow);
  panel.querySelector('#sc-tiles').innerHTML=S.read(v,S).map(function(r){return'<div class="sc-tile"><div class="l mono">'+r[0]+'</div><div class="v'+(r[2]?' hot':'')+'">'+r[1]+'</div></div>'}).join('');
  panel.querySelector('#sc-scene').innerHTML=S.scene(tNow,v,S);
  var px=tNow/S.dur*800,cvh='<path class="ar" d="'+curvePath(S)+'L800 104L0 104Z"/><path class="ln" d="'+curvePath(S)+'"/><line class="play" x1="'+px+'" x2="'+px+'" y1="4" y2="104"/>';
  S.moments.forEach(function(m){var x=m.t/S.dur*800,y=100-interp(S.keys,m.t).e*.9;cvh+='<circle class="flag" cx="'+x+'" cy="'+y+'" r="5"/>'});
  panel.querySelector('#sc-curve').innerHTML=cvh;
  var near=null,bd=1e9;S.moments.forEach(function(m,i){var d=Math.abs(m.t-tNow);if(d<bd){bd=d;near={m:m,i:i}}});
  var c=panel.querySelector('#sc-call');
  if(bd<=.75){c.innerHTML='<div class="k mono">● Flagged moment · '+near.m.k+' · '+mmss(near.m.t)+'</div><b>'+near.m.title+'</b><p>'+near.m.desc+'</p>'}else{c.innerHTML='<div class="k mono">● '+mmss(tNow)+' · between flagged moments</div><b>Steady stretch</b><p>No flag here. Jump to a flagged moment below, or keep scrubbing.</p>'}
  panel.querySelectorAll('.sc-moms button').forEach(function(b){b.classList.toggle('on',bd<=.75&&+b.dataset.i===near.i)});
  panel.querySelector('#sc-range').value=tNow;panel.querySelector('#sc-time').textContent=mmss(tNow)+' / '+mmss(S.dur);
}
function play(){playing=true;panel.querySelector('#sc-play').textContent='❚❚ Pause';last=performance.now();if(cur.S&&tNow>=cur.S.dur-.05)tNow=0;
  (function step(now){if(!playing)return;var dt=(now-last)/1000;last=now;var nt=tNow+dt*(cur.S.dur/30);if(nt>=cur.S.dur){nt=0}set(nt);raf=requestAnimationFrame(step)})(last)}
function stop(){playing=false;cancelAnimationFrame(raf);var b=panel&&panel.querySelector('#sc-play');if(b)b.textContent='▶ Auto-play'}
window.DJScenarios={
  has:function(k){return !!SC[k]},
  show:function(key){
    if(!panel){panel=el('section','sc');panel.id='scenario-panel';panel.setAttribute('aria-label','Illustrative scenario');
      var n=document.getElementById('scenario-notice');n.parentNode.insertBefore(panel,n.nextSibling)}
    stop();panel.hidden=false;build(key);
  },
  hide:function(){stop();if(panel)panel.hidden=true}
};
})();
