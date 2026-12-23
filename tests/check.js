// node tests/check.js  — يفحص index.html قبل النشر: البيانات والبحث والتصنيف والمساعد والحاسبة
const fs=require('fs'),path=require('path'),zlib=require('zlib'),assert=require('assert');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const ok=(name,fn)=>{try{fn();console.log('ok  ',name)}catch(e){process.exitCode=1;console.log('FAIL',name,'\n    ',e.message)}};
const block=html.match(/<script id="data" type="application\/octet-stream">([\s\S]*?)<\/script>/),stamp=html.match(/id="etimad-published-sync"[^>]*data-stamp="([^"]+)"/);
ok('data block and sync stamp are present',()=>{assert(block);assert(stamp);assert(!Number.isNaN(Date.parse(stamp[1])))});
const raw=JSON.parse(zlib.gunzipSync(Buffer.from(block[1],'base64')));
ok('rows have the expected shape',()=>{assert(raw.length>=26237,'rows: '+raw.length);assert(raw.every(r=>r.length===15&&r[0]&&r[1]&&Array.isArray(r[7])&&Array.isArray(r[14])));assert.equal(new Set(raw.map(r=>r[0])).size,raw.length)});
const js=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
ok('scripts parse',()=>new Function(js));
const from=js.indexOf('function priceOf'),price=js.slice(from,js.indexOf('\n}',from)+2);
const core=js.slice(0,js.indexOf('const $=id=>'));
const C=new Function(core+'\n'+price+'\nreturn {prepare,classifySlice,search,stats,understand,answerRows,renewalOf,renewalsOf,companiesOf,agenciesOf,norm,priceOf}')();
const today='2026-12-23',R=C.prepare(raw,today);C.classifySlice(R,0,R.length);
const fields=t=>{const row=raw[0].slice();row[1]=t[0];row[4]=t[1]||'تجارة';const r=C.prepare([row],today);C.classifySlice(r,0,1);return r[0].fields};
ok('search: word order, Arabic digits, no result',()=>{const n=q=>C.search(R,q).length;assert(n('كاميرات جدة')>0);assert.equal(n('كاميرات جدة'),n('جدة كاميرات'));assert.equal(n('٢٦٠٥٣٩٠٠٧٤٤٥'),1);assert.equal(n('zzzzqq'),0)});
ok('classification: right field',()=>{for(const [t,f] of [['توريد وتركيب كاميرات مراقبة أمنية','cameras'],['نظام تتبع المركبات','tracking'],['أجهزة بصمة للحضور والانصراف','access'],['توريد خوادم','servers'],['تجديد رخص دعم خوادم لينوكس','servers'],['خدمات الأمن السيبراني','cyber']])assert(fields([t]).includes(f),t+' -> '+fields([t]))});
ok('classification: traps stay out',()=>{for(const [t,a] of [['CAMERA HEAD FOR UROLOGY TOWER (OLYMPUS)','الأنشطة الطبية'],['تحاليل وراثية جينية','الأنشطة الطبية'],['صيانة جامع خادم الحرمين الشريفين'],['توريد كاميرا تصوير فوتوغرافي احترافية'],['توريد قطع غيار سفن لمركز التموين بالأسطول الشرقي']])assert.deepEqual(fields([t,a]),[],t+' -> '+fields([t,a]))});
ok('stage: passed deadline is never open',()=>assert(R.every(r=>r.stage!=='open'||r.due>=today)));
ok('assistant refuses words it does not know',()=>{const names={agencies:[],companies:[]};assert(C.understand('سعر كاميرات زرقاء بالليزر',names).unknown.length>0);assert.equal(C.understand('متوسط سعر الكاميرات في جدة',names).unknown.length,0)});
ok('calculator',()=>{const x=C.priceOf(100000,5,15,50);assert.equal(Math.round(x.price/100),123529);assert.equal(Math.round(x.vat/100),142059);assert.equal(Math.round(x.be/100),105000);assert.equal((x.unit/100).toFixed(2),'2470.59');for(const a of [[100000,5,100],[-1,5,15],[NaN,0,0]])assert(!C.priceOf(...a,null))});
ok('home indicators equal a direct count of the register',()=>{
 const won=raw.filter(r=>r[7].length),S=JSON.parse(html.match(/id="summary">([\s\S]*?)<\/script>/)[1]);if(S.stamp!==stamp[1])return; // الناشر حدّث البيانات: الصفحة بتحسب بنفسها
 assert.equal(S.sum.n,raw.length);assert.equal(S.sum.won,won.length);assert.equal(S.sum.bids,raw.reduce((n,r)=>n+r[8],0));
 assert.equal(S.sum.value,won.reduce((n,r)=>n+r[7].reduce((a,w)=>a+(w[1]>0?w[1]:0),0),0));assert.equal(S.sum.winners,new Set(won.flatMap(r=>r[7].map(w=>w[0]))).size);
 assert.equal(S.sum.months.reduce((n,m)=>n+m[1],0),raw.length)});
ok('IT and telecom fields keep the original definition (Etimad activity)',()=>{const n=f=>R.filter(r=>r.fields.includes(f)).length;assert.equal(n('it'),raw.filter(r=>r[6]&4).length);assert.equal(n('telecom'),raw.filter(r=>r[6]&8).length)});
ok('authority groups cover every tender once',()=>assert.equal([...C.agenciesOf(R).values()].reduce((n,a)=>n+a.rows.length,0),raw.length));
ok('renewal radar: one year by default, stated term wins, purchases stay out',()=>{
 const mk=(title,pub='2026-02-10')=>{const row=raw.find(r=>r[7].length&&(r[6]&4)).slice();row[1]=title;row[5]=pub;const r=C.prepare([row],today);C.classifySlice(r,0,1);return C.renewalOf(r[0])};
 assert.equal(mk('تجديد رخص أنظمة الشبكات').key,'2027-02');assert.equal(mk('تجديد رخص أنظمة الشبكات').kind,'likely');
 assert.equal(mk('تجديد عقد صيانة طابعات لمدة 3 سنوات').key,'2029-02');assert.equal(mk('تشغيل وصيانة نظام المراسلات').kind,'maybe');
 assert.equal(mk('توريد وتركيب كاميرات مراقبة'),null)});
ok('authority behaviour equals a direct count',()=>{const a=[...C.agenciesOf(R).values()].sort((x,y)=>y.rows.length-x.rows.length)[0],b=a.rows.flatMap(r=>r.t[14]);
 assert.equal(a.bids,b.length);assert.equal(a.fail,b.filter(x=>x[1]==='غير مطابق').length);assert.equal(a.bt,a.rows.filter(r=>r.t[14].length).length)});
ok('no internal company flag in the public data',()=>assert(raw.every(r=>!r[9]&&!(r[6]&1))));
ok('winner gap: known authorities, sane percentages, no company names',()=>{assert(html.indexOf('id="gap"')<html.indexOf("$('gap')"),'gap block must come before the script');const g=JSON.parse(html.match(/id="gap">([\s\S]*?)<\/script>/)[1]),names=new Set([...C.agenciesOf(R).values()].map(a=>C.norm(a.name)));
 for(const [k,v] of Object.entries(g.o)){assert(names.has(C.norm(k)),k);assert(v.length===2&&v[0]>=5&&v[1]>=0&&v[1]<100,k)}});
ok('search: exact names, Farsi letters, no stray matches',()=>{const n=q=>C.search(R,q).length,org=q=>R.filter(r=>C.norm(r.org)===C.norm(q)).length;
 assert(n('وزارة الداخلية')<400,'interior '+n('وزارة الداخلية'));assert(n('وزارة الداخلية')>=org('وزارة الداخلية'));assert.equal(n('الشؤون الصحية بوزارة الحرس الوطني'),org('الشؤون الصحية بوزارة الحرس الوطني'));assert(n('كاميرا')>=n('كاميرات جدة'))});
ok('assistant: limits, quarters and counts are applied or refused',()=>{const names={agencies:[...C.agenciesOf(R).keys()].map(name=>({name,k:C.norm(name)})),companies:[]},u=q=>C.understand(q,names),count=q=>C.answerRows(R,u(q)).length,won=(a,b)=>raw.filter(r=>{const v=r[7].reduce((n,w)=>n+w[1],0);return r[7].length&&v>0&&v>a&&v<b}).length;
 assert.equal(count('منافسات أقل من مليون'),won(0,1e8));assert.equal(count('منافسات بين 1 و 5 مليون'),won(1e8-1,5e8+1));assert.equal(count('منافسات الربع الثاني'),raw.filter(r=>r[5]>='2026-04'&&r[5]<'2026-07').length);
 assert.equal(u('كم جهة').kind,'nagencies');assert.equal(u('عدد الشركات').kind,'ncompanies');assert.equal(u('أقل سعر كاميرات').kind,'lowest');assert(u('أعلى 5 جهات هذا الأسبوع').unknown.length>0);
 assert.equal(count('كم منافسة في وزارة الداخلية'),R.filter(r=>r.org==='وزارة الداخلية').length)});
ok('radar: a tender floated again replaces the older one',()=>{const a=C.renewalsOf(R),b=R.map(C.renewalOf).filter(Boolean);assert(a.length<b.length);const seen=new Set();for(const x of a){const k=x.r.org+'|'+x.r.title;assert(!seen.has(k),k);seen.add(k)}});
ok('nothing private in the page source',()=>{assert(!/chatgpt\.site|safwat-etimad:/i.test(html));for(const u of html.slice(0,html.indexOf('<script id="data"')).match(/https?:\/\/[\w.-]+/g)||[])assert(/schemas\.openxmlformats\.org|tenders\.etimad/.test(u),u)});
