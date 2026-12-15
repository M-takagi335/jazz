// CC0 field recordings listed in licenses.html. Decode only when requested.
let cafeBank
function loadCafe(ctx){
 if(typeof roomTakes==='undefined')throw Error('ambience.js が見つかりません')
 return cafeBank??=Promise.all(roomTakes.map(async (encoded,i)=>{
   const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(encoded):Uint8Array.from(atob(encoded),x=>x.charCodeAt(0))
   const buffer=await ctx.decodeAudioData(bytes.buffer)
   let peak=0,sum=0
   for(let c=0;c<buffer.numberOfChannels;c++){
     const channel=buffer.getChannelData(c)
     for(let x of channel){peak=Math.max(peak,Math.abs(x));sum+=x*x}
   }
   const rms=Math.sqrt(sum/(buffer.numberOfChannels*buffer.length))
   if(!rms||(!i&&buffer.duration<30))throw Error('カフェ録音のデータが不完全です')
   return {buffer,trim:i?.105/peak:.029/rms}
 })).catch(e=>{cafeBank=null;throw e})
}
function createCafe(ctx,dest,takes){
 const pick=(lo,hi)=>lo+Math.random()*(hi-lo)
 const active=new Set(),bus=ctx.createGain(),high=ctx.createBiquadFilter(),low=ctx.createBiquadFilter()
 high.type='highpass';high.frequency.value=145;high.Q.value=.35
 low.frequency.value=4800;low.Q.value=.4
 bus.gain.value=0
 bus.connect(high).connect(low).connect(dest)
 let bed=0,clink=0,last=-1,enabled=false,offset=-30
 function play(i,at,pan,level){
   const {buffer,trim}=takes[i],s=ctx.createBufferSource(),g=ctx.createGain(),p=ctx.createStereoPanner()
   s.buffer=buffer
   p.pan.value=pan
   const rate=i?pick(.955,1.045):1
   s.playbackRate.value=rate
   const span=i?buffer.duration/rate:pick(11,21)
   if(!i){
     let start=pick(0,buffer.duration-span-.01)
     if(Math.abs(start-offset)<9)start=(start+17)%(buffer.duration-span-.01)
     offset=start
   }
   const end=at+span,fade=i?.003:2.2
   g.gain.setValueAtTime(0,at)
   g.gain.linearRampToValueAtTime(trim*level,at+fade)
   g.gain.setValueAtTime(trim*level,end-(i?.04:fade))
   g.gain.linearRampToValueAtTime(0,end)
   s.connect(g).connect(p).connect(bus)
   active.add(s)
   s.onended=()=>{active.delete(s);s.disconnect();g.disconnect();p.disconnect()}
   s.start(at,i?0:offset);s.stop(end)
   return end
 }
 function schedule(until){
   if(!enabled)return
   const now=ctx.currentTime
   bed=Math.max(now,bed);clink=Math.max(now,clink)
   while(bed<until)bed=play(0,bed,pick(-.2,.2),pick(.72,1.12))-2.2
   while(clink<until){
     const i=last<0?1+Math.floor(Math.random()*3):1+(last+Math.floor(Math.random()*2))%3
     last=i
     clink=play(i,clink,pick(-.62,.62),pick(.48,.92))+pick(5,16)
   }
 }
 function update(settings){
   const now=ctx.currentTime,on=!settings.cafeOff&&settings.cafe>0
   if(on&&!enabled){bed=now+.03;clink=now+pick(2.6,6.3)}
   bus.gain.setTargetAtTime(on?settings.cafe/100:0,now,on?.15:.04)
   if(!on&&enabled)for(const s of active)s.stop(now+.24)
   enabled=on
 }
 return {update,schedule,active,route(to){low.disconnect();low.connect(to)}}
}
