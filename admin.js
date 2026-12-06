const config=window.ADVENT_CONFIG;
const db=config?.url&&config?.publishableKey&&window.supabase?window.supabase.createClient(config.url,config.publishableKey):null;
const $=s=>document.querySelector(s),login=$('#login-view'),editor=$('#editor-view'),form=$('#editor-form'),list=$('#day-list');
let token=sessionStorage.getItem('pro-mama-admin-token')||'',selected=5,rows=new Map(),dirty=false,requestedAccount='jessica';
async function api(action,extra={},authenticated=true){
 if(!config?.url)throw Error('Сервис пока недоступен.');
 let response;
 try{response=await fetch(config.url+'/functions/v1/advent-admin',{method:'POST',headers:{'Content-Type':'application/json','apikey':config.publishableKey,...(authenticated?{'Authorization':'Bearer '+token}:{})},body:JSON.stringify({action,...extra})})}
 catch{throw Error('Нет соединения с сервером.')}
 const result=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(result.error||'Ошибка сервера.');
 return result;
}
function status(selector,message){$(selector).textContent=message}
function validUrl(value){
 const s=value.trim();if(!s)return null;
 try{const u=new URL(s,location.href);if(!['http:','https:'].includes(u.protocol))throw Error();return s}
 catch{throw Error('Используйте ссылку https:// или путь внутри сайта.')}
}
function dayHasArrived(day){return Date.now() >= Date.parse('2026-12-'+String(day).padStart(2,'0')+'T00:00:00+03:00')}
function renderList(){
 list.replaceChildren();
 for(let day=1;day<=25;day++){
  const item=rows.get(day),button=document.createElement('button');button.type='button';button.className='day-item';
  button.setAttribute('aria-current',day===selected?'true':'false');
  const label=document.createElement('span');label.textContent=day+' декабря';
  const state=document.createElement('small');state.textContent=item?.published?(dayHasArrived(day)?'Опубликован':'Запланирован'):item?'Черновик':'Пусто';
  button.append(label,state);button.onclick=()=>{
   if(day===selected)return;
   if(dirty&&!confirm('Несохранённые изменения пропадут. Перейти к другому дню?'))return;
   selectDay(day)
  };list.append(button);
 }
}
function selectDay(day){
 selected=day;const row=rows.get(day);form.reset();
 $('#selected-day').textContent=day+' декабря';
 $('#title').value=row?.title||'';$('#description').value=row?.description||'';
 $('#button-label').value=row?.button_label||'';$('#gift-url').value=row?.gift_url||'';
 $('#image-url').value=row?.image_url||'';$('#published').checked=day===5||Boolean(row?.published);
 $('#published').disabled=day===5;dirty=false;
 status('#saved-state',row?'Сохранено':'Новый подарок');status('#editor-status','');renderList();
}
async function loadRows(){
 const result=await api('list');rows=new Map((result.days||[]).map(row=>[row.day,row]));selectDay(selected);
}
async function loadStats(){
 const button=$('#refresh-stats');
 button.disabled=true;status('#visits-status','Обновляем…');
 try{
  const result=await api('stats');
  for(const [id,key] of [
   ['unique-total','unique_total'],['unique-today','unique_today'],
   ['unique-yesterday','unique_yesterday'],['unique-last7','unique_last7'],
   ['visits-total','total_visits']
  ])$('#'+id).textContent=Number(result[key]||0).toLocaleString('ru-RU');
  const legacy=Number(result.legacy_visits||0).toLocaleString('ru-RU');
  status('#visits-status','Время Минска · прежних посещений: '+legacy+'. Они учтены только в общем числе.');
 }catch{
  status('#visits-status','Статистика временно недоступна.');
 }finally{button.disabled=false}
}
$('#refresh-stats').onclick=loadStats;
async function showEditor(){
 await loadRows();login.hidden=true;editor.hidden=false;loadStats();
}
async function initialize(){
 if(!db){status('#login-status','Редактор временно недоступен.');return}
 if(!token)return;
 try{await api('session');await showEditor()}catch{token='';sessionStorage.removeItem('pro-mama-admin-token')}
}
async function requestCode(){
 const button=$('#request-code'),again=$('#request-again');button.disabled=true;again.disabled=true;
 status('#login-status','Отправляем код…');
 try{requestedAccount=$('#admin-account').value;await api('request-code',{account:requestedAccount},false);$('#request-step').hidden=true;$('#verify-form').hidden=false;status('#login-status','Код отправлен выбранному администратору. Он действует 10 минут.');$('#code').focus()}
 catch(error){status('#login-status',error.message)}
 finally{button.disabled=false;again.disabled=false}
}
$('#request-code').onclick=requestCode;$('#request-again').onclick=requestCode;
$('#admin-account').onchange=()=>{$('#verify-form').hidden=true;$('#request-step').hidden=false;$('#code').value='';status('#login-status','')};
$('#verify-form').addEventListener('submit',async event=>{
 event.preventDefault();const button=event.submitter;button.disabled=true;status('#login-status','Проверяем код…');
 try{
  const result=await api('verify-code',{account:requestedAccount,code:$('#code').value.trim()},false);
  token=result.token;sessionStorage.setItem('pro-mama-admin-token',token);
  await showEditor();status('#login-status','')
 }catch(error){status('#login-status',error.message)}
 finally{button.disabled=false}
});
$('#sign-out').onclick=async()=>{
 try{await api('logout')}catch{}
 token='';sessionStorage.removeItem('pro-mama-admin-token');
 editor.hidden=true;login.hidden=false;$('#verify-form').hidden=true;$('#request-step').hidden=false;
 $('#code').value='';status('#login-status','Вы вышли из редактора.');
};
form.addEventListener('input',()=>{dirty=true;status('#saved-state','Не сохранено')});
form.addEventListener('change',()=>{dirty=true;status('#saved-state','Не сохранено')});
async function upload(file,day){
 if(!file)return null;
 const allowed=['image/jpeg','image/png','image/webp','image/gif','application/pdf','video/mp4'];
 if(!allowed.includes(file.type)||file.size>10485760)throw Error('Нужен JPG, PNG, WebP, GIF, PDF или MP4 до 10 МБ.');
 const ticket=await api('upload-ticket',{day,mime:file.type,size:file.size});
 const {error}=await db.storage.from('advent-assets').uploadToSignedUrl(ticket.path,ticket.uploadToken,file,{contentType:file.type});
 if(error)throw error;return ticket.publicUrl;
}
form.addEventListener('submit',async event=>{
 event.preventDefault();const button=$('#save');button.disabled=true;status('#editor-status','Сохраняем…');
 try{
  let giftUrl=validUrl($('#gift-url').value),imageUrl=validUrl($('#image-url').value);
  const giftFile=$('#gift-file').files[0],imageFile=$('#image-file').files[0];
  if(imageFile&&!['image/jpeg','image/png','image/webp','image/gif'].includes(imageFile.type))throw Error('Для изображения выберите JPG, PNG, WebP или GIF.');
  if(giftFile)giftUrl=await upload(giftFile,selected);
  if(imageFile)imageUrl=await upload(imageFile,selected);
  const day={day:selected,title:$('#title').value.trim(),description:$('#description').value.trim(),button_label:$('#button-label').value.trim()||'Открыть подарок',gift_url:giftUrl,image_url:imageUrl,published:selected===5||$('#published').checked};
  if(!day.title)throw Error('Введите название подарка.');
  await api('save',{day});await loadRows();
  status('#editor-status',day.published&&!dayHasArrived(selected)?'Сохранено. Подарок откроется '+selected+' декабря.':'Сохранено. Изменения доступны на сайте.');
 }catch(error){status('#editor-status','Не удалось сохранить: '+error.message)}
 finally{button.disabled=false}
});
initialize();
