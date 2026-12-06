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

const openedStorageKey = 'pro-mama-advent-opened-v1';
let openedDays;
try {
  const saved = JSON.parse(localStorage.getItem(openedStorageKey) || '[]');
  openedDays = new Set(Array.isArray(saved) ? saved.filter(day => Number.isInteger(day) && day >= 1 && day <= 25) : []);
} catch {
  openedDays = new Set();
}
function dayHasArrived(day) {
  return Date.now() >= Date.parse('2026-12-' + String(day).padStart(2, '0') + 'T00:00:00+03:00');
}
function rememberOpenedDay(day, button) {
  if (!dayHasArrived(day) || openedDays.has(day)) return;
  openedDays.add(day);
  button.className = 'env past opened';
  button.setAttribute('aria-label', day + ' декабря: открытый конверт, посмотреть подарок');
  try { localStorage.setItem(openedStorageKey, JSON.stringify([...openedDays])); } catch {}
}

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
  const elem=document.createElement('button');
  const opened=openedDays.has(day);
  elem.className=opened?'env past opened':day===5?'env active':'env openable';
  elem.type='button';
  elem.setAttribute('aria-label',day+' декабря: '+(opened?'открытый конверт, посмотреть подарок':'открыть конверт'));
  const num=document.createElement('span');num.textContent=day;elem.append(num);
  if(day===5 && !opened){
    const label=document.createElement('strong');label.textContent='Открыть';
    label.setAttribute('aria-hidden','true');elem.append(label);
  }
  elem.addEventListener('click',()=>openGift(day,elem));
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
async function openGift(day,button){
  trigger=button;
  const arrived=dayHasArrived(day);
  if(arrived && !days.has(day)) await loadDays();
  const item=arrived?(days.get(day)||(day===5?fallbackDayFive:null)):null;
  const published=arrived && Boolean(item?.published);
  const href=published?safeUrl(item.gift_url):'';
  const image=published?safeUrl(item.image_url):'';
  document.querySelector('#gift-kicker').textContent='Подарок · '+day+' декабря';
  document.querySelector('#gift-type').textContent=day===5&&published?'Гайд · 6 страниц':'PRO MAMA';
  document.querySelector('#gift-title').textContent=published?item.title:'Подарок пока готовится';
  const description=document.querySelector('#gift-description');
  description.textContent=published?(item.description||''):arrived?'Загляните сюда немного позже.':'Откроется '+day+' декабря.';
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
  gift.classList.toggle('has-image',Boolean(image));gift.showModal();
  if(published)rememberOpenedDay(day,button);
  play();close.focus();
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
const browserIdKey='pro-mama-advent-browser-v2';
const browserIdPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
async function browserId(){
  const readOrCreate=()=>{
    try{
      let id=localStorage.getItem(browserIdKey);
      if(!browserIdPattern.test(id||'')){
        id=crypto.randomUUID();
        localStorage.setItem(browserIdKey,id);
      }
      return localStorage.getItem(browserIdKey)===id?id:null;
    }catch{return null}
  };
  return navigator.locks?.request
    ? navigator.locks.request(browserIdKey,readOrCreate)
    : readOrCreate();
}
async function trackVisit(){
  if(!config?.url || !config?.publishableKey)return;
  const visitorId=await browserId();
  if(!visitorId)return;
  try{
    await fetch(config.url+'/functions/v1/advent-admin',{
      method:'POST',keepalive:true,
      headers:{'Content-Type':'application/json','apikey':config.publishableKey},
      body:JSON.stringify({action:'track-visit',visitor_id:visitorId})
    });
  }catch{}
}
loadDays();
trackVisit();
