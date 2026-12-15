const $=id=>document.getElementById(id)
const config={tone:"club",ensemble:"piano",guitar:85,sustain:65,style:0,shuffle:false,master:82,piano:89,bass:70,drums:66,cafe:32,cafeOff:true,pedal:70,tempo:0}
try{Object.assign(config,JSON.parse(localStorage.getItem('nocturne-1')))}catch{}
let room,ctx,engine,mix,bank,playing=false,current,queue=[],timer,loading=false
let bag=[],lastStyle=null
if(config.shuffle)config.tempo=0
function drawStyle(){
 if(!bag.length){
   bag=labels.map((_,i)=>i)
   for(let i=bag.length-1;i>0;i--){
     const j=Math.floor(Math.random()*(i+1))
     ;[bag[i],bag[j]]=[bag[j],bag[i]]
   }
   if(bag.at(-1)===lastStyle){
     const j=Math.floor(Math.random()*(bag.length-1))
     ;[bag[j],bag[bag.length-1]]=[bag.at(-1),bag[j]]
   }
 }
 return bag.pop()
}
function persist(){try{localStorage.setItem('nocturne-1',JSON.stringify(config))}catch{}}
const bands={piano:'ピアノトリオ',guitar:'ギタートリオ',quartet:'カルテット',solo:'ギターソロ',auto:'おまかせ'}
const drawBand=shuffled(['piano','guitar','quartet','solo'])
let fetching=false
$('guitarChoice').onchange=async ev=>{
 const tone=ev.target.value
 fetching=true;refresh()
 try{
   if(engine&&config.ensemble!=='piano')await prepareGuitar(tone)
   if(engine)engine.guitarPlayer.tone=tone
   config.tone=tone;persist()
 }catch(err){$('status').textContent='音色の変更に失敗　'+err.message}
 finally{fetching=false;refresh()}
}
async function prepareGuitar(tone=config.tone){
 $('status').textContent='ギター音源を取得中…'
 await loadGuitar(ctx,bank,(n,total)=>$('status').textContent='ギター音源を準備中　'+n+' / '+total,tone)
 $('status').textContent=''
}
for(const [id,label] of Object.entries(bands)){
 const b=document.createElement('button')
 b.textContent=label;b.dataset.band=id
 $('bands').append(b)
 b.onclick=async()=>{
   if(loading||fetching||config.ensemble===id)return
   fetching=true;refresh()
   try{
     if(engine&&id!=='piano')await prepareGuitar()
     config.ensemble=id;persist();next()
   }catch(err){$('status').textContent='編成の変更に失敗　'+err.message}
   finally{fetching=false;refresh()}
 }
}
function styleLabel(i,id){
 if(i===7)return id==='piano'?'ピアノソロ':id==='quartet'?'デュオ':id==='auto'?'ソロ／デュオ':'ギターソロ'
 return i===1&&id!=='piano'?'モダンジャズ':labels[i]
}
function refresh(){
 $('guitarChoice').disabled=loading||fetching
 if(!fetching)$('guitarChoice').value=config.tone
 document.querySelectorAll('[data-band]').forEach(b=>{
   b.disabled=loading||fetching
   b.setAttribute('aria-pressed',b.dataset.band===config.ensemble)
 })
 document.querySelectorAll('[data-style]').forEach((b,i)=>b.textContent=styleLabel(i,config.ensemble))
 const id=current?.song.ensemble??config.ensemble
 $('lineup').textContent=(current?.style??config.style)===7?styleLabel(7,id):bands[id]
 $('shuffle').setAttribute('aria-pressed',String(config.shuffle))
 $('shuffleHint').hidden=!config.shuffle
 document.querySelectorAll('[data-style]').forEach((b,i)=>b.setAttribute('aria-pressed',!config.shuffle&&i===config.style))
 for(let k of ['master','guitar','sustain','piano','bass','drums','pedal','cafe','tempo']){
   const el=$(k),v=k==='tempo'?config.tempo||current?.song.bpm||styles[config.style].bpm[0]+5:config[k]
   el.value=v
   el.style.setProperty('--level',100*(v-el.min)/(el.max-el.min)+'%')
   $(k+'Val').textContent=v+(k==='tempo'?'':'%')
   if($(k+'Off'))$(k+'Off').setAttribute('aria-pressed',String(!config[k+'Off']))
 }
 $('roomState').textContent=config.cafeOff?'オフ':'オン'
 $('quickState').textContent=$('roomState').textContent
 $('quickCafe').setAttribute('aria-pressed',String(!config.cafeOff))
 $('genre').textContent=current?styleLabel(current.style,id):config.shuffle?'完全ランダム':styleLabel(config.style,id)
 $('bpm').textContent=$('tempo').value
 $('play').setAttribute('aria-label',playing?'一時停止':'再生')
 $('play').classList.toggle('active',playing)
 $('next').disabled=!current
 $('export').disabled=!current||$('export').dataset.busy==='1'
 $('mode').textContent=playing?'演奏中':current?'一時停止':'再生待ち'
 if('mediaSession'in navigator)navigator.mediaSession.playbackState=playing?'playing':current?'paused':'none'
}
function show(item){
 current=item
 if(config.shuffle&&config.tempo){config.tempo=0;persist()}
 const s=item.song
 $('title').textContent=s.title
 $('key').textContent=JazzSong.utils.noteName(s.root)+' '+({major:'Maj',minor:'Min',dorian:'Dor'}[s.scale]||s.scale)
 $('number').textContent=s.seedString.toUpperCase().padStart(7,'0')
 if('mediaSession'in navigator&&window.MediaMetadata)navigator.mediaSession.metadata=new MediaMetadata({title:s.title,artist:styleLabel(item.style,s.ensemble)+' · '+bands[s.ensemble],album:'Nocturne'})
 refresh()
}
function compose(at,previousBpm=config.tempo||current?.song.bpm){
 const style=config.shuffle?drawStyle():config.style
 lastStyle=style
 engine._newSong(undefined,String(style),at)
 const s=engine.song
 s.ensemble=config.ensemble==='auto'?drawBand():config.ensemble
 if(config.shuffle&&s.bpm===previousBpm){
   s.bpm+=s.bpm<styles[style].bpm[1]?1:-1
 }
 engine.baseStepDur=15/(config.shuffle?s.bpm:config.tempo||s.bpm)
 const item={song:s,at,style}
 if(!current)show(item)
 else queue.push(item)
}
function tick(){
 if(!playing)return
 try{
 const now=ctx.currentTime
 const ahead=document.hidden?18:1.4
 room?.schedule(now+ahead)
 if(engine.nextTime<now-.1)engine.nextTime=now+.05
 while(engine.nextTime<now+ahead){
   if(engine.songStep>=engine.song.totalBars*16)compose(engine.nextTime+.16)
   engine.step()
 }
 while(queue.length&&queue[0].at<=now)show(queue.shift())
 clock()
 }catch(e){fail(e)}
}
function clock(){
 const sec=Math.max(0,Math.floor(ctx.currentTime-current.at))
 $('elapsed').textContent=[Math.floor(sec/60),sec%60].map(n=>String(n).padStart(2,'0')).join(':')
}
function fail(e){
 console.error(e)
 playing=false
 ctx?.suspend()
 $('status').textContent='再生エラー　'+e.message
 refresh()
}
async function syncRoom(){
 if(!mix)return
 try{
   if(!config.cafeOff&&!room){
     const takes=await loadCafe(ctx)
     room??=createCafe(ctx,mix.master,takes)
   }
   room?.update(config)
   if(playing)room?.schedule(ctx.currentTime+1.4)
 }catch(err){
   config.cafeOff=true;persist();refresh()
   $('status').textContent='カフェ音の読み込み失敗　'+err.message
 }
}
$('quickCafe').onclick=$('cafeOff').onclick=()=>{
 config.cafeOff=!config.cafeOff
 if(!config.cafeOff&&!config.cafe)config.cafe=32
 persist();refresh();syncRoom()
}
async function toggle(){
 if(loading)return
 if(playing){playing=false;await ctx.suspend();refresh();return}
 loading=true;refresh()
 $('play').disabled=true
 try{
 ctx??=new AudioContext({latencyHint:'playback'})
 await deadline(ctx.resume(),15000,'オーディオの起動')
 if(!engine){
   $('status').textContent='音源を展開中…'
   bank=await loadBank(ctx,(n,phase)=>$('status').textContent=(phase||'音源を準備中')+'　'+n+' / 152')
   if(config.ensemble!=="piano")await prepareGuitar()
   mix=mixer(ctx,config)
   engine=makeEngine(ctx,bank,mix.buses)
   engine.guitarPlayer.sustain=config.sustain
   engine.guitarPlayer.tone=config.tone
   engine.pedal=config.pedal
   await engine.loadSamples()
   $('status').textContent=''
   compose(ctx.currentTime+.15)
   timer=setInterval(tick,180)
 }
 playing=true
 tick()
 syncRoom()
 }catch(e){fail(e)}
 finally{loading=false;$('play').disabled=false;refresh()}
}
function next(){
 if(!engine)return
 if(config.shuffle&&queue.length)bag.push(queue[0].style)
 const now=ctx.currentTime
 const old=mix
 old.master.gain.cancelScheduledValues(now)
 old.master.gain.setTargetAtTime(0,now,.03)
 for(let src of engine.voices)src.stop(now+.15)
 mix=mixer(ctx,config)
 engine.guitarPlayer.bus=mix.buses.guitar
 room?.route(mix.master)
 Object.assign(engine,{bassTone:mix.buses.bass,drumBus:mix.buses.drums,keysTone:mix.buses.piano,melTone:mix.buses.piano,arpTone:mix.buses.piano})
 const previousBpm=config.tempo||current?.song.bpm
 queue=[];current=null
 compose(now+.17,previousBpm)
 clock();tick()
}
$('shuffle').onclick=()=>{
 if(config.shuffle){
   config.style=current?.style??config.style
   config.shuffle=false
   if(queue.length)next()
 }else{
   bag=[]
   lastStyle=current?.style??null
   config.shuffle=true
   config.tempo=0
   next()
   if(!playing&&!loading)toggle()
 }
 persist();refresh()
}
labels.forEach((label,i)=>{
 const b=document.createElement('button')
 b.dataset.style=i;b.textContent=label
 b.onclick=()=>{if(!config.shuffle&&config.style===i)return;config.shuffle=false;config.style=i;config.tempo=0;persist();next();refresh()}
 $('genres').append(b)
})
for(const [id,name] of [['piano','グランドピアノ'],['guitar','ジャズギター'],['bass','ウッドベース'],['drums','ドラム']]){
 $('channels').insertAdjacentHTML('beforeend','<div class="strip"><button id="'+id+'Off" aria-label="'+name+'のオン・オフ"><i></i>'+name+'</button><input aria-label="'+name+'の音量" id="'+id+'" type="range" min="0" max="100"><output id="'+id+'Val"></output></div>')
 $(id+'Off').onclick=()=>{config[id+'Off']=!config[id+'Off'];mix?.update();persist();refresh()}
}
function setRate(){
 if(engine&&!(config.shuffle&&queue.length))engine.baseStepDur=15/(config.tempo||engine.song.bpm)
}
document.querySelectorAll('input').forEach(el=>el.oninput=()=>{
 config[el.id]=+el.value
 if(el.id==='cafe'){config.cafeOff=config.cafe===0;syncRoom()}
 else if(el.id==='pedal'){if(engine)engine.pedal=config.pedal}
 else if(el.id==='sustain'){if(engine)engine.guitarPlayer.sustain=config.sustain}
 else if(el.id==='tempo')setRate()
 else mix?.update()
 persist();refresh()
})
$('auto').onclick=()=>{config.tempo=0;setRate();persist();refresh()}
$('play').onclick=toggle
$('next').onclick=next
$('export').onclick=async()=>{
 const el=$('export'),s=current.song
 el.dataset.busy='1';el.disabled=true
 $('status').textContent='冒頭30秒を書き出し中…'
 try{
 const buffer=await preview(bank,{...config},s)
 const a=document.createElement('a')
 a.download=s.title+' - '+s.seedString+'.wav'
 a.href=URL.createObjectURL(wav(buffer));a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),60000)
 $('status').textContent=''
 }catch(e){$('status').textContent=e.message}
 finally{el.dataset.busy='0';refresh()}
}
document.addEventListener('visibilitychange',()=>{if(playing&&ctx.state==='interrupted')ctx.resume();tick()})
if('mediaSession'in navigator){
 for(let [k,f] of Object.entries({play:()=>!playing&&toggle(),pause:()=>playing&&toggle(),nexttrack:next}))
 try{navigator.mediaSession.setActionHandler(k,f)}catch{}
}
refresh()
if(location.protocol==='https:'&&'serviceWorker'in navigator){
 navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(console.warn)
}

