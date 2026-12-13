const RELEASE="2.3.1";
const CACHE="multiply-quest-"+RELEASE+"-"+new URL(self.registration.scope).pathname;
const ASSETS=["./","./index.html","./app.js","./ui.mjs","./art.mjs","./strings.mjs","./quest-strings.mjs","./engine.mjs","./daily.mjs","./daily-ui.mjs","./daily-runtime.mjs","./daily.css","./challenge.mjs","./challenge-ui.mjs","./challenge.css","./world.mjs","./world-ui.mjs","./learning-motion.mjs","./world.css","./styles.css","./quest.css","./adventure.mjs","./village.mjs","./strategies.mjs","./parent-ui.mjs","./sync.mjs","./cloud-config.json","./icon.svg","./manifest.webmanifest","./apple-touch-icon-180.png","./icon-192.png","./icon-512.png"];
self.addEventListener("install",event=>event.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS.map(url=>new Request(url,{cache:"reload"}))))));
self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));
self.addEventListener("fetch",event=>{
 const url=new URL(event.request.url);if(event.request.method!=="GET"||url.origin!==self.location.origin)return;
 const asset=ASSETS.some(p=>new URL(p,self.registration.scope).href===url.href);
 const appEntry=url.pathname===new URL(self.registration.scope).pathname||url.pathname===new URL("./index.html",self.registration.scope).pathname;
 if(!asset&&!(event.request.mode==="navigate"&&appEntry))return;
 event.respondWith(caches.open(CACHE).then(async c=>{const hit=await c.match(event.request);if(hit)return hit;if(event.request.mode==="navigate"){const page=await c.match("./index.html");if(page)return page;}return fetch(event.request);}));
});
self.addEventListener("message",event=>{
 if(event.data==="ACTIVATE_UPDATE")event.waitUntil(self.skipWaiting());
 if(event.data==="STATUS")event.waitUntil(caches.open(CACHE).then(async c=>{const ready=(await Promise.all(ASSETS.map(url=>c.match(new URL(url,self.registration.scope))))).every(Boolean);event.source?.postMessage({type:ready?"OFFLINE_READY":"OFFLINE_NOT_READY",release:RELEASE});}));
});
