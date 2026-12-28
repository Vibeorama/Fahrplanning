const {chromium}=require('playwright'),http=require('http'),fs=require('fs'),path=require('path'),assert=require('assert');
const R=path.join(__dirname,'..');let bump='';let up=true;
const ev=(i,d,h,room,dur='01:00')=>({guid:'g'+i,id:i,date:`2026-12-${d}T${h}:00+01:00`,start:h,duration:dur,room,title:'Talk number '+i,subtitle:'sub',track:i%2?'Security':'Science',type:'Talk',language:'en',abstract:'<p>Hello <b>x</b></p><img src=x onerror=window.pwn=1>',description:'Long text. '.repeat(200),persons:[{public_name:'Ada'}],url:'javascript:alert(1)'});
const fx=JSON.stringify({schedule:{version:'t',conference:{title:'Test',days:[{index:1,date:'2026-12-27',rooms:{One:[ev(1,27,'11:00'),ev(3,27,'13:00')],Zero:[ev(2,27,'11:30')]}},{index:2,date:'2026-12-28',rooms:{One:[ev(4,28,'11:00'),ev(5,28,'12:00')]}}]}}});
const T={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};
const s=http.createServer((q,r)=>{let p=q.url.split('?')[0];if(p=='/')p='/index.html';if(!up)return q.socket.destroy();try{let b=fs.readFileSync(R+p);if(p=='/app.js')b=b+bump;r.setHeader('content-type',T[path.extname(p)]||'application/json');r.end(b)}catch{r.statusCode=404;r.end()}}).listen(8123);
(async()=>{const b=await chromium.launch();const c=await b.newContext({viewport:{width:390,height:760},hasTouch:true,isMobile:true});await c.route('https://api.events.ccc.de/**',r=>r.fulfill({body:fx,headers:{'access-control-allow-origin':'*','content-type':'application/json'}}));await c.addInitScript(()=>{window.now='2026-12-26T12:00:00Z';Date.now=()=>Date.parse(window.now)}); // before the test talks, which would otherwise count as over
const p=await c.newPage();p.setDefaultTimeout(8000);const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>m.type()=='error'&&errs.push(m.text()));p.on('dialog',d=>d.accept());
await p.goto('http://localhost:8123/');await p.waitForSelector('.card');await p.waitForTimeout(400);

const tg=()=>p.evaluate(()=>JSON.parse(localStorage['fahrplanning.tags']||'{}'));
const ch=()=>p.evaluate(()=>JSON.parse(localStorage['fahrplanning.choices']||'{}'));
const cdp=await c.newCDPSession(p);const drag=async(dx,dy=0)=>{const t=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type=='touchEnd'?[]:[{x,y}]});await t('touchStart',195,350);for(let i=1;i<=8;i++){await t('touchMove',195+dx*i/8,350+dy*i/8);await p.waitForTimeout(16)}await t('touchEnd');await p.waitForTimeout(350)};
await drag(0,-200);assert.deepEqual(await ch(),{});assert(await p.evaluate(()=>document.querySelector('.card:not(.next) .scroll').scrollTop)>50,'scrolls');
await drag(-160);assert.deepEqual(await ch(),{g1:'no'});
await drag(160);assert.deepEqual(await ch(),{g1:'no',g2:'maybe'});
await p.click('#undo');await p.click('#undo');assert.deepEqual(await ch(),{});
await p.click('#prio');await p.click('#yes');await p.waitForTimeout(300);assert.deepEqual(await ch(),{g1:'prio',g2:'yes'});
await p.reload();await p.waitForSelector('.card');assert.equal(await p.textContent('#left'),'3 left');
await p.selectOption('#day','2026-12-28');assert.equal(await p.textContent('#left'),'2 left');await p.selectOption('#day','');
await p.click('#tab-plan');assert.equal(await p.locator('.clash').count(),2);assert(!/Maybe0|Yes0/.test(await p.textContent('#list')));
assert.equal(await p.evaluate(()=>window.pwn),undefined);assert.equal(await p.locator('a[href^=javascript]').count(),0);

// offline: server and API both gone, choices still editable and kept
await p.waitForFunction(()=>document.querySelector('#offline').textContent.includes('saved'));await p.waitForTimeout(500);
up=false;await c.unroute('https://api.events.ccc.de/**');await c.route('https://api.events.ccc.de/**',r=>r.abort());await c.setOffline(true);
await p.reload();await p.waitForSelector('.card');assert.equal(await p.textContent('#left'),'3 left');
await p.click('#tags [data-tag=fun]');await p.click('#maybe');await p.reload();await p.waitForSelector('.card');const kept={g1:'prio',g2:'yes',g3:'maybe'};assert.deepEqual(await ch(),kept);
errs.length=0; // failed requests above are expected
// new version: offered, applied on reload, choices kept
up=true;await c.setOffline(false);bump='\nwindow.v2=1;';await p.reload();await p.waitForSelector('#update:not([hidden])');
await Promise.all([p.waitForNavigation(),p.click('#update')]);await p.waitForFunction(()=>window.v2===1);assert.deepEqual(await ch(),kept);assert.equal(await p.textContent('#left'),'2 left');
// backup and restore into an empty browser
await p.click('#tab-plan');const [dl]=await Promise.all([p.waitForEvent('download'),p.evaluate(()=>{navigator.canShare=()=>false;document.querySelector('#backup').click()})]);const saved=fs.readFileSync(await dl.path());
assert.deepEqual(await tg(),{g3:['fun']});await p.click('#reset');assert.deepEqual(await ch(),{});assert.deepEqual(await tg(),{});
await p.setInputFiles('#restore',{name:'b.json',mimeType:'application/json',buffer:saved});await p.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Restored 3'));assert.deepEqual(await ch(),kept);assert.deepEqual(await tg(),{g3:['fun']});
await p.setInputFiles('#restore',{name:'b.json',mimeType:'application/json',buffer:Buffer.from('{}')});await p.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Could not'));assert.deepEqual(await ch(),kept);
// data from the first release (un-namespaced keys) is picked up
await p.evaluate(()=>{localStorage.clear();localStorage.choices='{"g1":"yes","gone":"prio"}'});await p.reload();await p.waitForSelector('.card');assert.equal(await p.textContent('#left'),'4 left');
await p.click('#no');assert.deepEqual(await ch(),{g1:'yes',gone:'prio',g2:'no'});
// unreadable data is set aside, not overwritten
await p.evaluate(()=>{localStorage['fahrplanning.choices']='{broken'});await p.reload();await p.waitForSelector('.card');await p.click('#no');assert.equal(await p.evaluate(()=>localStorage['fahrplanning.choices.unreadable']),'{broken');
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);
// language filter: hides German-only, keeps bilingual, remembered, leaves the plan alone
const f2=JSON.parse(fx);const all=f2.schedule.conference.days.flatMap(d=>Object.values(d.rooms).flat());all.forEach(e=>e.language={1:'de',2:'de, en',3:'de, gsw',4:null}[e.id]??'en');
await c.unroute('https://api.events.ccc.de/**');await c.route('https://api.events.ccc.de/**',r=>r.fulfill({json:f2,headers:{'access-control-allow-origin':'*'}}));
await p.evaluate(()=>{localStorage.clear()});await p.reload();const left=n=>p.waitForFunction(n=>document.querySelector('#left').textContent===n+' left',n,{timeout:5000});
await left(3);await p.click('#german');await left(5);await p.click('#yes');await p.reload();await left(4);
await p.click('#german');await left(3);await p.click('#tab-plan');assert.equal(await p.locator('#list details').count(),1);
await p.click('#tab-sort');await p.click('#undo');await left(5);assert.deepEqual(await ch(),{});
// recording: event flag, then room default, else unknown
all.forEach(e=>e.do_not_record={1:false,2:true}[e.id]??null);all[4].room='Nowhere';f2.schedule.conference.rooms=[{name:'One',features:{recording:'recording_not_possible'}}];
await p.reload();await p.waitForFunction(()=>document.querySelector('.card:not(.next) .rec')?.textContent==='Recorded',null,{timeout:5000});await left(5);
for(const [v,n] of [['yes',1],['no',3],['unknown',1]]){await p.selectOption('#rec',v);await left(n)}
await p.selectOption('#rec','no');await p.click('#yes');await p.click('#tab-plan');assert.equal(await p.textContent('#list .rec'),'Not recorded');await p.selectOption('#rec','yes');assert.equal(await p.locator('#list details').count(),0);

// tags: add, set several, remove, bring back, back up
await p.evaluate(()=>{localStorage.clear()});await p.reload();await left(3);await p.click('#german');await left(5);
await p.click('#tab-plan');await p.click('#tag-chips .cog');
const add=async n=>{await p.fill('#new-list',n);await p.click('#add button')};const st=()=>p.textContent('#list-status');
await add('<b>Bring Mum</b>');await add('pure FUN');assert.match(await st(),/already exists/);await add('watch LATER');assert.match(await st(),/already exists/);await add('highest PRI');assert.match(await st(),/already exists/);await add('  ');assert.match(await st(),/Type a name/);
const L=()=>p.evaluate(()=>JSON.parse(localStorage['fahrplanning.lists']));const id=(await L()).custom[0].id;assert.equal((await L()).custom.length,1);
await p.click('#close-editor');await p.click('#tab-sort');const own=`[data-tag="${id}"]`;assert.equal(await p.textContent('#tags '+own),'<b>Bring Mum</b>');
await p.click('#tags '+own);await p.keyboard.press('f');await left(5);assert.deepEqual(await tg(),{g1:[id,'fun']});assert.equal(await p.locator('#tags [aria-pressed=true]').count(),2); // stays on the card
await p.click('#yes');await left(4);assert.equal(await p.locator('#tags [aria-pressed=true]').count(),0);
await p.click('#tags [data-tag=fun]');await p.click('#tags [data-tag=fun]');await p.click('#prio');await left(3);assert.deepEqual(await tg(),{g1:[id,'fun']});
await p.reload();await left(3);assert.deepEqual(await ch(),{g1:'yes',g2:'prio'});
await p.click('#tab-plan');const rows=()=>p.locator('#list details').count();assert.equal(await rows(),2);assert.equal(await p.locator('#list .label').count(),2);
await p.click('#tag-chips >> text=Pure fun 1');assert.equal(await rows(),1);
await p.click('#list summary');await p.click('#list .set '+'>> text=Bring Mum');assert(await p.isVisible('#list details[open]'),'stays open');await p.click('#list .set '+'>> text=Bring Mum');await p.click('#tag-chips >> text=Pure fun 1');assert.equal(await rows(),2);
const [dl2]=await Promise.all([p.waitForEvent('download'),p.evaluate(()=>{navigator.canShare=()=>false;document.querySelector('#backup').click()})]);const saved2=fs.readFileSync(await dl2.path());
await p.click('#tag-chips .cog');for(const n of ['<b>Bring Mum</b>','💃 Pure fun','Watch later','💺 Seat warmer'])await p.getByRole('button',{name:'Remove '+n,exact:true}).click();
assert.equal(await rows(),2);assert.equal(await p.locator('#list .label').count(),0);await p.reload();await left(3);assert.equal(await p.locator('#tags button').count(),0);
assert.deepEqual(await ch(),{g1:'yes',g2:'prio'});assert.equal((await tg()).g1.length,2);await p.keyboard.press('f');await left(3);assert.equal((await tg()).g1.length,2);
await p.click('#tab-plan');await p.click('#tag-chips .cog');await p.getByRole('button',{name:'Bring back <b>Bring Mum</b>'}).click();await add('pure fun');await left(3);assert.equal(await p.locator('#list .label').count(),2);
const restore=async(b,n)=>{await p.evaluate(()=>{localStorage.clear()});await p.reload();await p.waitForSelector('.card');await p.click('#tab-plan');await p.setInputFiles('#restore',{name:'b.json',mimeType:'application/json',buffer:Buffer.from(b)});await p.waitForFunction(n=>document.querySelector('#status').textContent.startsWith('Restored '+n),n)};
await restore(saved2,2);assert.equal(await p.locator('#list .label').count(),2);assert.deepEqual(await ch(),{g1:'yes',g2:'prio'});
await p.click('#tag-chips .cog');for(let i=0;i<8;i++)await add('Extra tag number '+i);assert.match(await st(),/maximum/);
await p.click('#close-editor');await p.click('#tab-sort');assert.equal(await p.locator('#tags button').count(),8);assert((await p.locator('#deck').boundingBox()).height>250,'card keeps room');
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);
// same for Seat warmer
await p.evaluate(()=>{localStorage.clear();localStorage['fahrplanning.lists']='{"custom":[{"id":"cs1","name":"Seat-warmer","color":"#5fd6e0"}],"removed":[]}';localStorage['fahrplanning.tags']='{"g1":["cs1"]}'});await p.reload();await p.waitForSelector('.card');assert.deepEqual(await tg(),{g1:['seat']});assert.deepEqual(await L(),{custom:[],removed:[]});
// someone's own Watch later turns into the standard one, on load and from a backup; a removed one stays removed
const wl=(rm=[])=>({custom:[{id:'cwl1',name:'watch Later',color:'#5fd6e0'},{id:'cx1',name:'X',color:'#ff8fcf'}],removed:rm}),wt={g1:['cwl1','cx1'],g2:['later','cwl1']},wn={g1:['later','cx1'],g2:['later']};
for(const rm of [[],['cwl1']]){await p.evaluate(([l,t])=>{localStorage.clear();localStorage['fahrplanning.lists']=JSON.stringify(l);localStorage['fahrplanning.tags']=JSON.stringify(t)},[wl(rm),wt]);
await p.reload();await p.waitForSelector('.card');assert.deepEqual(await tg(),wn);assert.deepEqual(await L(),{custom:[wl().custom[1]],removed:rm.length?['later']:[]});assert.equal(await p.locator('#tags [data-tag=later]').count(),rm.length?0:1)}
await restore(JSON.stringify({app:'fahrplanning',format:3,choices:{g1:'yes'},tags:wt,lists:wl()}),1);assert.deepEqual(await tg(),wn);
await p.click('#tab-sort');await p.click('#tagbar .cog');assert(await p.isVisible('#editor'));const before=await ch();await p.keyboard.press('h');assert.deepEqual(await ch(),before);await p.click('#close-editor');
// a priority removed in an older version is back, with its talks
await p.evaluate(()=>{localStorage.clear();localStorage['fahrplanning.choices']='{"g1":"prio","g3":"yes"}';localStorage['fahrplanning.lists']='{"custom":[],"removed":["prio","yes"]}'});
await p.reload();await p.waitForSelector('.card');assert.equal(await p.locator('#lists button').count(),2);await p.click('#tab-plan');assert.equal(await rows(),2);
// damaged undo history must not stop the app; an unknown event link explains itself in an open app too
for(const h of ['{}','[null,5]']){await p.evaluate(h=>{localStorage['fahrplanning.history']=h},h);await p.reload();await p.waitForSelector('.card')}
await p.evaluate(()=>{location.hash='#event=gone'});await p.waitForSelector('#dialog[open]');assert.match(await p.textContent('#dialog h2'),/not found/);await p.click('#dialog >> text=Close');
// upgrade from lists: Pure fun and own lists become Maybe plus a tag; removed ones stay unsorted; nothing is lost
const oldC={g1:'fun',g2:'cabc1',g3:'yes',g4:'cgone1',g5:'no',gone:'fun'},oldL={custom:[{id:'cabc1',name:'Mum',color:'#5fd6e0'},{id:'cgone1',name:'Old',color:'#ff8fcf'}],removed:['cgone1']};
const newC={g1:'maybe',g2:'maybe',g3:'yes',g5:'no',gone:'maybe'},newT={g1:['fun'],g2:['cabc1'],g4:['cgone1'],gone:['fun']};
await p.evaluate(([c,l])=>{localStorage.clear();localStorage['fahrplanning.choices']=JSON.stringify(c);localStorage['fahrplanning.lists']=JSON.stringify(l);localStorage['fahrplanning.history']='[["g3","fun"]]'},[oldC,oldL]);
for(let i=0;i<2;i++){await p.reload();await p.waitForSelector('.card');assert.deepEqual(await ch(),newC);assert.deepEqual(await tg(),newT)}
assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage['fahrplanning.choices.before-tags'])),oldC);
await p.click('#undo');assert.equal((await ch()).g3,'maybe'); // undo into an old list
await restore(JSON.stringify({app:'fahrplanning',format:2,choices:oldC,lists:oldL}),5);assert.deepEqual(await ch(),newC);assert.deepEqual(await tg(),newT);
await restore(JSON.stringify({app:'fahrplanning',format:1,choices:{g1:'fun',g2:'yes'}}),2);assert.deepEqual(await ch(),{g1:'maybe',g2:'yes'});assert.deepEqual(await tg(),{g1:['fun']});

// a maybe is greyed out only while it overlaps a higher list (g1 11:00-12:00, g2 11:30-12:30, g3 13:00)
const plan=async c=>{await p.evaluate(c=>{localStorage.clear();localStorage['fahrplanning.choices']=JSON.stringify(c)},c);await p.reload();await p.waitForSelector('#deck > *');await p.click('#tab-plan');return p.locator('.beaten strong').allTextContents()};
for(const k of ['yes','prio'])assert.deepEqual(await plan({g1:k,g2:'maybe',g3:'maybe'}),['Talk number 2']);
assert.deepEqual(await plan({g1:'yes',g2:'fun',g3:'fun',g4:'maybe'}),['Talk number 2']);assert.deepEqual(await p.locator('.beaten .fun').evaluateAll(n=>n.map(x=>getComputedStyle(x).filter+getComputedStyle(x).opacity)),['none1']); // tag stays in color

assert.deepEqual(await plan({g1:'maybe',g2:'maybe'}),[]);assert.deepEqual(await plan({g1:'no',g2:'maybe'}),[]);assert.deepEqual(await plan({g1:'yes',g2:'prio'}),[]);

// short changes between two highest-pri talks (g4 ends 12:00, g5 follows)
const change=async(room,start,c)=>{Object.assign(all[4],{room,start,date:`2026-12-28T${start}:00+01:00`});await plan(c);await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('updated'));return p.locator('.tight,.stay').allTextContents()};
const both={g4:'yes',g5:'yes'};
assert.deepEqual(await change('Two','12:14',both),['⚠ Only 14 min to get to Two for Talk number 5']);
assert.deepEqual(await change('Two','12:15',both),[]);assert.deepEqual(await change('One','12:05',both),['Stay in room']);assert.deepEqual(await change('One','12:21',both),['Stay in room']);assert.deepEqual(await change('One','12:22',both),[]);
for(const c of [{g4:'yes',g5:'prio'},{g4:'prio',g5:'yes'},{g4:'prio',g5:'prio'}])assert.equal((await change('Two','12:05',c)).length,1);assert.deepEqual(await change('Two','12:05',{g4:'yes',g5:'maybe'}),[]);assert.deepEqual(await change('Two','11:55',both),[]);

// room schedule: the talk before can be added as a seat warmer, from the plan and from a card
await change('One','12:15',{g5:'yes',g4:'maybe'});await p.locator('#list details',{hasText:'number 5'}).locator('summary').click();await p.click('#list details[open] >> text=Room schedule');await p.click('#dialog >> text=Close');
await p.locator('#list details',{hasText:'number 5'}).locator('summary').click();await p.locator('#list details',{hasText:'number 5'}).locator('summary .room').click();assert.equal(await p.locator('#list details[open]').count(),0); // the room opens its schedule, not the talk

assert.deepEqual(await p.locator('#dialog .day strong').allTextContents(),['Talk number 4','Talk number 5']);assert.match(await p.textContent('#dialog .warm'),/number 4.*ends 15 min before/);
await p.click('#dialog .warm .main');assert.deepEqual(await ch(),{g5:'yes',g4:'prio'});assert.deepEqual(await tg(),{g4:['seat']});assert(await p.locator('#dialog .warm .main').isDisabled());
await p.click('#dialog .day button >> nth=0');assert.equal(await p.textContent('#dialog h2'),'Talk number 4');await p.click('#dialog .room');assert.match(await p.textContent('#dialog .warm'),/first one/);await p.click('#dialog >> text=Close');
assert.deepEqual(await p.locator('.seat').allTextContents(),['Stay seated for Talk number 5, 12:15']);assert.equal(await p.locator('.stay').count(),0);
await p.click('#tab-sort');const g1=await p.getAttribute('.card:not(.next)','data-id');await p.click('.card:not(.next) .room');assert(await p.isVisible('#dialog .day .here'));await p.click('#dialog >> text=Close');assert.equal(await p.getAttribute('.card:not(.next)','data-id'),g1);

// plan: talks that are over are hidden, running ones stay, a button shows them (g1 11-12, g2 11:30-12:30, g3 13-14)
await plan({g1:'yes',g2:'maybe',g3:'prio'});const at=async x=>{await p.evaluate(x=>{window.now=`2026-12-27T${x}:00+01:00`;document.dispatchEvent(new Event('visibilitychange'))},x);return p.locator('#list strong').allTextContents()},N=n=>n.map(x=>'Talk number '+x);
assert.deepEqual(await at('11:59'),N([1,2,3]));assert.equal(await p.locator('#past').count(),0);assert.equal(await p.locator('.beaten').count(),1);
assert.deepEqual(await at('12:00'),N([2,3]));assert.equal(await p.locator('.beaten,.clash').count(),0);assert.match(await p.textContent('#chips'),/Highest pri 0/); // its rival is over
await p.click('#past >> text=Show 1 past talk');assert.deepEqual(await p.locator('#list strong').allTextContents(),N([1,2,3]));
// the line for now sits between what has started and what hasn't, moves along, and is only there with past talks
const seq=()=>p.locator('#list strong,#now b').allTextContents();assert.deepEqual(await seq(),[...N([1,2]),'12:00',...N([3])]);await at('12:07');assert.deepEqual(await seq(),[...N([1,2]),'12:07',...N([3])]);
await at('13:00');assert.deepEqual(await seq(),[...N([1,2,3]),'13:00']);await at('14:00');assert.deepEqual(await seq(),N([1,2,3]));await at('12:00');await p.click('#past >> text=Hide 1 past talk');assert.equal(await p.locator('#now').count(),0);

await p.click('#list summary >> nth=1');assert.deepEqual(await at('14:00'),N([2,3]),'nothing vanishes while reading');await p.click('#list summary >> nth=1');assert.deepEqual(await at('14:00'),[]);assert.match(await p.textContent('#list'),/Show 3 past talks.*is over/);assert.deepEqual(await ch(),{g1:'yes',g2:'maybe',g3:'prio'});

// sharing: QR and link carry only the event; the link opens it for someone new
const B='http://localhost:8123/';
await plan({g1:'yes'});await p.evaluate(()=>{navigator.share=async d=>{window.sent=d};Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>{window.copied=t}},configurable:true})});
await p.click('#tab-sort');await p.click('.card:not(.next) .share');await p.waitForSelector('dialog .qr svg path',{state:'attached'});
await p.keyboard.press('h');assert.deepEqual(await ch(),{g1:'yes'}); // sorting keys are off behind the dialog
await p.click('#dialog >> text=Share link');await p.click('#dialog >> text=Copy link');const sent=await p.evaluate(()=>window.sent);
assert.equal(sent.url,undefined);assert.match(sent.text,/^Talk number 2\nDay 1.*11:30, Zero\n/);assert(sent.text.endsWith('\n'+B+'#event=g2'));assert.equal(await p.evaluate(()=>window.copied),sent.text);
await p.click('#dialog >> text=Close');assert.deepEqual(await ch(),{g1:'yes'});
const c2=await b.newContext({viewport:{width:360,height:700}});await c2.route('https://api.events.ccc.de/**',r=>r.fulfill({json:f2,headers:{'access-control-allow-origin':'*'}}));
const n=await c2.newPage();await n.goto(sent.text.split('\n').pop());await n.waitForSelector('#dialog[open] h2');assert.equal(await n.textContent('#dialog h2'),'Talk number 2');
await n.click('dialog .set >> text=Pure fun');await n.click('dialog .set >> text=Maybe');assert.deepEqual(await n.locator('dialog [aria-pressed=true]').allTextContents(),['Maybe','💃 Pure fun']);assert.equal(await n.evaluate(()=>localStorage['fahrplanning.choices']+localStorage['fahrplanning.tags']),'{"g2":"maybe"}{"g2":["fun"]}');
await n.click('#dialog >> text=Close');await n.evaluate(()=>{location.hash='#event=g4'});await n.waitForSelector('dialog[open]');assert.equal(await n.textContent('#dialog h2'),'Talk number 4');
await n.goto('about:blank');await n.goto(B+'#event=nope%3Cimg%3E');await n.waitForSelector('dialog[open]');assert.equal(await n.textContent('#dialog h2'),'Event not found');

// main talks: a track is not enough (DJ sets have one), it must be in a lecture hall
await plan({});await p.click('#tab-sort');await p.click('#german');await left(5);
f2.schedule.conference.rooms=[{name:'One',type:'lecturehall'},{name:'Zero',type:'stage'}];all[2].track='DJ-Set';
await p.reload();await left(3+(all[4].room==='One'));await p.selectOption('#track','workshop');await left(0);await p.selectOption('#track','music');await left(2-(all[4].room==='One'));await p.selectOption('#track','t:DJ-Set');await left(1);

// tech and privacy: recognised by words, not by excluding topics; meetups and music stay out
const {group,isTech}=await import('../schedule.js');const w=(title,o={})=>({title,subtitle:'',type:'other',track:'',room:'SoS Prag',abstract:'',description:'',main:false,...o});
for(const y of ['Basics of TLS','Hacking LLMs for Feminism','Löte dein 40C3 PCB','Surface Mount Electronics Assembly','Linux für Anfänger:innen','Datenschutz-Sprechstunde','Doxxing myself with my own metadata'])assert(isTech(w(y)),y);
assert(isTech(w('Knitters',{room:'Hardware Hacking Area -- Otter'})));
for(const y of ['OpenWrt Meetup','Awareness network meeting','Häkeln für Anfänger','Art with Nyx the Cyberwitch','#TeamDatenschutz-Meetup','Vegan Chaos: Welcome Meet & Greet'])assert(!isTech(w(y)),y);
assert.equal(group(w('x',{track:'DJ-Set'})),'music');assert.equal(group(w('x',{type:'live performance'})),'music');assert.equal(group(w('x')),'workshop');assert.equal(group(w('x',{track:'Science',main:true})),'main');
assert.equal(group(w('x',{track:'Science',main:undefined})),'main'); // schedule saved before "main" existed

// readme tab: opens, leaves choices alone, sorting keys are off, and the way back works
await plan({g1:'yes'});await p.click('#tab-readme');assert(await p.isVisible('#readme'));assert(!await p.isVisible('#plan'));await p.keyboard.press('h');assert.deepEqual(await ch(),{g1:'yes'});
await p.click('#tab-sort');assert(await p.isVisible('.card:not(.next)'));assert(await p.isVisible('#day'));assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);

// calendar: right times across midnight, escaped, folded; downloads from the plan
const {calendarFile}=await import('../schedule.js');const ics=calendarFile({id:'g9',title:'A, B; C\\D',room:'Zero',ts:Date.parse('2026-12-28T00:30:00+01:00'),mins:90,people:'Ada',abstract:'Zeile 1\nZeile 2 '+'äöü🎉'.repeat(40),url:'https://x.test/a'},0);
assert.match(ics,/DTSTART:20261227T233000Z\r\nDTEND:20261228T010000Z\r\nSUMMARY:A\\, B\\; C\\\\D\r\nLOCATION:Zero\r\n/);assert(ics.split('\r\n').every(l=>Buffer.byteLength(l)<=75));
assert(ics.replace(/\r\n /g,'').includes('DESCRIPTION:Ada\\n\\nZeile 1\\nZeile 2 '+'äöü🎉'.repeat(40)+'\\n\\nhttps://x.test/a\r\n'));
await plan({g1:'yes'});await p.click('#list summary');const [cal]=await Promise.all([p.waitForEvent('download'),p.click('#list >> text=Add to calendar')]);
assert.equal(cal.suggestedFilename(),'Talk-number-1.ics');
await p.click('#tab-sort');const [cal2]=await Promise.all([p.waitForEvent('download'),p.click('.card:not(.next) >> text=Calendar')]);assert.equal(cal2.suggestedFilename(),(await p.textContent('.card:not(.next) h1')).replace(/ /g,'-')+'.ics');assert.deepEqual(await ch(),{g1:'yes'}); // from the card, without sorting it
assert.match(fs.readFileSync(await cal.path(),'utf8'),/DTSTART:20261227T100000Z\r\nDTEND:20261227T110000Z/);

assert.deepEqual(errs.filter(e=>!e.includes('ERR_FAILED')),[]); // the API stays blocked on purpose
console.log('PASS');await b.close();s.close()})().catch(e=>{console.error(e);process.exit(1)});
