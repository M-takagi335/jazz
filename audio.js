async function loadBank(ctx,progress){
 let done=0
 const data={},roots={b:[],p:[]}
 for(let index=0;index<14;index++){
 const pack=await new Promise((resolve,reject)=>{
   window.receiveBank=value=>{script.remove();resolve(value)}
   let script=document.createElement('script')
   script.src='bank'+index+'.js'
   script.onerror=()=>reject(Error('bank'+index+'.js が見つかりません。配置を確認してください'))
   document.head.append(script)
 })
 delete window.receiveBank
 const list=Object.keys(pack)
 async function decode(){
   while(list.length){
     const f=list.pop(),type=f[0],id=f.split('.')[0]
     try{
       const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(pack[f]):Uint8Array.from(atob(pack[f]),c=>c.charCodeAt(0))
       delete pack[f]
       const raw=await ctx.decodeAudioData(bytes.buffer)
       const a=raw.getChannelData(0),rate=raw.sampleRate
       let peak=0,start=0
       
       // Calibrate both channels. A soft left mic must never overdrive the right.
       let energy=0
       for(let c=0;c<raw.numberOfChannels;c++){
         const channel=raw.getChannelData(c)
         for(let j=0;j<channel.length;j++){
           peak=Math.max(peak,Math.abs(channel[j]))
           if(j<rate*.4)energy+=channel[j]*channel[j]
         }
       }
       const rms=Math.sqrt(energy/(raw.numberOfChannels*rate*.4))
       if(!peak)throw Error('無音')
       while(Math.abs(a[start])<peak*.008&&start<rate*.18)start++
       start=Math.max(0,start-Math.round(rate*.004))
       const size=Math.min(a.length-start,rate*(type==='p'?7.5:4))
       const b=ctx.createBuffer(raw.numberOfChannels,size,rate)
       for(let c=0;c<b.numberOfChannels;c++){
         const x=b.getChannelData(c)
         x.set(raw.getChannelData(c).subarray(start,start+size))
         for(let j=0;j<Math.min(size,rate*.08);j++)x[size-1-j]*=j/(rate*.08)
         for(let j=0;j<30;j++)x[j]*=j/30
       }
       b.trim=type==='p'?Math.min(.59/peak,.103/rms):
         type==='b'?Math.min(.55/peak,.125/rms):.38/peak
       b.rms=rms; b.peak=peak; data[id]=b
       if(type!=='d'){
         let n=+id.slice(1).split('-')[0]
         if(!roots[type].includes(n))roots[type].push(n)
       }
       progress(++done)
     }catch(err){throw Error(f+' の読み込み失敗 '+err.message)}
   }
 }
 await Promise.all(Array.from({length:4},decode))
 }
 if(done!==152)throw Error("音源パックが不完全です")
 for(let a of Object.values(roots))a.sort((x,y)=>x-y)

 // A shared reference for each key keeps the natural energy of soft and
 // bright takes. Limit outliers without matching each attack to a fixed peak.
 const velocities=[2,4,7,10,13]
 for(const root of roots.p){
   const row=velocities.map(v=>data['p'+root+'-'+v])
   const ref=row[2]
   for(const b of row){
     const ratio=Math.max(.08,b.rms/ref.rms)
     const delta=Math.max(.57,Math.min(1.34,ratio**.5))
     b.trim=Math.min(.76/b.peak,.107*delta/b.rms)
   }
 }
 return {ready:Promise.resolve(),isReady:()=>true,trimFor:()=>1,
 bytes:Object.values(data).reduce((s,b)=>s+b.length*b.numberOfChannels*4,0),
 drum:n=>data[n],drumVariant:n=>({buffer:data[n]}),
 pickChain(chain,midi){
   const bass=chain.includes('ubass'),k=bass?'b':'p'
   const root=roots[k].reduce((a,b)=>Math.abs(a-midi)<=Math.abs(b-midi)?a:b)
   const get=i=>data[k+root+'-'+i]
   if(bass)return {root,name:'ubass',buffer:get(1),takes:[get(1),get(2)]}
   return {root,name:'pianoNatural',buffer:get(7),layers:velocities.map((v,i)=>({min:.05+i*.17,max:.22+i*.17,buffer:get(v)}))}
 }}
}
function mixer(ctx,settings){
 const master=ctx.createGain(),limit=ctx.createWaveShaper(),curve=new Float32Array(8193)
 for(let i=0;i<curve.length;i++){
   const x=i/4096-1,a=Math.abs(x)
   curve[i]=Math.sign(x)*(a<.78?a:.78+.16*Math.tanh((a-.78)/.16))
 }
 limit.curve=curve
 master.connect(limit).connect(ctx.destination)
 const buses={}
 for(let k of ['piano','bass','drums']){
   buses[k]=ctx.createGain()
   buses[k].connect(master)
 }
 // Very quiet, finite room reflections. No feedback or generated noise.
 for(const [ms,pan,amp] of [[17,-.63,.056],[27,.71,.046],[41,-.25,.033],[62,.31,.022]]){
   const delay=ctx.createDelay(.1),side=ctx.createStereoPanner(),level=ctx.createGain(),tone=ctx.createBiquadFilter()
   delay.delayTime.value=ms/1000;side.pan.value=pan;level.gain.value=amp
   tone.frequency.value=4800;tone.Q.value=.25
   buses.piano.connect(delay).connect(tone).connect(side).connect(level).connect(master)
 }
 function update(first=false){
   for(const [key,node] of Object.entries({...buses,master})){
     const value=settings[key+'Off']?0:settings[key]/100*(key==='master'?2.05:1)
     if(first)node.gain.value=value
     else node.gain.setTargetAtTime(value,ctx.currentTime,.025)
   }
 }
 update(true)
 return {buses,master,update}
}
async function preview(bank,settings,seed,seconds=30){
 const ctx=new OfflineAudioContext(2,44100*seconds,44100)
 const mix=mixer(ctx,settings),e=makeEngine(ctx,bank,mix.buses)
 if(typeof seed==='object')e._applySong(structuredClone(seed),.08);else e._newSong(seed,String(settings.style),.08)
 e.pedal=settings.pedal??70
 e.baseStepDur=15/(settings.tempo||e.song.bpm)
 while(e.nextTime<seconds&&e.songStep<e.song.totalBars*16)e.step()
 if(settings.cafe && !settings.cafeOff){
   const room=createCafe(ctx,mix.master,await loadCafe(ctx))
   room.update(settings)
   room.schedule(seconds)
 }
 const g=mix.master.gain
 g.setValueAtTime(g.value,seconds-1.3)
 g.linearRampToValueAtTime(0,seconds-.02)
 return ctx.startRendering()
}
function wav(buffer){
 const n=buffer.length,bytes=new ArrayBuffer(44+n*4),v=new DataView(bytes)
 function str(p,s){for(let i=0;i<s.length;i++)v.setUint8(p+i,s.charCodeAt(i))}
 str(0,'RIFF');v.setUint32(4,36+n*4,true);str(8,'WAVEfmt ')
 v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,2,true)
 v.setUint32(24,44100,true);v.setUint32(28,176400,true);v.setUint16(32,4,true);v.setUint16(34,16,true)
 str(36,'data');v.setUint32(40,n*4,true)
 for(let c=0;c<2;c++){
   const a=buffer.getChannelData(c)
   for(let i=0;i<n;i++)v.setInt16(44+4*i+2*c,Math.round(a[i]*32767),true)
 }
 return new Blob([bytes],{type:'audio/wav'})
}


