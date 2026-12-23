const http=require('http'),fs=require('fs'),crypto=require('crypto'),path=require('path');
const {BOT_TOKEN,BOT_USERNAME='',OWNER_PHONE='',OWNER_TELEGRAM_ID='',OWNER_PASSWORD='',DATA_DIR='./data',PORT=3000}=process.env;
fs.mkdirSync(DATA_DIR,{recursive:true});
const FILE=path.join(DATA_DIR,'db.json');
const db=fs.existsSync(FILE)?JSON.parse(fs.readFileSync(FILE)):{users:{},msgs:[],keys:{},sessions:{},pending:{}};
const save=()=>{fs.writeFileSync(FILE+'.tmp',JSON.stringify(db));fs.renameSync(FILE+'.tmp',FILE)};
const rid=()=>crypto.randomBytes(16).toString('hex');
const hash=(p,s)=>crypto.scryptSync(String(p),s,32).toString('hex');
const codes={},fails={};
const digits=s=>String(s||'').replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/\D/g,'');
const isOwnerPhone=p=>!!digits(OWNER_PHONE)&&digits(p)===digits(OWNER_PHONE);
const same=(a,b)=>crypto.timingSafeEqual(Buffer.from(hash(a,'n')),Buffer.from(hash(b,'n')));
const fail=m=>{throw new Error(m)};
const all=()=>Object.values(db.users);
const isPro=u=>!!u.owner||u.proUntil===-1||u.proUntil>Date.now();
const alive=u=>u&&!(u.exp&&u.exp<Date.now());
const cleanName=n=>{n=String(n||'').trim();if(!/^[\p{L}\p{N}_]{3,20}$/u.test(n))fail('یوزرنیم: ۳ تا ۲۰ حرف یا عدد');if(all().some(u=>alive(u)&&u.name.toLowerCase()===n.toLowerCase()))fail('این یوزرنیم گرفته شده');return n};
const newUser=o=>{const u={id:rid(),proUntil:0,...o};db.users[u.id]=u;return u};
const login=u=>{const t=rid();db.sessions[t]=u.id;save();return{token:t}};
const addMsg=m=>{db.msgs.push({...m,at:Date.now()});if(db.msgs.length>5000)db.msgs.shift()};
async function tg(method,body){const r=await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});const j=await r.json();if(!j.ok)fail('ربات پیام نفرستاد؛ اول در ربات Start بزنید');return j.result}
const BOTS={probot:'ربات ساخت پریمیوم',adminbot:'ادمین فروش پریمیوم'};
function wizard(text,me){
 const say=t=>addMsg({from:'probot',to:me.id,text:t}),w=db.wizard||{};
 if(text==='/start'){db.wizard={step:'user'};return say('سلام! نام کاربری پریمیوم را بفرستید (انگلیسی)')}
 if(w.step==='user'){if(!/^\w{3,20}$/.test(text)||db.keys[text])return say('نامعتبر یا تکراری؛ نام دیگری بفرستید');w.user=text;w.step='pass';return say('پسورد پریمیوم؟ (حداقل ۶ حرف)')}
 if(w.step==='pass'){if(text.length<6)return say('حداقل ۶ حرف');w.pass=text;w.step='months';return say('مدت؟ 1 یا 2 یا 3 ماه، یا: نامحدود')}
 if(w.step==='months'){const m=text==='نامحدود'?-1:+digits(text);if(![1,2,3,-1].includes(m))return say('1، 2، 3 یا نامحدود');w.months=m;w.step='buyer';return say('یوزرنیم خریدار را بفرستید')}
 if(w.step==='buyer'){try{api.key({user:w.user,pass:w.pass,months:w.months,buyer:text},me)}catch(e){return say(e.message)}db.wizard=null;return say('ساخته شد و برای '+text+' ارسال شد ✅')}
 say('برای شروع /start را بفرستید')}
const api={
 config:()=>({bot:BOT_USERNAME}),
 check:({phone})=>({owner:isOwnerPhone(phone)}),
 ownerlogin({phone,tgid,pass},_,ip){
  const f=fails[ip]&&Date.now()-fails[ip].at<900000?fails[ip]:(fails[ip]={n:0,at:Date.now()});
  if(f.n>=5)fail('تلاش زیاد؛ ۱۵ دقیقه صبر کنید');
  if(!OWNER_PASSWORD||!isOwnerPhone(phone)||digits(tgid)!==OWNER_TELEGRAM_ID||!same(pass,OWNER_PASSWORD)){f.n++;fail('آیدی یا رمز اشتباه است')}
  let u=all().find(u=>u.owner);
  if(!u){let name='owner';while(all().some(x=>x.name===name))name+='_';u=newUser({name,phone:OWNER_PHONE,tg:OWNER_TELEGRAM_ID,owner:true,hide:true})}
  return login(u)},
 async code({phone,tgid}){
  phone=String(phone||'');if(isOwnerPhone(phone))fail('این شماره فقط با رمز وارد می‌شود');const owner=false;const old=all().find(u=>u.phone===phone);
  if(!owner&&!old&&!/^09\d{9}$/.test(phone))fail('شماره ۱۱ رقمی با 09 وارد کنید');
  const to=owner?OWNER_TELEGRAM_ID:String(tgid||'');
  if(!/^\d{5,15}$/.test(to))fail('آیدی عددی تلگرام درست نیست');
  if(old&&!owner&&old.tg!==to)fail('این شماره با آیدی تلگرام دیگری ثبت شده');
  if(codes[phone]&&Date.now()-codes[phone].at<60000)fail('یک دقیقه صبر کنید');
  const code=String(crypto.randomInt(1e9,1e10));
  await tg('sendMessage',{chat_id:to,text:'کد تایید Nova Chat: '+code});
  codes[phone]={code,to,at:Date.now(),tries:0};return{}},
 verify({phone,code}){
  const c=codes[phone];if(!c||Date.now()-c.at>300000||++c.tries>5)fail('کد منقضی شده؛ دوباره بگیرید');
  if(c.code!==String(code))fail('کد اشتباه است');delete codes[phone];
  let u=all().find(u=>u.phone===phone);
  if(!u){let name;do name='user'+crypto.randomInt(1e4,1e6);while(all().some(x=>x.name===name));u=newUser({name,phone,tg:c.to})}
  return login(u)},
 guest({name}){return login(newUser({name:cleanName(name),exp:Date.now()+3600000}))},
 state({peer},me){
  const users=all().filter(u=>alive(u)&&u.id!==me.id&&(!u.botOwner||u.botOwner===me.id||isPro(db.users[u.botOwner]))).map(u=>({id:u.id,name:u.name,phone:u.hide?'':u.phone||'',avatar:u.avatar,bot:!!u.botOwner,pro:isPro(u),owner:!!u.owner}));
  const msgs=db.msgs.filter(m=>peer===me.id?m.from===me.id&&m.to===me.id:(m.from===me.id&&m.to===peer)||(m.from===peer&&m.to===me.id)).slice(-100).map(m=>m.req?{...m,open:!!db.pending[m.req]}:m);
  if(me.owner)users.unshift(...Object.entries(BOTS).map(([id,name])=>({id,name,phone:'',bot:true})));
  const unread=[...new Set(db.msgs.filter(m=>m.to===me.id).slice(-30).map(m=>m.from))];
  return{me:{id:me.id,name:me.name,phone:me.phone,avatar:me.avatar,hide:!!me.hide,pro:isPro(me),owner:!!me.owner,exp:me.exp},users,msgs,unread}},
 send({to,text,sticker,color},me){
  if(me.owner&&BOTS[to]){text=String(text||'').trim().slice(0,200);if(to==='probot'&&text){addMsg({from:me.id,to,text});wizard(text,me);save()}return{}}
  const t=to===me.id?me:db.users[to];if(!alive(t))fail('کاربر پیدا نشد');
  if(t.owner&&t!==me&&!db.msgs.some(m=>m.from===t.id&&m.to===me.id))fail('فقط مالک می‌تواند گفتگو را شروع کند');
  text=String(text||'').slice(0,2000);if(!text.trim())return{};
  if(!['anim','pro'].includes(sticker))sticker='';
  if((sticker==='pro'||color)&&!isPro(me))fail('مخصوص کاربران پرو است');
  addMsg({from:me.id,to,text,sticker,color:/^#[0-9a-f]{6}$/i.test(color)?color:''});
  if(t.botOwner){const r=(t.rules||[]).find(r=>text.includes(r[0]));addMsg({from:t.id,to:me.id,text:r?r[1]:/سلام|hello|hi\b/i.test(text)?'سلام':'متوجه نشدم'})}
  save();return{}},
 profile({name,hide,avatar},me){
  if(name&&name!==me.name)me.name=cleanName(name);me.hide=!!hide;
  if(avatar&&/^data:image\/jpeg;base64,/.test(avatar)&&avatar.length<30000)me.avatar=avatar;save();return{}},
 bot({name,rules},me){
  if(!isPro(me))fail('مخصوص کاربران پرو است');if(all().filter(u=>u.botOwner===me.id).length>=5)fail('حداکثر ۵ ربات');
  const b=newUser({name:cleanName(name),botOwner:me.id,rules:String(rules||'').slice(0,2000).split('\n').map(l=>l.split('=')).filter(a=>a[0]&&a[1]).map(a=>[a[0].trim(),a.slice(1).join('=').trim()])});save();return{id:b.id}},
 async activate({user,pass},me){
  if(!me.phone)fail('اول با شماره ثبت نام کنید');
  const k=db.keys[user];if(!k||k.hash!==hash(pass,k.salt)||(k.usedBy&&k.usedBy!==me.id))fail('نام کاربری یا پسورد پرو اشتباه است');
  if(k.usedBy)fail('این کد قبلاً فعال شده');
  const owner=all().find(u=>u.owner);if(!owner)fail('مالک هنوز وارد برنامه نشده');
  for(const[i,p]of Object.entries(db.pending))if(p.uid===me.id)delete db.pending[i];
  const id=rid();db.pending[id]={uid:me.id,user};
  addMsg({from:'adminbot',to:owner.id,req:id,text:`درخواست پریمیوم
یوزرنیم: ${me.name}
شماره: ${me.phone}
آیدی تلگرام: ${me.tg}
نام کاربری پرو: ${user}
پسورد: ${pass}`});save();return{}},
 decide({id,yes},me){
  if(!me.owner)fail('فقط مالک');const p=db.pending[id];if(!p)fail('این درخواست بسته شده');delete db.pending[id];
  const k=db.keys[p.user],u=db.users[p.uid],ok=yes&&u&&k&&!k.usedBy;
  if(ok){k.usedBy=u.id;u.proUntil=k.months<0?-1:Date.now()+k.months*30*864e5}
  if(u)addMsg({from:me.id,to:u.id,text:ok?'اکانت پریمیوم شما فعال شد ✅':'درخواست پریمیوم رد شد ❌'});
  addMsg({from:'adminbot',to:me.id,text:`${u?u.name:''}: ${ok?'تایید شد ✅':'رد شد ❌'}`});save();return{}},
 key({user,pass,months,buyer},me){
  if(!me.owner)fail('فقط مالک');if(!/^\w{3,20}$/.test(user)||String(pass).length<6)fail('نام کاربری انگلیسی و پسورد حداقل ۶ حرف');
  if(db.keys[user])fail('این نام کاربری تکراری است');
  const b=buyer&&all().find(u=>u.name===buyer);if(buyer&&!b)fail('خریدار پیدا نشد');
  const salt=rid();db.keys[user]={salt,hash:hash(pass,salt),months:[1,2,3,-1].includes(+months)?+months:1};
  if(b)addMsg({from:me.id,to:b.id,text:`اکانت پرو شما\nنام کاربری: ${user}\nپسورد: ${pass}`});save();return{}},
 account({phone,name},me){
  if(!me.owner)fail('فقط مالک');phone=String(phone||'').trim();if(!/^\+?\d{1,20}$/.test(phone)||all().some(u=>u.phone===phone))fail('شماره نامعتبر یا تکراری');
  return login(newUser({name:cleanName(name),phone,tg:OWNER_TELEGRAM_ID}))}
};
async function poll(offset=0){
 try{for(const u of await tg('getUpdates',{offset,timeout:30,allowed_updates:['message']})){
  offset=u.update_id+1;
  if(u.message)await tg('sendMessage',{chat_id:u.message.chat.id,text:'آیدی عددی شما: '+u.message.from.id+'\nآن را در نواچت وارد کنید.'})
 }}catch(e){console.error(e.message);await new Promise(r=>setTimeout(r,3000))}
 poll(offset)}
http.createServer((req,res)=>{
 const name=req.url.startsWith('/api/')&&req.url.slice(5);
 if(!name){res.writeHead(200,{'content-type':'text/html; charset=utf-8'});return res.end(fs.readFileSync(path.join(__dirname,'public/index.html')))}
 let body='';req.on('data',d=>{body+=d;if(body.length>60000)req.destroy()});
 req.on('end',async()=>{let out,status=200;try{
  const data=JSON.parse(body||'{}');if(!Object.hasOwn(api,name))fail('نامعتبر');
  let me;if(!['config','code','verify','guest','check','ownerlogin'].includes(name)){me=db.users[db.sessions[data.token]];if(!alive(me)){status=401;fail('دوباره وارد شوید')}}
  out=await api[name](data,me,String(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').pop().trim())}catch(e){if(status===200)status=400;out={error:e.message}}
  res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(out))})
}).listen(PORT,()=>{console.log('Nova Chat on '+PORT);if(BOT_TOKEN)poll()});
