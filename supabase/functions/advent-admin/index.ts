import { createClient } from 'npm:@supabase/supabase-js@2.102.0';
const site='https://nepovtor.github.io';
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
const types:Record<string,string>={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','application/pdf':'pdf','video/mp4':'mp4'};
function response(body:Record<string,unknown>,status=200){return new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':site,'Access-Control-Allow-Headers':'authorization, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin'}})}
async function digest(s:string){const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')}
function randomToken(){return Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('')}
async function validSession(req:Request){const token=req.headers.get('authorization')?.replace(/^Bearer\s+/i,'')||'';if(!/^[a-f0-9]{64}$/.test(token))return null;const tokenHash=await digest(token);const {data}=await db.from('advent_admin_sessions').select('token_hash,chat_id').eq('token_hash',tokenHash).gt('expires_at',new Date().toISOString()).maybeSingle();if(!data)return null;const {data:admin}=await db.from('advent_admins').select('login_key').eq('chat_id',data.chat_id).eq('enabled',true).maybeSingle();return admin?tokenHash:null}
async function allowedAdmin(value:unknown){const key=String(value??'jessica');if(!/^(jessica|owner)$/.test(key))return null;const {data,error}=await db.from('advent_admins').select('chat_id,display_name').eq('login_key',key).eq('enabled',true).maybeSingle();if(error)throw error;return data}
function link(value:unknown){if(value==null||value==='')return null;if(typeof value!=='string'||value.length>2000)throw Error('Ссылка слишком длинная.');const u=new URL(value,site+'/pro-mama-advent/');if(!['http:','https:'].includes(u.protocol))throw Error('Неверная ссылка.');return value}
async function hashIp(req:Request){
 const ip=req.headers.get('cf-connecting-ip');
 if(!ip||!(/^[0-9a-fA-F:.]{3,45}$/.test(ip)))return null;
 const secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(ip)));
 return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return response({ok:true});
 if(req.method!=='POST')return response({error:'Недопустимый метод.'},405);
 if(req.headers.get('origin')!==site)return response({error:'Недопустимый источник.'},403);
 if(Number(req.headers.get('content-length')||0)>8192)return response({error:'Запрос слишком большой.'},413);
 let body:Record<string,unknown>;
 try{
  const raw=await req.text();
  if(new TextEncoder().encode(raw).length>8192)return response({error:'Запрос слишком большой.'},413);
  const parsed=JSON.parse(raw);
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))return response({error:'Неверный запрос.'},400);
  body=parsed;
 }catch{return response({error:'Неверный запрос.'},400)}
 try{
  if(body.action==='track-visit'){
   const id=body.visitor_id;
   if(Object.keys(body).sort().join(',')!=='action,visitor_id'
      ||typeof id!=='string'
      ||!(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)))
    return response({error:'Неверный идентификатор браузера.'},400);
   const {data,error}=await db.rpc('record_advent_visit',{
    p_visitor_hash:await digest(id.toLowerCase()),p_ip_hash:await hashIp(req)
   });
   if(error)throw error;
   if(!data?.accepted)return response({error:'Слишком много запросов. Попробуйте позже.'},429);
   return response({ok:true});
  }
  if(body.action==='request-code'){
   const bot=Deno.env.get('TELEGRAM_BOT_TOKEN'),admin=await allowedAdmin(body.account);
   if(!admin)return response({error:'Этот администратор не подключён.'},403);
   if(!bot)return response({error:'Telegram ещё не подключён к редактору.'},503);
   const {data:recent,error}=await db.from('advent_login_codes').select('created_at').eq('chat_id',admin.chat_id).gte('created_at',new Date(Date.now()-3600000).toISOString()).order('created_at',{ascending:false}).limit(5);
   if(error)throw error;
   if((recent?.length||0)>=5||(recent?.[0]&&Date.now()-Date.parse(recent[0].created_at)<60000))return response({error:'Подождите немного перед новым запросом кода.'},429);
   const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,'0');
   const {error:insertError}=await db.from('advent_login_codes').insert({chat_id:admin.chat_id,code_hash:await digest(code),expires_at:new Date(Date.now()+600000).toISOString()});if(insertError)throw insertError;
   const sent=await fetch('https://api.telegram.org/bot'+bot+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:admin.chat_id,text:'Код входа в PRO MAMA: '+code+'\nДействует 10 минут. Если вы не запрашивали код, игнорируйте сообщение.'})});
   if(!sent.ok){console.error('Telegram sendMessage',sent.status);return response({error:'Не удалось отправить код. Проверьте подключение бота.'},502)}
   return response({ok:true});
  }
  if(body.action==='verify-code'){
   const admin=await allowedAdmin(body.account);if(!admin)return response({error:'Этот администратор не подключён.'},403);
   const code=String(body.code??'');if(!/^\d{6}$/.test(code))return response({error:'Введите шесть цифр из Telegram.'},400);
   const {data:row,error}=await db.from('advent_login_codes') .select('*').eq('chat_id',admin.chat_id).is('used_at',null).order('created_at',{ascending:false}).limit(1).maybeSingle();if(error)throw error;
   if(!row||Date.parse(row.expires_at)<Date.now()||row.attempts>=5)return response({error:'Код истёк. Запросите новый.'},401);
   if(row.code_hash!==await digest(code)){await db.from('advent_login_codes').update({attempts:row.attempts+1}).eq('id',row.id).eq('attempts',row.attempts).is('used_at',null);return response({error:'Код не подошёл.'},401)}
   const {data:used,error:useError}=await db.from('advent_login_codes').update({used_at:new Date().toISOString()}).eq('id',row.id).eq('attempts',row.attempts).is('used_at',null).select('id').maybeSingle();if(useError)throw useError;if(!used)return response({error:'Код уже использован.'},401);
   const token=randomToken();const {error:sessionError}=await db.from('advent_admin_sessions').insert({chat_id:admin.chat_id,token_hash:await digest(token),expires_at:new Date(Date.now()+43200000).toISOString()});if(sessionError)throw sessionError;return response({token});
  }
  const tokenHash=await validSession(req);if(!tokenHash)return response({error:'Сеанс закончился. Войдите снова.'},401);
  if(body.action==='session')return response({ok:true});
  if(body.action==='stats'){
   const {data,error}=await db.rpc('advent_analytics_summary');
   if(error)throw error;
   return response(data);
  }
  if(body.action==='logout'){await db.from('advent_admin_sessions').delete().eq('token_hash',tokenHash);return response({ok:true})}
  if(body.action==='list'){const {data,error}=await db.from('advent_days').select('*').order('day');if(error)throw error;return response({days:data})}
  if(body.action==='save'){
   const row=body.day as Record<string,unknown>;if(!row||!Number.isInteger(row.day)||Number(row.day)<1||Number(row.day)>25)return response({error:'Выберите день от 1 до 25.'},400);
   const title=String(row.title??'').trim(),description=String(row.description??'').trim(),label=String(row.button_label??'').trim()||'Открыть подарок';
   if(!title||title.length>80||description.length>600||label.length>40)return response({error:'Проверьте длину названия и описания.'},400);
   const payload={day:Number(row.day),title,description,button_label:label,gift_url:link(row.gift_url),image_url:link(row.image_url),published:Number(row.day)===5||row.published===true,updated_at:new Date().toISOString()};
   const {error}=await db.from('advent_days').upsert(payload,{onConflict:'day'});if(error)throw error;return response({ok:true});
  }
  if(body.action==='upload-ticket'){
   const day=Number(body.day),mime=String(body.mime??''),size=Number(body.size);
   if(!Number.isInteger(day)||day<1||day>25||!types[mime]||!Number.isInteger(size)||size<1||size>10485760)return response({error:'Нужен JPG, PNG, WebP, GIF, PDF или MP4 до 10 МБ.'},400);
   const path='day-'+day+'/'+crypto.randomUUID()+'.'+types[mime];
   const {data,error}=await db.storage.from('advent-assets').createSignedUploadUrl(path);if(error)throw error;
   return response({path,uploadToken:data.token,publicUrl:db.storage.from('advent-assets').getPublicUrl(path).data.publicUrl});
  }
  return response({error:'Неизвестное действие.'},400);
 }catch(error){console.error('Advent admin',error);return response({error:'Не удалось выполнить действие. Попробуйте ещё раз.'},500)}
});
