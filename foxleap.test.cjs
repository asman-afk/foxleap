'use strict';
// Load the same self-contained game modules that GitHub Pages serves.
// Node.js 24+, no browser, outgoing connections or third-party packages needed.
const {readFileSync}=require('node:fs');
const {compileFunction}=require('node:vm');
const html=readFileSync(require('node:path').join(__dirname,'index.html'),'utf8');
const modules=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
function gameModule(name) {
 const src=modules.find(body=>body.includes('const '+name+'='));
 if(!src)throw new Error('Missing game module '+name);
 const mod={exports:{}};
 compileFunction(src,['module'],{filename:name+'.js'})(mod);
 return mod.exports;
}

const test=require('node:test');
const assert=require('node:assert/strict');
const L=gameModule('Leap');
const {Game,rng,power}=L;
function elapsed(g,d,fps=60){
 while(d>1e-9){const dt=Math.min(1/fps,d);g.tick(dt);d-=dt}
}
function perfect(g,fps){
 let secs=0;
 for(let i=0;i<=240;i++){
   const time=i/200;
   const f=L.trajectory(g.from,g.to,power(time,g.n));
   const r=L.landing(f,g.to,g.wait+time);
   if(r.error<=4){secs=time;break}
 }
 assert.ok(secs,'No center route on jump '+(g.n+1)+' of '+g.seed);
 assert.equal(g.press(),true);elapsed(g,secs,fps);
 const aim=g.aim();assert.equal(aim.result.perfect,true);g.release();elapsed(g,1.55,fps);
 assert.equal(g.state,'idle');assert.equal(g.from.x,aim.result.mid);
}
test('First level with a short tap fails, can’t jump twice, and cannot gain stars after falling',()=>{
 const g=new Game(1);assert.equal(g.release(),false);g.press();assert.equal(g.press(),false);g.tick(.01);g.release();assert.equal(g.press(),false);elapsed(g,3);
 assert.deepEqual([g.n,g.stars,g.state],[0,0,'over']);assert.equal(g.press(),false);assert.equal(g.release(),false)
});
test('Charge oscillates and interruption resets it',()=>{
 const g=new Game(44);g.press();elapsed(g,1.22);assert.equal(g.q,1);elapsed(g,.66);assert.ok(g.q<.8);
 g.cancel();assert.equal(g.state,'idle');g.press();assert.equal(g.q,0);g.cancel();assert.equal(g.release(),false)
});
test('Friendly timing window, short and long misses, and normal landings',()=>{
 for(let [sec,expected,stars] of [[.03,-1,0],[.50,0,1],[.66,0,2],[1.17,1,0]]){
  const g=new Game(2);g.press();elapsed(g,sec);g.release();elapsed(g,2);assert.equal(g.edge,expected);assert.equal(g.stars,stars);
 }
});
test('A perfect streak has the advertised star amounts and feedback order',()=>{
 const events=[],g=new Game(1,'daily',0,e=>events.push(e));for(let i=0;i<6;i++)perfect(g,60);
 assert.equal(g.stars,18);assert.equal(g.perfects,6);assert.equal(g.n,6);
 assert.deepEqual(events.filter(x=>x!=='jump'&&x!=='ready'),['perfect','perfect','bonus','perfect','perfect','bonus']);
});
test('Every jump is reachable over 10,000 simulated landings with moving islands',()=>{
 for(let s=1;s<=100;s++){
  const g=new Game(Math.imul(s,67159));const random=rng(s);
  for(let i=0;i<100;i++){
    elapsed(g,random()*2,30);perfect(g,[30,60,90,120][i%4]);assert.ok(g.platforms.length<=7);
  }
  assert.equal(g.n,100);assert.equal(g.stars,299);
 }
});
test('Landing predictions match displacements across frame rates',()=>{
 const runs=[24,30,60,90,120,144].map(fps=>{
   const g=new Game(54321);g.press();elapsed(g,.666,fps);const aim=g.aim();
   const end=L.at(aim,aim.time);assert.ok(Math.abs(end.y-g.to.y)<1e-8);
   g.release();elapsed(g,1.8,fps);return [g.n,g.stars,g.cam,g.x,g.y];
 });
 for(let x of runs)assert.deepEqual(x,runs[0]);
});
test('Route codes round-trip, uppercase is accepted, malformed inputs are rejected',()=>{
 for(let seed of [1,456,0xffffffff])for(let goal of [0,1,1234,999999]){
  const key=L.linkTag(seed,goal);assert.deepEqual(L.parseDuel(key.toUpperCase()),{seed,goal});
 }
 for(let key of ['','#1-2-3','#f1--4','#f1-0-3','#f1-20-zzzzz','#f1-zzzzzzz-2','#f1-1-2!'])assert.equal(L.parseDuel(key),null);
});
test('Day flips at midnight UTC. The same code yields the same initial route.',()=>{
 const a=L.dayStamp(new Date('2026-12-17T00:00:00Z')),b=L.dayStamp(new Date('2026-12-17T23:59:59Z')),c=L.dayStamp(new Date('2026-12-18T00:00:00Z'));
 assert.equal(a,b);assert.equal(a+1,c);const seed=L.daySeed(a);assert.notEqual(seed,L.daySeed(c));
 const g=new Game(seed,'daily'),duel=new Game(L.parseDuel(L.linkTag(seed,5)).seed,'duel');
 for(let i=0;i<27;i++){
  assert.deepEqual(g.to,duel.to);perfect(g,60);perfect(duel,60)
 }
});
test('Even the narrowest moving targets have a perfect landing on a 30 Hz hold grid',()=>{
 for(let s=0;s<70;s++){
   const g=new Game(74534+s),random=rng(s);
   for(let n=0;n<60;n++){
     elapsed(g,random()*2,30);g.press();
     let max=0,consecutive=0;
     for(let i=0;i<36;i++){
       const time=i/30;
       const f=L.trajectory(g.from,g.to,power(time,g.n));
       const a=L.landing(f,g.to,g.wait+time);
       consecutive=a.hit?consecutive+1:0;max=Math.max(max,consecutive);
     }
     assert.ok(max>=4,'expected at least 4 consecutive safe frames');
     for(let i=0;i<38;i++){
       if(g.aim().result.perfect)break;
       g.tick(1/30);
     }
     assert.ok(g.aim().result.perfect);g.release();elapsed(g,1.55,30);assert.equal(g.n,n+1);
   }
 }
});
test('A feather saves exactly one fall, keeping progress and clearing the streak',()=>{
 for(const mode of ['free','daily','duel']){
   const g=new Game(14,mode);
   perfect(g,60);perfect(g,60);assert.equal(g.feather,false);perfect(g,60);
   assert.equal(g.feather,true);
   g.press();g.release();elapsed(g,2);
   assert.deepEqual([g.n,g.stars,g.feather,g.revives,g.streak,g.state],[3,9,false,1,0,'idle']);
   assert.deepEqual([g.x,g.y],[g.from.x,g.from.y]);
   g.press();g.release();elapsed(g,2);
   assert.deepEqual([g.state,g.stars,g.revives],['over',9,1]);
 }
});
test('Races return players after falls, with no extra stars or feather charges',()=>{
 const g=new Game(238,'race',12);
 for(let i=0;i<12;i++){
   g.press();g.release();elapsed(g,2);
   assert.equal(g.revives,i+1);assert.equal(g.state,'idle');
   perfect(g,60);assert.equal(g.n,i+1);assert.equal(g.feather,false);
 }
 assert.equal(g.stars,24);
});


global.FoxNet=gameModule('FoxNet');
const {Match,measure,valid,LEN,LIMIT,clean}=gameModule('FoxLobby');

const flush=()=>new Promise(r=>setImmediate(r));
function hub(t){
 const open=new Set();
 class Channel{
  constructor(key,deliver,state){this.key=key;this.deliver=deliver;this.state=state;open.add(this);queueMicrotask(()=>state('open'))}
  async send(data){for(let ch of open)if(ch!==this&&ch.key===this.key)queueMicrotask(()=>ch.deliver(structuredClone(data)));return true}
  close(){open.delete(this)}
 }
 return function player(invite,name='Лиса',skin=29){
  const log=[];
  const match=new Match({name,skin,invite,change:(what,m,why)=>log.push(why||what),Pipe:Channel});
  t.after(()=>match.close(false));match.log=log;return match;
 }
}
test('Invite links round-trip and malformed links do not join',()=>{
 const r={key:FoxNet.makeId(16),owner:FoxNet.makeId()},hash=FoxNet.tag(r);
 assert.deepEqual(FoxNet.parse(hash),r);
 for(let s of [hash+'-',hash.slice(0,-1),'#room=.', '#f1-2-0','',hash.replace('.','!')])assert.equal(FoxNet.parse(s),null);
 assert.equal(clean(' <Лис🎉> '),'Лис');assert.equal(clean('1234567890123'),'123456789012');
});
test('Game data crosses the encrypted transport only in the right room, once',async()=>{
 const secret=FoxNet.makeId(16),kit=await FoxNet.cipher(secret),kit2=await FoxNet.cipher(secret),other=await FoxNet.cipher(FoxNet.makeId(16));
 assert.equal(kit.room,kit2.room);assert.notEqual(kit.room,other.room);assert.equal(kit.room.includes(secret),false);
 const data=['friend',1,{name:'Лис',m:measure(new Game(42))}],sealed=await kit.seal(data);
 assert.deepEqual(await kit2.open(sealed),data);assert.notEqual(sealed,await kit.seal(data));
 await assert.rejects(other.open(sealed));await assert.rejects(kit.open(sealed.slice(0,-6)));await assert.rejects(kit.open(null));
 const got=[],pipe=Object.assign(Object.create(FoxNet.Pipe.prototype),{kit:kit2,instance:'you',seen:new Map(),onPacket:d=>got.push(d)});
 await pipe.receive(sealed);await pipe.receive(sealed);await pipe.receive('garbage');assert.deepEqual(got,[data[2]]);
});
test('Four players share one seed, no fifth seat, new rounds reuse the invite',async t=>{
 const join=hub(t),h=join();await flush();assert.equal(h.canStart,false);
 const others=[join(h.room,'Пилот',1),join(h.room,'Мята',7),join(h.room,'Ниндзя',24)];await flush();
 const extra=join(h.room);await flush();assert.ok(extra.log.includes('full'));assert.ok(extra.gone);
 for(let p of [h,...others])assert.deepEqual(p.members.map(x=>x.skin),[29,1,7,24]);
 h.launch();await flush();
 const round=h.round;assert.ok(h.elapsed<0);
 for(let p of others){assert.equal(p.seed,h.seed);assert.equal(p.round,h.round);assert.equal(p.phase,'race');assert.ok(p.log.includes('start'))}
 const late=join(h.room);await flush();assert.ok(late.log.includes('running'));
 const guest=others[2];for(let p of [h,...others])p.start=performance.now()-35000;
 const g=new Game(h.seed,'race',LEN);
 for(let i=1;i<=LEN;i++){
  g.press();for(let n=0;n<80&&!g.aim().result.perfect;n++)g.tick(1/60);
  assert.ok(g.aim().result.perfect);g.release();for(let j=0;j<100;j++)g.tick(1/60);
  assert.ok(valid(measure(g)));guest.track(g,true);await flush();assert.equal(h.members[3].m[0],i);
 }
 for(let p of [h,...others]){assert.equal(p.winner,guest.me);assert.equal(p.phase,'done');assert.ok(p.log.includes('finish'))}
 h.launch();await flush();
 for(let p of [h,...others]){assert.notEqual(p.round,round);assert.equal(p.phase,'race');assert.equal(p.winner,'');assert.equal(p.own.m[0],0)}
 h.close();await flush();for(let p of others)assert.ok(p.log.includes('closed'));
});
test('Clock expiry, ties, accurate jumps and a new player after a finish',async t=>{
 const join=hub(t),h=join(),g=join(h.room);await flush();
 for(let [a,b,id] of [[[2,1],[2,1],''],[[3,0],[2,2],h.me],[[3,1],[3,2],g.me]]){
  h.launch();await flush();h.start=performance.now()-LIMIT-100;
  h.own.m.splice(0,2,...a);h.members[1].m.splice(0,2,...b);h.pulse();await flush();
  assert.equal(h.winner,id);assert.equal(g.winner,id);assert.equal(g.phase,'done')
 }
 const late=join(h.room);await flush();assert.equal(late.accepted,true);assert.ok(!late.log.includes('finish'));
 h.launch();await flush();assert.equal(late.phase,'race');assert.ok(late.log.includes('start'));
});
test('Short disconnection recovers, losing the host connection cannot cause a false win',async t=>{
 const join=hub(t),h=join(),g=join(h.room);await flush();h.launch();await flush();
 h.connection('lost');h.pulse();assert.equal(h.status,'reconnect');assert.equal(h.phase,'race');
 h.connection('open');await flush();assert.equal(h.status,'online');assert.equal(g.phase,'race');
 h.connection('lost');h.lostAt=performance.now()-22000;h.pulse();assert.ok(h.log.includes('errorNet'));assert.ok(!h.log.includes('finish'));
 g.lastHost=performance.now()-22000;g.pulse();assert.ok(g.log.includes('ended'));
});
test('A player leaving during a two-player match triggers a finish',async t=>{
 const join=hub(t),h=join(),g=join(h.room);await flush();h.launch();await flush();
 g.close();await flush();h.pulse();assert.equal(h.phase,'done');assert.equal(h.winner,h.me);assert.equal(h.canStart,false);
});
test('A different room, a wrong round, a malformed snapshot and a stale frame have no effect',async t=>{
 const join=hub(t),h=join(),guest=join(h.room),other=join();await flush();
 assert.equal(other.members.length,1);assert.equal(h.members.length,2);
 h.launch();await flush();h.start=performance.now()-25000;
 const msg={k:'peer',id:guest.me,seq:605,round:h.round,m:measure(new Game(h.seed,'race',LEN)),skin:1};
 msg.m[0]=12;h.receive({...msg,round:'old'});h.receive({...msg,seq:604});h.receive({...msg,seq:606,m:[12]});
 assert.equal(h.phase,'race');assert.equal(h.members[1].m[0],0);
});
const C=gameModule('Climate');
const approx=(a,b,tolerance=1e-7)=>assert.ok(Math.abs(a-b)<tolerance,a+' != '+b);
test('All five packed backgrounds are complete WebP images and use matching terrain palettes',()=>{
 const images=Array.from(html.matchAll(/src="data:image\/webp;base64,([^"]+)"/g),m=>Buffer.from(m[1],'base64'));
 assert.equal(images.length,5);assert.equal(C.biomes.length,5);
 for(const [i,img] of images.entries()){
  assert.equal(img.toString('ascii',0,4),'RIFF');assert.equal(img.toString('ascii',8,12),'WEBP');
  assert.equal(img.readUInt32LE(4)+8,img.length);
  const region=C.biomes[i];assert.equal(region.turf.length,8);assert.equal(region.stone.length,9);
  assert.ok(region.ru[0]&&region.en[0]);assert.ok(img.length>50000);
 }
});
test('Solo play cycles every 3 islands, all racers and daily challengers get the same order',()=>{
 for(let seed=1;seed<=27;seed++){
  const race=new Game(seed,'race',12),one=new C.Journey(1),two=new C.Journey(3);
  const visited=new Set();
  for(let n=0;n<13;n++){
   race.n=n;one.step(0,race);two.step(0,race);assert.equal(one.goal,two.goal);
   if(n<12)visited.add(one.goal);
   assert.equal(C.route(1,'free',n),(1+Math.floor(n/3))%5);
   assert.equal(C.route(3,'daily',n),C.route(3,'duel',n));
  }
  assert.equal(visited.size,5);assert.equal(one.goal,C.route(seed%5,'race',11,12));
 }
});
test('A manual choice holds until launch. The menu resumes cycling after a run',()=>{
 const j=new C.Journey(0);
 for(let n=0;n<73;n++)j.step(.25,null);
 assert.equal(j.active,1);j.choose(4);
 for(let n=0;n<120;n++)j.step(.25,null);
 assert.equal(j.active,4);
 const g=new Game(123);j.step(.02,g);assert.equal(j.base,4);
 g.n=3;for(let n=0;n<35;n++)j.step(.1,g);
 assert.equal(j.active,0);
 for(let n=0;n<90;n++)j.step(.2,null);
 assert.equal(j.active,1);
 j.reduced=true;
 for(let n=0;n<120;n++)j.step(.2,null);
 assert.equal(j.active,1);j.choose(2);
 for(let n=0;n<30;n++)j.step(.1,null);
 assert.equal(j.active,2);
});
test('Interrupted fades remain continuous, preserve opacity and settle at different refresh rates',()=>{
 for(let fps of [24,30,60,90,120,144]){
  const j=new C.Journey(4);j.choose(0);
  let init;
  for(let n=0;n<fps*4;n++){
   const before=j.weights.slice();
   if(n===Math.floor(fps*.7)){j.choose(3);assert.deepEqual(j.weights,before)}
   if(n===Math.floor(fps*1.2)){j.choose(2);assert.deepEqual(j.weights,before)}
   j.step(1/fps,null);
   approx(j.weights.reduce((a,b)=>a+b,0),1);
   const opacities=C.layers(j.weights);
   let left=1;for(let k=4;k>=0;k--){
    assert.ok(opacities[k]>=0&&opacities[k]<=1);
    approx(left*opacities[k],j.weights[k]);left*=1-opacities[k];
    assert.ok(Math.abs(j.weights[k]-before[k])<1/fps);
   }
   approx(left,0);
   if(n===0)init=j.weights[0];
  }
  assert.ok(init<2/(fps*fps));assert.deepEqual(j.weights,[0,0,1,0,0]);
 }
});
test('Weather builds and clears at rest with no sudden steps or physics changes',()=>{
 const g=new Game(812),before=JSON.stringify(g);
 for(let i=0;i<5;i++){
  const j=new C.Journey(i),seen=new Set();let previous;
  for(let f=0;f<=1200;f++){
   j.step(1/60,g);
   const weather=C.weather(j.weights,j.time);
   for(let [k,v] of Object.entries(weather)){
    if(k==='drift')continue;
    assert.ok(Number.isFinite(v)&&v>=0&&v<=1.0001);
    if(v>.28)seen.add(k);
    if(previous)assert.ok(Math.abs(v-previous[k])<.04);
   }
   previous=weather;
  }
  assert.ok(seen.has(['rainbow','petals','rain','leaves','snow'][i]));
 }
 assert.equal(JSON.stringify(g),before);
});

test('The wardrobe adds 300 stable bilingual cosmetic IDs, 60 per biome',()=>{
 const C=gameModule('Collection'),orig=C.list.slice(0,30),added=C.list.slice(30);
 assert.equal(C.groups.length,10);
 assert.equal(added.length,300);
 assert.equal(C.list.filter(row=>row[2]===0).length,35);
 assert.equal(orig[0][1],'Ember');assert.equal(orig[29][1],'Phoenix');
 for(const column of [0,1])assert.equal(new Set(C.list.map(row=>row[column])).size,330);
 const identities=new Set();
 for(let i=30;i<330;i++){
  const d=C.design(i),[start,end]=C.bounds[C.groupOf(i)];
  assert.ok(start<=i&&i<end);assert.equal(end-start,60);
  assert.ok(d.art.every(row=>/^[.ebBhH]+$/.test(row)));
  assert.ok(d.coat.every(color=>/^#[\da-f]{6}$/.test(color)));assert.equal(d.coat.length,7);
  assert.equal(C.trail(i).length,4);
  identities.add(JSON.stringify([d.art,d.coat,d.variant]));
 }
 assert.equal(identities.size,300);
});

test('New race skins round-trip while wire fallback remains a valid classic skin',async t=>{
 const join=hub(t),host=join(null,'Host',329),guest=join(host.room,'Guest',68);await flush();
 assert.deepEqual(host.members.map(p=>p.skin),[329,68]);
 assert.deepEqual(guest.members.map(p=>p.skin),[329,68]);
 let sent;const original=host.pipe.send;host.pipe.send=function(msg){sent=msg;return original.call(this,msg)};
 host.send();
 assert.deepEqual(sent.members.map(row=>[row[2],row[7]]),[[1,329],[19,68]]);
 guest.receive({...sent,seq:sent.seq+2,members:sent.members.map(row=>row.slice(0,7))});
 assert.deepEqual(guest.members.map(p=>p.skin),[1,68]);
 guest.receive({...sent,seq:sent.seq+3,members:sent.members.map(row=>[...row.slice(0,7),100000])});
 assert.deepEqual(guest.members.map(p=>p.skin),[1,68]);
 guest.receive({...sent,seq:sent.seq+4,members:sent.members.map(row=>[...row.slice(0,7),68])});
 assert.deepEqual(guest.members.map(p=>p.skin),[1,68]);
});
