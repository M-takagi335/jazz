function deadline(promise,ms,label){
 let timer
 return Promise.race([promise,new Promise((_,reject)=>{
   timer=setTimeout(()=>reject(Error(label+' がタイムアウトしました。再生を押して再試行してください')),ms)
 })]).finally(()=>clearTimeout(timer))
}
async function readPack(index){
 const name='bank'+index+'.js'
 if(location.protocol==='file:'){
   let script=document.createElement('script')
   try{
     return await deadline(new Promise((resolve,reject)=>{
       window.receiveBank=resolve
       script.src=name
       script.onerror=()=>reject(Error(name+' が見つかりません'))
       document.head.append(script)
     }),60000,name)
   }finally{script.remove();delete window.receiveBank}
 }
 // Parse the existing JSON payload without retaining a large compiled script.
 for(let retry=0;retry<2;retry++){
   const abort=new AbortController()
   const timer=setTimeout(()=>abort.abort(),60000)
   try{
     const response=await fetch(name,{signal:abort.signal,cache:retry?'reload':'default'})
     if(!response.ok)throw Error('HTTP '+response.status)
     const body=(await response.text()).trim()
     if(!body.startsWith('receiveBank(')||!body.endsWith(')'))throw Error('不完全な音源')
     return JSON.parse(body.slice(12,-1))
   }catch(e){if(retry)throw Error(name+' の取得失敗 '+e.message)}
   finally{clearTimeout(timer)}
 }
}
function unpack(encoded){
 if(Uint8Array.fromBase64)return Uint8Array.fromBase64(encoded)
 const str=atob(encoded),out=new Uint8Array(str.length)
 for(let i=0;i<out.length;i++)out[i]=str.charCodeAt(i)
 return out
}
async function loadBank(ctx,progress){
 let done=0,decoder,bytesHeld=0
 const data={},roots={b:[],p:[]},cache=new Map()
 const compact=navigator.maxTouchPoints>0||matchMedia('(pointer:coarse)').matches
 function retain(id,b){
   if(!compact){bytesHeld+=b.length*b.numberOfChannels*4;return b}
   const {length,sampleRate,numberOfChannels,peak,rms,trim}=b
   const scale=32767/peak
   const pcm=new Int16Array(length*numberOfChannels)
   for(let c=0;c<numberOfChannels;c++){
     const x=b.getChannelData(c)
     for(let i=0;i<length;i++)pcm[c*length+i]=Math.round(x[i]*scale)
   }
   bytesHeld+=pcm.byteLength
   return {length,sampleRate,numberOfChannels,peak,rms,trim,pcm,scale}
 }
 function getAudio(id){
   const entry=data[id]
   if(!compact)return entry
   if(cache.has(id))return cache.get(id)
   const {length,sampleRate,numberOfChannels,pcm,scale,trim}=entry
   const buffer=ctx.createBuffer(numberOfChannels,length,sampleRate)
   for(let c=0;c<numberOfChannels;c++){
     const x=buffer.getChannelData(c)
     for(let i=0;i<length;i++)x[i]=pcm[c*length+i]/scale
   }
   buffer.trim=trim
   if(cache.size>=14)cache.delete(cache.keys().next().value)
   cache.set(id,buffer)
   return buffer
 }
 async function decodeFile(bytes,type){
   if(type!=='p')return deadline(ctx.decodeAudioData(bytes.buffer),15000,'WAV')
   if(!decoder){
     if(!window['flac-decoder']?.FLACDecoder)throw Error('FLACデコーダーを読み込めません。ページを再読み込みしてください')
     decoder=new window['flac-decoder'].FLACDecoder()
     await deadline(decoder.ready,12000,'FLAC初期化')
   }
   const file=await deadline(decoder.decodeFile(bytes),15000,'FLAC')
   if(!file.samplesDecoded||file.errors?.length)throw Error('FLACデータが不完全です')
   return {numberOfChannels:file.channelData.length,sampleRate:file.sampleRate,getChannelData:c=>file.channelData[c]}
 }
 try{
 for(let index=0;index<14;index++){
 progress(done,'音源を取得中（'+(index+1)+'/14）')
 const pack=await readPack(index)
 const list=Object.keys(pack)
 async function decode(){
   while(list.length){
     const f=list.pop(),type=f[0],id=f.split('.')[0]
     try{
       const bytes=unpack(pack[f])
       delete pack[f]
       const raw=await decodeFile(bytes,type)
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
       b.rms=rms; b.peak=peak; data[id]=retain(id,b)
       if(type!=='d'){
         let n=+id.slice(1).split('-')[0]
         if(!roots[type].includes(n))roots[type].push(n)
       }
       progress(++done)
       if(done%3===0)await new Promise(r=>setTimeout(r,0))
     }catch(err){throw Error(f+' の読み込み失敗 '+err.message)}
   }
 }
 await decode()
 }
 }finally{decoder?.free()}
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
 bytes:bytesHeld,compact,
 drum:n=>data[n]?getAudio(n):null,drumVariant:n=>({buffer:getAudio(n)}),
 pickChain(chain,midi){
   const bass=chain.includes('ubass'),k=bass?'b':'p'
   const root=roots[k].reduce((a,b)=>Math.abs(a-midi)<=Math.abs(b-midi)?a:b)
   const get=i=>getAudio(k+root+'-'+i)
   if(bass)return {root,name:'ubass',buffer:get(1),takes:[get(1),get(2)]}
   return {root,name:'pianoNatural',get buffer(){return get(7)},layers:velocities.map((v,i)=>({min:.05+i*.17,max:.22+i*.17,get buffer(){return get(v)}}))}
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
 for(let k of ['piano','guitar','bass','drums']){
   buses[k]=ctx.createGain()
   buses[k].connect(master)
 }
 // Very quiet, finite room reflections. No feedback or generated noise.
 for(const [ms,pan,amp] of [[17,-.63,.056],[27,.71,.046],[41,-.25,.033],[62,.31,.022]]){
   const delay=ctx.createDelay(.1),side=ctx.createStereoPanner(),level=ctx.createGain(),tone=ctx.createBiquadFilter()
   delay.delayTime.value=ms/1000;side.pan.value=pan;level.gain.value=amp
   tone.frequency.value=4800;tone.Q.value=.25
   buses.guitar.connect(delay)
   buses.piano.connect(delay).connect(tone).connect(side).connect(level).connect(master)
 }
 function update(first=false){
   for(const [key,node] of Object.entries({...buses,master})){
     const value=settings[key+'Off']?0:(settings[key]??85)/100*(key==='master'?2.05:1)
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
 e.guitarPlayer.tone=settings.tone??"club"
 e.guitarPlayer.sustain=settings.sustain??65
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


