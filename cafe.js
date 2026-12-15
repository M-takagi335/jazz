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
   if(!rms||(!i&&buffer.duration<19))throw Error('カフェ録音のデータが不完全です')
   // Expand pauses in the conversation, linking the two channels.
   // No continuous room recording is mixed in.
   if(i===0){
     const channels=Array.from({length:buffer.numberOfChannels},(_,c)=>buffer.getChannelData(c))
     const hop=Math.round(buffer.sampleRate*.025)
     let gain=0
     for(let j=0;j<buffer.length;j+=hop){
       const end=Math.min(buffer.length,j+hop)
       let square=0
       for(const ch of channels)for(let k=j;k<end;k++)square+=ch[k]*ch[k]
       const ratio=Math.sqrt(square/((end-j)*channels.length))/rms
       const target=Math.min(1,Math.pow(ratio/.79,2.6))
       const next=target>gain?target:gain*.76+target*.24
       for(const ch of channels)for(let k=j;k<end;k++)ch[k]*=gain+(next-gain)*(k-j)/(end-j)
       gain=next
     }
   }
   return {buffer,trim:!i?.052/rms:Math.min(.19/peak,.028/rms)}
 })).catch(e=>{cafeBank=null;throw e})
}
function createCafe(ctx,dest,takes){
 const pick=(lo,hi)=>lo+Math.random()*(hi-lo)
 const active=new Set(),bus=ctx.createGain(),high=ctx.createBiquadFilter(),low=ctx.createBiquadFilter()
 high.type='highpass';high.frequency.value=145;high.Q.value=.35
 low.frequency.value=5600;low.Q.value=.4
 bus.gain.value=0
 bus.connect(high).connect(low).connect(dest)
 // Each pair is an offset and duration in the source recording.
 const voices=[[0,2.15],[2.72,2.95],[8.33,3.4],[13.18,2.3],[15.97,3.35]]
 const dishes=[[1,.15,2.26],[1,2.44,1.86],[1,4.39,1.81],
               [2,1.08,1.65],[2,3.37,1.46],[2,5.84,1.59],[3,0,takes[3].buffer.duration]]
 let voiceAt=0,dishAt=0,enabled=false,voiceBag=[],dishBag=[]
 function draw(bag,choices){
   if(!bag.length)bag.push(...choices)
   return bag.splice(Math.floor(Math.random()*bag.length),1)[0]
 }
 function play(i,at,offset,span,pan){
   const {buffer,trim}=takes[i],s=ctx.createBufferSource(),g=ctx.createGain(),p=ctx.createStereoPanner()
   s.buffer=buffer
   p.pan.value=pan
   const rate=i?pick(.975,1.025):1
   s.playbackRate.value=rate
   const end=at+span/rate,fade=i?.035:.19
   const level=trim*pick(.78,1.04)
   g.gain.setValueAtTime(0,at)
   g.gain.linearRampToValueAtTime(level,at+fade)
   g.gain.setValueAtTime(level,end-(i?.12:.29))
   g.gain.linearRampToValueAtTime(0,end)
   s.connect(g).connect(p).connect(bus)
   active.add(s)
   s.onended=()=>{active.delete(s);s.disconnect();g.disconnect();p.disconnect()}
   s.start(at,offset);s.stop(end)
   return end
 }
 function schedule(until){
   if(!enabled)return
   const now=ctx.currentTime
   voiceAt=Math.max(now,voiceAt);dishAt=Math.max(now,dishAt)
   while(voiceAt<until){
     const [offset,span]=draw(voiceBag,voices)
     voiceAt=play(0,voiceAt,offset,span,pick(-.4,.4))+pick(1.6,4.2)
   }
   while(dishAt<until){
     const [id,offset,span]=draw(dishBag,dishes)
     dishAt=play(id,dishAt,offset,span,pick(-.55,.55))+pick(4,9)
   }
 }
 function update(settings){
   const now=ctx.currentTime,on=!settings.cafeOff&&settings.cafe>0
   if(on&&!enabled){voiceAt=now+.07;dishAt=now+pick(2.3,3.2);dishBag=dishes.slice(0,6)}
   bus.gain.setTargetAtTime(on?settings.cafe/100:0,now,on?.15:.04)
   if(!on&&enabled)for(const s of active)s.stop(now+.24)
   enabled=on
 }
 return {update,schedule,active,route(to){low.disconnect();low.connect(to)}}
}
