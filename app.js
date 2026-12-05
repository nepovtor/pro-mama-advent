const grid = document.querySelector('#calendar');
const gift = document.querySelector('#gift');
const letter = document.querySelector('#pdf');
const close = document.querySelector('#close');
const burst = document.querySelector('.burst');
const snow = document.querySelector('.snowfall');
const days = new Map();
let timer, trigger;
const fallbackDayFive = {day:5,title:'Что делать после ПДР?',description:'',button_label:'Открыть гайд',gift_url:'guide.html',image_url:'',published:true};
const config = window.ADVENT_CONFIG;
const db = config?.url && config?.publishableKey && window.supabase
  ? window.supabase.createClient(config.url,config.publishableKey) : null;

if (snow) {
  const flakes=document.createDocumentFragment();
  for(let i=0;i<24;i++){
    const f=document.createElement('span');f.className='snowflake';f.textContent='❄';
    f.style.setProperty('--x',((i*37+11)%100)+'%');
    f.style.setProperty('--drift',(((i*19)%45)-22)+'px');
    f.style.setProperty('--size',(11+(i*7)%9)+'px');
    f.style.setProperty('--duration',(14+(i*11)%13)+'s');
    f.style.setProperty('--delay',(-((i*17)%27))+'s');flakes.append(f);
  }snow.append(flakes);
}
for(let day=1;day<=25;day++){
  const clickable=day>=5;
  const elem=document.createElement(clickable?'button':'div');
  elem.className=day<5?'env past':day===5?'env active':'env openable';
  const num=document.createElement('span');num.textContent=day;elem.append(num);
  if(clickable){
    elem.type='button';elem.setAttribute('aria-label',day+' декабря: открыть конверт');
    if(day===5){const label=document.createElement('strong');label.textContent='Открыть';label.setAttribute('aria-hidden','true');elem.append(label)}
    elem.addEventListener('click',()=>openGift(day,elem));
  }else{elem.setAttribute('role','img');elem.setAttribute('aria-label',day+' декабря: конверт уже открыт')}
  grid.append(elem);
}
for(let i=0;i<24;i++){
  const p=document.createElement('i'),a=Math.PI*(.94+i*.048),r=57+(i*29)%124;
  p.style.setProperty('--x',Math.round(Math.cos(a)*r)+'px');
  p.style.setProperty('--y',Math.round(Math.sin(a)*r*1.65-20)+'px');
  p.style.setProperty('--sz',(8+i%6*2)+'px');p.style.setProperty('--rot',(i%2?1:-1)*36+'deg');
  p.style.setProperty('--delay',(480+i%6*37)+'ms');p.textContent=i%3?'✦':'·';burst.append(p);
}
function safeUrl(value){
  if(!value)return '';
  try{const u=new URL(value,location.href);return ['http:','https:'].includes(u.protocol)?u.href:''}catch{return ''}
}
function openGift(day,button){
  trigger=button;
  const item=days.get(day)||(day===5?fallbackDayFive:null);
  const published=Boolean(item?.published);
  const href=published?safeUrl(item.gift_url):'';
  const image=published?safeUrl(item.image_url):'';
  document.querySelector('#gift-kicker').textContent='Подарок · '+day+' декабря';
  document.querySelector('#gift-type').textContent=day===5&&published?'Гайд · 6 страниц':'PRO MAMA';
  document.querySelector('#gift-title').textContent=published?item.title:'Подарок пока готовится';
  const description=document.querySelector('#gift-description');
  description.textContent=published?(item.description||''):'Загляните сюда немного позже.';
  description.hidden=!description.textContent;
  const picture=document.querySelector('#gift-image');picture.hidden=!image;
  if(image)picture.src=image;else picture.removeAttribute('src');
  const action=document.querySelector('#gift-action');action.hidden=!href;
  action.textContent=item?.button_label||'Открыть подарок';
  if(href){
    letter.href=href;letter.removeAttribute('tabindex');letter.classList.remove('no-link');
    if(new URL(href).origin!==location.origin){letter.target='_blank';letter.rel='noopener noreferrer'}
    else{letter.removeAttribute('target');letter.removeAttribute('rel')}
  }else{letter.removeAttribute('href');letter.setAttribute('tabindex','-1');letter.classList.add('no-link')}
  gift.classList.toggle('has-image',Boolean(image));gift.showModal();play();close.focus();
}
function play(){
  clearTimeout(timer);gift.classList.remove('play','ready');letter.inert=true;
  void gift.offsetWidth;gift.classList.add('play');
  timer=setTimeout(()=>{gift.classList.add('ready');letter.inert=false},matchMedia('(prefers-reduced-motion: reduce)').matches?15:1340);
}
async function loadDays(){
  if(!db)return;
  const {data,error}=await db.from('advent_days').select('day,title,description,button_label,gift_url,image_url,published').eq('published',true);
  if(error){console.warn('Advent content is temporarily unavailable',error.message);return}
  days.clear();for(const item of data||[])days.set(item.day,item);
}
close.onclick=()=>gift.close();
document.querySelector('#replay').onclick=()=>{play();close.focus()};
gift.addEventListener('close',()=>{clearTimeout(timer);trigger?.focus()});
gift.addEventListener('click',e=>{if(e.target!==gift)return;const r=gift.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)gift.close()});
document.addEventListener('visibilitychange',()=>{snow?.classList.toggle('paused',document.hidden);if(!document.hidden)loadDays()});
loadDays();
