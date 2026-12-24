// node scripts/summary.js          يعيد بناء الملخص المحفوظ من بيانات الصفحة نفسها
// node scripts/summary.js --check  يفشل لو الملخص أقدم من البيانات أو مختلف عنها، ولا يكتب شيئًا
// يستخدم دالة summarize الموجودة في الصفحة، فلا يوجد حساب ثانٍ يختلف عنها.
const fs=require('fs'),path=require('path'),zlib=require('zlib');
const args=process.argv.slice(2),check=args.includes('--check'),file=path.resolve(args.find(a=>!a.startsWith('--'))||path.join(__dirname,'..','index.html'));
const one=(re,what)=>{const m=[...html.matchAll(re)];if(m.length!==1)throw Error(what+': found '+m.length+', expected 1');return m[0]};
const html=fs.readFileSync(file,'utf8');
const data=one(/<script id="data" type="application\/octet-stream">([\s\S]*?)<\/script>/g,'data block')[1],stamp=one(/id="etimad-published-sync"[^>]*data-stamp="([^"]+)"/g,'sync stamp')[1],old=one(/(id="summary">)([\s\S]*?)(<\/script>)/g,'summary block');
if(Number.isNaN(Date.parse(stamp)))throw Error('sync stamp is not a date');
const js=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n'),at=js.indexOf('\nfunction summarize(raw){'),end=js.indexOf('\n}',at),edge=js.indexOf('const $=id=>');
if(at<0||end<0||edge<0)throw Error('summarize() not found in the page');
const summarize=new Function(js.slice(0,edge)+'\n'+(at>edge?js.slice(at,end+2):'')+'\nreturn summarize')();
const next=JSON.stringify({stamp,sum:summarize(JSON.parse(zlib.gunzipSync(Buffer.from(data,'base64'))))});
if(/<\//.test(next))throw Error('unsafe summary');
if(next===old[2]){console.log('summary is current:',stamp);process.exit(0)}
if(check){console.error('summary is stale: saved '+(JSON.parse(old[2]).stamp||'?')+', data '+stamp);process.exit(1)}
const out=html.slice(0,old.index)+old[1]+next+old[3]+html.slice(old.index+old[0].length),tmp=file+'.tmp';
fs.writeFileSync(tmp,out);fs.renameSync(tmp,file); // كتابة كاملة أو لا شيء
console.log('summary rebuilt:',stamp);
