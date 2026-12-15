let cafeBank
function loadCafe(ctx){
 return cafeBank??=decodeCafe(ctx).catch(err=>{cafeBank=null;throw err})
}
async function decodeCafe(ctx){
 const decoder=new window['flac-decoder'].FLACDecoder(),takes={}
 try{
   await deadline(decoder.ready,12000,'カフェ音の初期化')
   for(const [group,files] of Object.entries(roomTakes)){
     takes[group]=[]
     for(const data of files){
       const file=await deadline(decoder.decodeFile(unpack(data)),15000,group)
       const x=file.channelData[0],buffer=ctx.createBuffer(1,x.length,file.sampleRate)
       let peak=0,sum=0
       for(const y of x){peak=Math.max(peak,Math.abs(y));sum+=y*y}
       if(!sum||file.errors?.length)throw Error('カフェ音の破損 '+group)
       buffer.copyToChannel(x,0)
       const rms=Math.sqrt(sum/x.length)
       const trim=Math.min(.29/peak,({voice:.043,sara:.032,page:.024})[group]/rms)
       takes[group].push({buffer,trim})
     }
   }
   return takes
 }finally{decoder.free()}
}
function shuffled(items){
 let bag=[],last
 return ()=>{
   if(!bag.length)bag=items.slice()
   const allowed=bag.filter(x=>x!==last)
   const item=allowed[Math.floor(Math.random()*allowed.length)]??bag[0]
   bag.splice(bag.indexOf(item),1)
   return last=item
 }
}
function createCafe(ctx,dest,takes){
 const pick=(lo,hi)=>lo+Math.random()*(hi-lo)
 const active=new Set(),bus=ctx.createGain(),high=ctx.createBiquadFilter(),low=ctx.createBiquadFilter()
 high.type='highpass';high.frequency.value=105;high.Q.value=.35
 low.frequency.value=6800;low.Q.value=.4
 bus.gain.value=0
 bus.connect(high).connect(low).connect(dest)
 const channels={}
 for(const key of Object.keys(takes)){
   const node=channels[key]=ctx.createGain()
   node.gain.value=0
   node.connect(bus)
 }
 const draws=Object.fromEntries(Object.entries(takes).map(([k,list])=>[k,shuffled(list)]))
 // Two or three different dish takes between page turns.
 let dishesLeft=1+Math.floor(Math.random()*2)
 function effect(){
   if(dishesLeft>0){dishesLeft--;return 'sara'}
   dishesLeft=2+Math.floor(Math.random()*2)
   return 'page'
 }
 let voiceAt=0,effectAt=0,enabled=false
 function play(group,at){
   const {buffer,trim}=draws[group](),voice=group==='voice'
   const s=ctx.createBufferSource(),g=ctx.createGain(),p=ctx.createStereoPanner()
   s.buffer=buffer
   p.pan.value=voice?pick(-.15,.15):pick(-.53,.53)
   const span=voice?pick(9,buffer.duration):buffer.duration
   const offset=voice?pick(0,buffer.duration-span):0
   const end=at+span,fade=voice?.32:.009
   const level=trim*(voice?pick(.94,1.03):pick(.74,1.08))
   g.gain.setValueAtTime(0,at).linearRampToValueAtTime(level,at+fade)
     .setValueAtTime(level,end-(voice?fade:.09)).linearRampToValueAtTime(0,end)
   s.connect(g).connect(p).connect(channels[group])
   active.add(s)
   s.onended=()=>{active.delete(s);s.disconnect();g.disconnect();p.disconnect()}
   s.start(at,offset);s.stop(end)
   return end
 }
 function schedule(until){
   if(!enabled)return
   voiceAt=Math.max(ctx.currentTime,voiceAt)
   effectAt=Math.max(ctx.currentTime,effectAt)
   while(voiceAt<until)voiceAt=play('voice',voiceAt)-.32
   while(effectAt<until)effectAt=play(effect(),effectAt)+pick(6,15)
 }
 function update(settings){
   const now=ctx.currentTime,on=!settings.cafeOff&&settings.cafe>0
   for(const [key,node] of Object.entries(channels)){
     const gain=(settings[key]??(key==='page'?40:80))/80
     node.gain.setTargetAtTime(gain,now,.018)
   }
   if(on&&!enabled){voiceAt=now+.07;effectAt=now+pick(3,8)}
   bus.gain.setTargetAtTime(on?settings.cafe/100:0,now,on?.15:.025)
   if(!on&&enabled)for(const s of active)s.stop(now+.11)
   enabled=on
 }
 return {update,schedule,active,route(to){low.disconnect();low.connect(to)}}
}
