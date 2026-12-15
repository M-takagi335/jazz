const prefix='nocturne-'+self.registration.scope+'-'
const version=prefix+'5'
const urls=['./','index.html','style.css','audio.js','ambience.js','cafe.js','music.js','jazz-song-engine.js','player.js','licenses.html','LICENSE.txt','Swirly.txt',...Array.from({length:14},(_,i)=>'bank'+i+'.js')]
self.addEventListener('install',event=>event.waitUntil(caches.open(version).then(cache=>cache.addAll(urls))))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==version)await caches.delete(key)
 await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
 if(event.request.method==='GET'&&event.request.url.startsWith(self.registration.scope)){
  event.respondWith(caches.open(version).then(async cache=>(await cache.match(event.request,{ignoreSearch:true}))||fetch(event.request)))
 }
})
