// Höfner Club and Gretsch Anniversary, Black and Green Guitars (CC0).
async function loadGuitar(ctx,bank,report,tone='club'){
 if(bank[tone])return
 const club=tone==='club',total=club?116:85
 const decoder=new window['flac-decoder'].FLACDecoder(),takes={}
 let count=0
 try{
   await deadline(decoder.ready,12000,'FLAC初期化')
   for(let i=club?19:14;i<=(club?22:18);i++){
     const pack=await readPack(i)
     for(const [key,value] of Object.entries(pack)){
       const file=await deadline(decoder.decodeFile(unpack(value)),15000,key)
       const x=file.channelData[0],len=Math.min(13230,x.length)
       let energy=0,peak=0
       for(let j=0;j<len;j++)energy+=x[j]*x[j]
       if(!(energy>0)||file.errors?.length)throw Error('録音の破損 '+key)
       const buffer=ctx.createBuffer(1,x.length,file.sampleRate)
       buffer.copyToChannel(x,0)
       for(const sample of x)peak=Math.max(peak,Math.abs(sample))
       const rmsTrim=.058/Math.sqrt(energy/len)
       takes[key]={buffer,trim:club&&key.startsWith("f")?Math.min(rmsTrim,.34/peak):rmsTrim}
       report(++count,total)
     }
   }
   if(count!==total)throw Error('ギター音源が不足しています')
   bank[tone]=takes
 }finally{decoder.free()}
}
class GuitarPlayer{
 constructor(engine,bus){
   this.e=engine
   this.bus=bus
   this.sustain=65
   this.tone='club'
   this.repeats=new Uint8Array(90)
 }
 plays(part){
   const {song,cur,songStep}=this.e
   if(!song.ensemble||song.ensemble==='piano')return false
   if(song!==this.song){
     this.song=song
     this.last=null
     this.strum=-Infinity
   }
   if(song.ensemble!=='quartet')return true
   const kind=cur.sec.kind,bar=Math.floor((songStep-1)/16)
   const front=['a','a2','outro'].includes(kind)||['b','solo'].includes(kind)&&Math.floor((bar-cur.sec.start)/4)%2===1
   return part==='lead'?front:!front
 }
 pick(n,t,d,v,part){
   const e=this.e,ac=e.ctx,lead=part==='lead'
   while(n>84)n-=12
   while(n<40)n+=12
   const club=this.tone==='club'
   if(club&&n>82)n-=12
   let root=40+3*Math.round((n-40)/3)
   const close=lead&&this.last&&t>this.last.t&&t-this.last.t<.32&&n>this.last.n&&n-this.last.n<=3
   const short=d<.23&&!lead
   let layer=close?'hammer':short?'stac':v<.32?'p':v<.62?'mf':'f'
   if(club){
     const alternate=this.repeats[n]++%2
     if(v<.22&&!alternate)layer='p'
     else if(v>.79&&!alternate)layer='f'
     else{root=n;layer=alternate?'alt':'mf'}
   }
   const {buffer,trim}=e.samples[this.tone][layer+root]
   const src=e._voice(ac.createBufferSource()),g=ac.createGain(),lp=ac.createBiquadFilter()
   src.buffer=buffer
   const rate=2**((n-root)/12)
   src.playbackRate.value=rate
   const depth=this.sustain/100
   const end=t+Math.min(buffer.duration/rate-.008,Math.max(.105,d)+ (short?.11:.21+depth*.88))
   const hold=Math.min(end-.065,t+d*(.74+.4*depth))
   const level=trim*Math.max(.04,Math.min(.98,v))*(lead?1.12:.88)
   lp.frequency.value=club?1450+Math.min(v,1)*1580:2200+v*3000
   lp.Q.value=club?-.9:.24
   g.gain.setValueAtTime(0,t).linearRampToValueAtTime(level,t+.003)
     .setValueAtTime(level,Math.max(t+.004,hold)).exponentialRampToValueAtTime(level*.13,hold+(end-hold)*.66).linearRampToValueAtTime(0,end)
   if(lead){
     if(this.last&&this.last.end>t+.045&&this.last.t+.01<t){
       const a=this.last.g.gain
       a.cancelAndHoldAtTime(t)
       a.linearRampToValueAtTime(0,t+.044)
     }
     this.last={n,t,end,g}
   }
   src.connect(lp).connect(g).connect(this.bus)
   src.start(t);src.stop(end)
 }
 melody(n,t,d,v){
   const e=this.e
   while(n>81)n-=12
   while(n<56)n+=12
   this.pick(n,t,d+.045,v,'lead')
   if(n>=65&&d>.36&&v>.52&&e.cur.sec.kind==='a2')this.pick(n-12,t+.012,d,v*.54,'octave')
 }
 chord(t,d,v){
   if(t-this.strum<.105)return
   this.strum=t
   const e=this.e,{rootPc,chordPcs}=e.cur
   const solo=e.song.ensemble==='solo'||e.song.mood.solo
   const beat=(e.songStep-1)%16
   const final=e.songStep>=(e.song.totalBars-1)*16
   const roll=solo&&beat===0&&!final
   // Place guide tones on adjacent strings; prefer a compact left-hand position.
   const pcs=[chordPcs[1],chordPcs[3]??chordPcs[2],chordPcs[4]??chordPcs[2]]
   let best=Infinity,notes
   for(const a of pcs)for(const b of pcs)for(const c of pcs){
     if(new Set([a,b,c]).size<3)continue
     const frets=[a,b,c].map((p,i)=>(p+72-[50,55,59][i])%12)
     const score=Math.max(...frets)-Math.min(...frets)+Math.abs(frets[1]-6)*.16
     if(score<best){best=score;notes=frets.map((f,i)=>f+[50,55,59][i])}
   }
   notes??=e.cur.voicing.slice(-3)
   const weight=e._touch('comp')*(solo?.79:.59)
   const melody=e.melodyEvents.find(x=>x.step===beat)
   if(melody&&e.song.ensemble!=='quartet')notes=notes.filter(n=>n<melody.midi-1).slice(0,2)
   notes.forEach((n,i)=>this.pick(n,t+i*(roll?.104:.013),final?d:solo?Math.max(.42,d):Math.min(d,e.song.mood.latin?.21:.72),v*weight*(i===2?1.08:.86),'comp'))
 }
}

