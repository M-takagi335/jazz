// Only the live engine calls this. All timing follows the audio clock.
function animateTrio(ctx,settings){
 const motion=matchMedia('(prefers-reduced-motion: reduce)')
 const ids=['pianist','pianoHand','bassBody','pluck','drummer','brush','stick','ride']
 const nodes=ids.map(id=>document.getElementById(id))
 const pending=[],last=new Float64Array(8).fill(-10)
 let frame=0
 function strike(time,lane){
   if(!motion.matches){
     if(document.hidden&&pending.length>500)pending.splice(0,250)
     pending.push({time,lane})
   }
   if(!document.hidden&&!frame&&pending.length)frame=requestAnimationFrame(draw)
 }
 function reset(){
   pending.length=0
   last.fill(-10)
   cancelAnimationFrame(frame);frame=0
   nodes.forEach(node=>node.removeAttribute('transform'))
 }
 function draw(){
   frame=0
   if(motion.matches)return reset()
   if(document.hidden)return
   const now=ctx.currentTime
   for(let i=pending.length-1;i>=0;i--){
     const {time,lane}=pending[i]
     if(time>now)continue
     pending.splice(i,1)
     const part=lane===1?'piano':lane===3?'bass':'drums'
     if(settings[part+'Off']||!settings[part]||!settings.master)continue
     const head=lane===1?0:lane===3?2:4
     if(time-last[head]>.43)last[head]=time
     if(time-last[lane]>.08)last[lane]=time
     if(lane===5)last[7]=time
   }
   const pulse=(i,d)=>Math.sin(Math.PI*Math.sqrt(Math.min(1,(now-last[i])/d)))
   const turns=[3.6*pulse(0,.68),-6+6*pulse(1,.29),2.6*pulse(2,.63),-8*pulse(3,.26),4*pulse(4,.57),19*(1-pulse(5,.23)),15*(1-pulse(6,.24)),6*Math.sin((now-last[7])*32)*pulse(7,.48)]
   const pivots=['135 180','126 123','499 226','435 147','704 170','666 161','740 161','615 134']
   nodes.forEach((node,i)=>node.setAttribute('transform','rotate('+turns[i]+' '+pivots[i]+')'))
   if(ctx.state==='running'&&(pending.length||last.some(t=>now-t<.72)))frame=requestAnimationFrame(draw)
 }
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!frame)frame=requestAnimationFrame(draw)})
 ctx.addEventListener('statechange',()=>{if(ctx.state==='running'&&!frame)frame=requestAnimationFrame(draw)})
 return {strike,reset}
}
