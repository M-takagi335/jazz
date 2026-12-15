const prefix='nocturne-'+self.registration.scope+'-'
const version=prefix+'13'
const shell=['./','index.html','style.css','audio.js','flac-decoder.min.js','ambience.js','cafe.js','music.js','session.js','jazz-song-engine.js','player.js','licenses.html','LICENSE.txt','Swirly.txt']
const banks=Array.from({length:14},(_,i)=>'bank'+i+'.js')
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(version)
 await cache.addAll(shell.map(path=>new Request(new URL(path,self.registration.scope),{cache:'reload'})))
 await self.skipWaiting()
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 await self.clients.claim()
 const cache=await caches.open(version)
 for(const key of await caches.keys()){
   if(!key.startsWith(prefix)||key===version)continue
   // Version 5 used the same recordings. Preserve them across the upgrade.
   if([prefix+'5',prefix+'6',prefix+'7',prefix+'8',prefix+'9',prefix+'10',prefix+'11',prefix+'12'].includes(key)){
     const old=await caches.open(key)
     for(const path of banks){
       const hit=await old.match(path)
       if(hit)await cache.put(path,hit).catch(()=>{})
     }
   }
   await caches.delete(key)
 }
})()))
self.addEventListener('fetch',event=>{
 const req=event.request
 if(req.method!=='GET'||!req.url.startsWith(self.registration.scope))return
 const path=req.url.slice(self.registration.scope.length).split('?')[0]||'./'
 if(!shell.includes(path)&&!banks.includes(path))return
 const cache=caches.open(version)
 if(banks.includes(path)){
   const load=cache.then(async c=>{
     const hit=req.cache==="reload"?null:await c.match(path)
     if(hit)return {res:hit}
     const res=await fetch(req)
     return {res,save:res.ok?c.put(path,res.clone()).catch(()=>{}):null}
   })
   event.respondWith(load.then(x=>x.res))
   event.waitUntil(load.then(x=>x.save))
 }else{
   const live=fetch(req,{cache:'no-cache'})
   event.waitUntil(live.then(res=>res.ok?cache.then(c=>c.put(path,res.clone())):null).catch(()=>{}))
   event.respondWith(live.catch(()=>cache.then(c=>c.match(path))))
 }
})
