
const fs=require('node:fs'),p=require('node:path'),cp=require('node:child_process'),http=require('node:http'),A=require('node:assert/strict'),ts=require('typescript'),{createInstrumenter}=require('istanbul-lib-instrument'),C=require('istanbul-lib-coverage'),{chromium}=require('playwright');
(async()=>{
const root=p.resolve(__dirname,'..'),coverageDir=process.env.COVERAGE_OUTPUT;process.chdir(root);
const stage=fs.mkdtempSync(p.join(require('node:os').tmpdir(),'wave-room-coverage-')),out=p.join(stage,'compiled');try{fs.mkdirSync(out,{recursive:true});for(const n of ['src','tests'])fs.mkdirSync(p.join(stage,n),{recursive:true});
const put=(n,v)=>fs.writeFileSync(p.join(stage,n),v);put('package.json','{"type":"module"}');for(const n of ['tests/audio.test.mjs','tests/selection.test.mjs','tests/server.test.mjs','index.html','styles.css','favicon.svg'])put(n,fs.readFileSync(n));
cp.execFileSync(process.execPath,[require.resolve('typescript/lib/tsc'),'-p','tsconfig.json','--outDir',out]);
const names=['src/app.ts','src/audio.ts','src/selection.ts','server.mjs'],cov=C.createCoverageMap({});
for(const n of names){const i=createInstrumenter({esModules:true,coverageGlobalScope:'globalThis',coverageGlobalScopeFunc:false,parserPlugins:n.endsWith('.ts')?['typescript']:[]});let s=i.instrumentSync(fs.readFileSync(n,'utf8'),n);cov.addFileCoverage(i.lastFileCoverage());const dest=n.replace(/\.ts$/,'.js');if(n.endsWith('.ts')){A.equal(fs.readFileSync(dest,'utf8').replace(/\r\n/g,'\n'),fs.readFileSync(p.join(out,p.basename(dest)),'utf8').replace(/\r\n/g,'\n'));s=ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;}put(dest,s);}
put('suite.mjs',"import './tests/audio.test.mjs';import './tests/selection.test.mjs';import './tests/server.test.mjs';import fs from 'node:fs';process.on('exit',()=>fs.writeFileSync('suite.json',JSON.stringify(globalThis.__coverage__)));");
const tests=cp.execFileSync(process.execPath,['suite.mjs'],{cwd:stage,encoding:'utf8'}).trim().split(/\r?\n/).slice(-8).filter(line=>!line.includes('duration_ms'));cov.merge(JSON.parse(fs.readFileSync(p.join(stage,'suite.json'))));
put('bridge.cjs',[ "const http=require('node:http'),listen=http.Server.prototype.listen;",
"http.Server.prototype.listen=function(...args){const requestedPort=args[0];this.once('listening',()=>process.send({port:this.address().port,address:this.address().address,requestedPort}));if(process.env.COVERAGE_EPHEMERAL_PORT==='1')args[0]=0;return listen.apply(this,args)};",
"process.on('message',()=>process.send({cov:globalThis.__coverage__}));"].join('\n'));
const shipped=cp.fork('server.mjs',[],{cwd:stage,execArgv:['--require','./bridge.cjs'],stdio:['ignore','pipe','pipe','ipc'],env:{...process.env,HOST:'127.0.0.1',PORT:'0',COVERAGE_EPHEMERAL_PORT:'0'}});
const get=(child=shipped)=>new Promise((r,j)=>{const t=setTimeout(()=>j(Error('server timed out')),8000);child.once('message',m=>{clearTimeout(t);r(m)});});
let browser;
try{
const {port}=await get(), shippedBase='http://127.0.0.1:'+port;

const statuses={};for(const n of ['/','/src/app.js','/favicon.svg','/missing'])statuses[n]=(await fetch(shippedBase+n)).status;

A.deepEqual(Object.values(statuses),[200,200,200,404]);A.equal((await fetch(shippedBase+'/styles.css')).status,200);A.equal((await fetch(shippedBase+'/',{method:'HEAD'})).status,200);A.equal((await fetch(shippedBase+'/',{method:'POST'})).status,405);
const hidden=await fetch(shippedBase+'/.test-fixture');A.equal(hidden.status,404);A.equal(await hidden.text(),'Not found');
put('loopback-fixture.data','opaque bytes');
// Observe the actual default listen arguments without reserving the standard
// preview port on the host or overwriting an existing server.
const defaultEnv={...process.env,COVERAGE_EPHEMERAL_PORT:'1'};delete defaultEnv.HOST;delete defaultEnv.PORT;
const fallback=cp.fork('server.mjs',[],{cwd:stage,execArgv:['--require','./bridge.cjs'],stdio:['ignore','pipe','pipe','ipc'],env:defaultEnv});
try {
 const {port:ephemeral,address,requestedPort}=await get(fallback);
 A.equal(address,'127.0.0.1');
 A.equal(requestedPort,4174);
 A.equal((await fetch('http://127.0.0.1:'+ephemeral+'/')).status,200);
 const counters=get(fallback);fallback.send('save');cov.merge((await counters).cov);
} finally {
 if(fallback.exitCode===null&&fallback.signalCode===null){const done=require('node:events').once(fallback,'exit');fallback.kill();await done;}
}
const opaque=await fetch(shippedBase+'/loopback-fixture.data');A.equal(opaque.status,200);A.equal(opaque.headers.get('content-type'),'application/octet-stream');A.equal(await opaque.text(),'opaque bytes');
const url=shippedBase;browser=await chromium.launch(process.env.CHROMIUM_EXECUTABLE ? {executablePath:process.env.CHROMIUM_EXECUTABLE} : {});const page=await browser.newPage({viewport:{width:1440,height:1000},acceptDownloads:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>r.request().url().startsWith(url+'/')?r.continue():r.abort());
await page.goto(url);const l=s=>page.locator(s),click=s=>l(s).click(),key=k=>page.keyboard.press(k),text=s=>l(s).textContent(),download=async s=>{const p=page.waitForEvent('download');await click(s);const d=await p;return {name:d.suggestedFilename(),bytes:fs.readFileSync(await d.path())};};

A.ok(await l('#waveform').isVisible());await click('#help');A.ok(await l('#guide').isVisible());await click('#close-guide');await click('#clear-selection');await click('#rewind');
const box=await l('#wave-area').boundingBox();await page.mouse.move(box.x+box.width*.2,box.y+box.height*.5);await page.mouse.down();await page.mouse.move(box.x+box.width*.52,box.y+box.height*.5,{steps:6});await page.mouse.up();
A.ok(Number(await l('#selection-end').inputValue())>Number(await l('#selection-start').inputValue()));
await click('#loop');await click('#play');await page.waitForFunction(()=>document.querySelector('#stop').disabled===false);var phasePosition=await l('#position').textContent();await page.waitForFunction(prev=>document.querySelector('#position').textContent!==prev,phasePosition);await l('#volume').evaluate(e=>{e.value='20';e.dispatchEvent(new Event('input'));});await click('#loop');await click('#stop');await key('Escape');
await click('#zoom-in');await l('#view-scroll').evaluate(e=>{e.value='600';e.dispatchEvent(new Event('input'));});await click('#zoom-out');await click('#fit');
for(const action of ['silence','reverse','fadeIn','fadeOut','normalize','delete','trim']){await click('[data-edit='+action+']');await click('#undo');}await click('#redo');await click('#undo');
await l('#gain').evaluate(e=>{e.value='6';e.dispatchEvent(new Event('input'));});await click('#apply-gain');
await l('#selection-start').fill('1');await l('#selection-start').press('Tab');await l('#selection-end').fill('3');await l('#selection-end').press('Tab');A.equal(await l('#selection-end').inputValue(),'3.000');
await l('#export-name').fill('Wave QA');await l('#export-selection').check();const wav=await download('#export');A.equal(wav.bytes.subarray(0,4).toString(),'RIFF');
await click('#demo');await click('#cancel-replace');await click('#demo');await click('#confirm-replace');await l('#file').setInputFiles({name:'qa-clip.wav',mimeType:'audio/wav',buffer:wav.bytes});await page.waitForFunction(()=>document.querySelector('body').innerText.includes('Opened qa-clip'));
await l('#file').setInputFiles({name:'bad.wav',mimeType:'audio/wav',buffer:Buffer.from('invalid')});await page.waitForFunction(()=>document.querySelector('body').innerText.includes('Could not open'));

await l('#wave-area').click({position:{x:3,y:40}});await click('#rewind');await l('#selection-end').fill('0.20');await l('#selection-end').press('Tab');await click('#play');await page.waitForFunction(()=>document.querySelector('#stop').disabled===true);
await page.evaluate(()=>document.activeElement.blur());await key('Control+a');await key('Control+z');await key('Control+Shift+z');await key('Control+y');await key('Space');await page.waitForFunction(()=>document.querySelector('#stop').disabled===false);var phasePosition=await l('#position').textContent();await page.waitForFunction(prev=>document.querySelector('#position').textContent!==prev,phasePosition);await key('Escape');
await click('#select-all');
const startField=l('#selection-start'), endField=l('#selection-end');
const fullEnd=await endField.inputValue();
await startField.fill(fullEnd);
await startField.press('Tab');
await startField.fill('');
A.equal(await startField.getAttribute('aria-invalid'),'true');
A.equal(await endField.inputValue(),fullEnd);
await startField.press('Tab');
A.equal(await startField.inputValue(),fullEnd);
await l('#export-selection').check();
A.ok(await l('#export').isDisabled());
await click('#select-all');
A.ok(await l('#export').isEnabled());
await l('#gain').evaluate(e=>{e.value='6';e.dispatchEvent(new Event('input'));});
await click('#apply-gain');
await click('#demo');
A.ok(await l('#replace-dialog').isVisible());
await key('Escape');
A.ok(!(await l('#replace-dialog').isVisible()));
A.equal(await text('#status'),'Kept your current audio.');
await l('#export-selection').uncheck();const whole=await download('#export');A.equal(whole.bytes.subarray(0,4).toString(),'RIFF');await page.setViewportSize({width:720,height:850});await click('#select-all');A.deepEqual(errors,[]);
// Exercise ordinary UI guardrails through the browser, without changing app code.
await l('#file').setInputFiles([]);
const oversized=Buffer.alloc(25*1024*1024+1);
await l('#file').setInputFiles({name:'large.wav',mimeType:'audio/wav',buffer:oversized});
A.match(await text('#status'),/larger than 25 MB/);
await l('#volume').evaluate(e=>{e.value='35';e.dispatchEvent(new Event('input'));});
A.equal(await text('#volume-value'),'35%');
await l('#gain').evaluate(e=>{e.value='-6';e.dispatchEvent(new Event('input'));});
A.equal(await text('#gain-value'),'-6 dB');
await click('#clear-selection');await click('#zoom-in');await click('#rewind');
await page.mouse.click(box.x+20,box.y+20,{button:'right'});
await l('#selection-start').focus();await key('Space');
A.ok(await l('#stop').isDisabled());
await page.mouse.move(box.x+20,box.y+20);
await l('#wave-area').hover();
await click('#fit');
await click('#select-all');
A.ok(await l('[data-edit=delete]').isDisabled());
await l('#gain').evaluate(e=>{e.value='24';e.dispatchEvent(new Event('input'));});
await click('#apply-gain');
A.match(await text('#status'),/full scale/);
A.match(await text('#peak-readout'),/CLIPPING/);
await click('#select-all');await click('[data-edit=silence]');
A.match(await text('#peak-readout'),/−∞/);
await click('#undo');
await page.evaluate(()=>{
 const e=new Event('beforeunload',{cancelable:true});
 if(window.dispatchEvent(e))throw Error('edited clip did not request a leave warning');
});
await click('#clear-selection');await click('#play');
await page.waitForFunction(()=>!document.querySelector('#stop').disabled);
await click('#play');
A.match(await text('#status'),/^Paused at /);
await l('#waveform').evaluate(e=>e.style.display='none');
await click('#fit');
await l('#waveform').evaluate(e=>e.style.display='');
A.deepEqual(errors,[]);
cov.merge(await page.evaluate(()=>globalThis.__coverage__));

const limited=await browser.newPage({viewport:{width:1440,height:1000}});
try {
 await limited.route('**/*',r=>r.request().url().startsWith(url+'/')?r.continue():r.abort());
 await limited.addInitScript(()=>{window.AudioContext=undefined;window.webkitAudioContext=undefined;});
 await limited.goto(url);
 A.equal(await limited.evaluate(()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true}))),true);
 await limited.locator('#play').click();
 A.match(await limited.locator('#status').textContent(),/Playback unavailable: This browser does not support Web Audio/);
 cov.merge(await limited.evaluate(()=>globalThis.__coverage__));
}finally{await limited.close();}

const mono=await browser.newPage({viewport:{width:1440,height:1000}});
try {
 await mono.route('**/*',r=>r.request().url().startsWith(url+'/')?r.continue():r.abort());
 await mono.goto(url);
 const wave=Buffer.alloc(44+1600);wave.write('RIFF',0);wave.writeUInt32LE(wave.length-8,4);
 wave.write('WAVEfmt ',8);wave.writeUInt32LE(16,16);wave.writeUInt16LE(1,20);
 wave.writeUInt16LE(1,22);wave.writeUInt32LE(8000,24);wave.writeUInt32LE(16000,28);
 wave.writeUInt16LE(2,32);wave.writeUInt16LE(16,34);wave.write('data',36);wave.writeUInt32LE(1600,40);
 await mono.locator('#file').setInputFiles({name:'silence.wav',mimeType:'audio/wav',buffer:wave});
 await mono.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Opened silence.'));
 A.match(await mono.locator('#clip-meta').textContent(),/^Mono/);
 A.match(await mono.locator('#export-info').textContent(),/mono/);
 A.equal(await mono.locator('#channel-label').textContent(),'MONO');
 A.equal(await mono.locator('.right-channel').isHidden(),true);
 cov.merge(await mono.evaluate(()=>globalThis.__coverage__));
}finally{await mono.close();}
// Model decoder metadata before PCM allocation, as large or unsupported files
// must leave the current clip intact and return the editor to a usable state.
const decoder=await browser.newPage({viewport:{width:1440,height:1000}});
try {
 await decoder.route('**/*',r=>r.request().url().startsWith(url+'/')?r.continue():r.abort());
 await decoder.addInitScript(()=>{
  AudioContext.prototype.decodeAudioData=function(bytes){
   return new Promise((resolve,reject)=>{
    window.finishDecode=()=>{
     const type=new Uint8Array(bytes)[0];
     if(type===4){reject(new Error('Decoder interrupted.'));return;}
     resolve({numberOfChannels:type===1?6:2,duration:type===2?181:179,length:type===3?9000000:8000,
      getChannelData(){throw new Error('Rejected audio must not be copied');}});
    };
   });
  };
 });
 await decoder.goto(url);
 for(const [kind,message] of [[1,'Only mono and stereo audio are supported.'],[2,'Choose audio that is 3 minutes or shorter.'],[3,'Decoded audio exceeds the 64 MiB limit.'],[4,'Decoder interrupted.']]){
  await decoder.evaluate(()=>{delete window.finishDecode;});
  await decoder.locator('#file').setInputFiles({name:'example.wav',mimeType:'audio/wav',buffer:Buffer.from([kind])});
  await decoder.waitForFunction(()=>typeof window.finishDecode==='function');
  A.equal(await decoder.locator('#play').isDisabled(),true);
  A.equal(await decoder.locator('#export').isDisabled(),true);
  await decoder.locator('body').press('Space');
  A.match(await decoder.locator('#status').textContent(),/^Opening example/);
  await decoder.evaluate(()=>window.finishDecode());
  await decoder.waitForFunction(text=>document.querySelector('#status').textContent==='Could not open this audio. '+text,message);
  A.equal(await decoder.locator('#clip-name').textContent(),'Daylight study');
  A.equal(await decoder.locator('#play').isEnabled(),true);
  A.equal(await decoder.locator('#file').inputValue(),'');
 }
 cov.merge(await decoder.evaluate(()=>globalThis.__coverage__));
}finally{await decoder.close();}

// A stale async resume must not start playback after the user changes selection.
const playback=await browser.newPage({viewport:{width:1440,height:1000}});
try {
 await playback.route('**/*',r=>r.request().url().startsWith(url+'/')?r.continue():r.abort());
 await playback.addInitScript(()=>{
  const resume=AudioContext.prototype.resume;
  AudioContext.prototype.resume=function(){
   const resumed=resume.call(this);
   return new Promise(resolve=>{window.finishResume=()=>resumed.then(resolve);});
  };
 });
 await playback.goto(url);
 await playback.locator('#play').click();
 await playback.waitForFunction(()=>typeof window.finishResume==='function');
 await playback.locator('#clear-selection').click();
 await playback.evaluate(()=>window.finishResume());
 A.match(await playback.locator('#status').textContent(),/^Cursor at /);
 A.equal(await playback.locator('#stop').isDisabled(),true);
 const point=await playback.locator('#wave-area').boundingBox();
 await playback.mouse.move(point.x+100,point.y+30);
 await playback.mouse.down();
 await playback.mouse.move(point.x+102,point.y+30);
 await playback.mouse.up();
 A.match(await playback.locator('#status').textContent(),/^Cursor placed/);
 A.equal(await playback.locator('#apply-gain').isDisabled(),true);
 // Cancellation can arrive after mouse capture was already released.
 await playback.locator('#wave-area').evaluate(wave=>{
  wave.addEventListener('pointerdown',e=>{
   wave.releasePointerCapture(e.pointerId);
   wave.dispatchEvent(new PointerEvent('pointercancel',{pointerId:e.pointerId}));
  },{once:true});
 });
 await playback.mouse.click(point.x+115,point.y+30);
 A.match(await playback.locator('#status').textContent(),/^Cursor placed/);
 const volume=playback.locator('#volume');
 await volume.focus(); await volume.press('ArrowLeft');
 A.match(await playback.locator('#volume-value').textContent(),/^\d+%$/);
 cov.merge(await playback.evaluate(()=>globalThis.__coverage__));
}finally{await playback.close();}
const transport=await browser.newPage({viewport:{width:1440,height:1000}});
try {
 await transport.route('**/*',r=>r.request().url().startsWith(url+'/')?r.continue():r.abort());
 await transport.addInitScript(()=>{
  Object.defineProperty(window,'devicePixelRatio',{value:undefined,configurable:true});
  // Control only the clock read by the editor; Chromium still plays the buffer.
  // A known time on each side of the boundary proves wraparound without sleep.
  window.audioClock=0;
  Object.defineProperty(AudioContext.prototype,'currentTime',{get:()=>window.audioClock,configurable:true});
 });
 await transport.goto(url);
 const dimensions=await transport.locator('#waveform').evaluate(canvas=>[canvas.width,Math.round(canvas.getBoundingClientRect().width)]);
 A.equal(dimensions[0],dimensions[1]);
 const v=transport.locator('#volume');await v.focus();await v.press('ArrowRight');
 A.equal(await transport.locator('#volume-value').textContent(),(await v.inputValue())+'%');
 const a=transport.locator('#selection-start'), b=transport.locator('#selection-end');
 const end=await b.inputValue();
 await a.fill(end);await a.press('Tab');
 A.equal(await a.inputValue(),end);
 await transport.locator('#loop').click();
 await transport.locator('#play').click();
 await transport.waitForFunction(()=>document.querySelector('#status').textContent==='Looping the selected range.');
 A.equal(await transport.locator('#stop').isEnabled(),true);
 await transport.locator('#stop').click();
 await transport.locator('#select-all').click();
 await a.fill('0.100');await a.press('Tab');
 await b.fill('0.160');await b.press('Tab');
 await transport.locator('#rewind').click();
 A.equal(await transport.locator('#position').textContent(),'00:00.100');
 await transport.locator('#play').click();
 await transport.waitForFunction(()=>document.querySelector('#stop').disabled===false);
 await transport.evaluate(()=>{window.audioClock=0.040;});
 await transport.waitForFunction(()=>document.querySelector('#position').textContent==='00:00.140');
 // The range is 60 ms long: 70 ms elapsed wraps to 110 ms in the clip.
 await transport.evaluate(()=>{window.audioClock=0.070;});
 await transport.waitForFunction(()=>document.querySelector('#position').textContent==='00:00.110');
 A.equal(await transport.locator('#stop').isEnabled(),true);
 await transport.locator('#stop').click();
 cov.merge(await transport.evaluate(()=>globalThis.__coverage__));
}finally{await transport.close();}

const historyPage=await browser.newPage({viewport:{width:1440,height:1000}});
try {
 await historyPage.route('**/*',r=>r.request().url().startsWith(url+'/')?r.continue():r.abort());
 await historyPage.addInitScript(()=>{
  // A compressed source can legitimately decode to 48 MB of finite PCM.
  AudioContext.prototype.decodeAudioData=async function(){
   const channel=new Float32Array(12000000);channel[0]=0.25;
   return {numberOfChannels:1,duration:120,length:channel.length,sampleRate:100000,getChannelData:()=>channel};
  };
 });
 await historyPage.goto(url);
 await historyPage.locator('#file').setInputFiles({name:'long.wav',mimeType:'audio/wav',buffer:Buffer.from([0])});
 await historyPage.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Opened long.'));
 const end=historyPage.locator('#selection-end');
 await end.fill('0.100');await end.press('Tab');
 const silence=historyPage.locator('[data-edit=silence]');
 for(let i=0;i<3;i++) {
  await silence.click();
  A.equal(await historyPage.locator('#status').textContent(),'Silence applied.');
 }
 A.equal(await historyPage.locator('#history-count').textContent(),'2 undo steps');
 await historyPage.locator('#undo').click();await historyPage.locator('#undo').click();
 A.equal(await historyPage.locator('#undo').isDisabled(),true);
 A.equal(await historyPage.locator('#clip-state').textContent(),'EDITED');
 cov.merge(await historyPage.evaluate(()=>globalThis.__coverage__));
}finally{await historyPage.close();}

const result=get();shipped.send('save');cov.merge((await result).cov);
const summary=cov.getCoverageSummary().data, files=Object.fromEntries(names.map(n=>[n,cov.fileCoverageFor(n).toSummary().data]));const report={scope:names,statuses,tests,summary,files};if(coverageDir){fs.mkdirSync(coverageDir,{recursive:true});fs.writeFileSync(p.join(coverageDir,'coverage-summary.json'),JSON.stringify(report,null,2)+'\n');fs.writeFileSync(p.join(coverageDir,'coverage-final.json'),JSON.stringify(cov.toJSON(),null,2)+'\n');}
const rows=(name,data)=>'| '+name+' | '+data.lines.covered+'/'+data.lines.total+' ('+data.lines.pct+'%) | '+data.branches.covered+'/'+data.branches.total+' ('+data.branches.pct+'%) |';const table=['## Wave Room authored coverage (report only)','','| Scope | Lines | Branches |','| --- | ---: | ---: |',rows('Whole application',summary),...names.map(n=>rows(n,files[n])),'','Targets for comparison: 85% lines and 80% branches. Low coverage does not fail this job.',''].join('\n');console.log(table);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,table+'\n');
}finally{if(browser)await browser.close();if(shipped.exitCode===null&&shipped.signalCode===null){const done=require('node:events').once(shipped,'exit');shipped.kill();await done;}}}finally{fs.rmSync(stage,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
