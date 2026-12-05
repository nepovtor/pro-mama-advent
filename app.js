const grid=document.querySelector('#calendar');
const gift=document.querySelector('#gift');
const pdf=document.querySelector('#pdf');
const close=document.querySelector('#close');
const burst=document.querySelector('.burst');
let timer, trigger;
// Small, repeatable snowfall stays behind the calendar and never captures input.
const snow=document.querySelector('.snowfall');
if(snow){
 const flakes=document.createDocumentFragment();
 for(let i=0;i<24;i++){
  const flake=document.createElement('span');
  flake.className='snowflake';
  flake.textContent='❄';
  flake.style.setProperty('--x',((i*37+11)%100)+'%');
  flake.style.setProperty('--drift',(((i*19)%45)-22)+'px');
  flake.style.setProperty('--size',(11+(i*7)%9)+'px');
  flake.style.setProperty('--duration',(14+(i*11)%13)+'s');
  flake.style.setProperty('--delay',(-((i*17)%27))+'s');
  flakes.append(flake);
 }
 snow.append(flakes);
 document.addEventListener('visibilitychange',()=>snow.classList.toggle('paused',document.hidden));
}
for(let d=1;d<=25;d++){
 const elem=document.createElement(d===5?'button':'div');
 elem.className=d<5?'env past':d===5?'env active':'env';
 const num=document.createElement('span');num.textContent=d;elem.append(num);
 if(d===5){
  elem.type='button';elem.setAttribute('aria-label','5 декабря: открыть подарок');
  const star=document.createElement('strong');star.textContent='Открыть';star.setAttribute('aria-hidden','true');elem.append(star);
  elem.addEventListener('click',()=>{trigger=elem;gift.showModal();play();close.focus()});
 }else if(d<5){elem.setAttribute('role','img');elem.setAttribute('aria-label',d+' декабря: конверт уже открыт')}else{elem.setAttribute('aria-hidden','true')}
 grid.append(elem);
}
for(let i=0;i<24;i++){
 const p=document.createElement('i');const a=Math.PI*(.94+i*.048);const radius=57+(i*29)%124;
 p.style.setProperty('--x',Math.round(Math.cos(a)*radius)+'px');
 p.style.setProperty('--y',Math.round(Math.sin(a)*radius*1.65-20)+'px');
 p.style.setProperty('--sz',(8+i%6*2)+'px');p.style.setProperty('--rot',(i%2?1:-1)*36+'deg');
 p.style.setProperty('--delay',(480+i%6*37)+'ms');p.textContent=i%3?'✦':'·';burst.append(p);
}
function play(){
 clearTimeout(timer);gift.classList.remove('play','ready');pdf.inert=true;
 void gift.offsetWidth;gift.classList.add('play');
 timer=setTimeout(()=>{gift.classList.add('ready');pdf.inert=false}, matchMedia('(prefers-reduced-motion: reduce)').matches?15:1340);
}
close.onclick=()=>gift.close();
document.querySelector('#replay').onclick=()=>{play();close.focus()};
gift.addEventListener('close',()=>{clearTimeout(timer);trigger?.focus()});
gift.addEventListener('click',e=>{if(e.target!==gift)return;const r=gift.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)gift.close()});
