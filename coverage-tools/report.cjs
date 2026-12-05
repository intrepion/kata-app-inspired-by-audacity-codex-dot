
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
put('bridge.cjs',[ "const http=require('node:http'),fs=require('node:fs'),listen=http.Server.prototype.listen;",
"http.Server.prototype.listen=function(...args){this.once('listening',()=>process.send({port:this.address().port}));return listen.apply(this,args)};",
"process.on('message',()=>process.send({cov:globalThis.__coverage__}));"].join('\n'));
const shipped=cp.fork('server.mjs',[],{cwd:stage,execArgv:['--require','./bridge.cjs'],stdio:['ignore','pipe','pipe','ipc'],env:{...process.env,PORT:'0'}});
const get=()=>new Promise((r,j)=>{const t=setTimeout(()=>j(Error('server timed out')),8000);shipped.once('message',m=>{clearTimeout(t);r(m)});});
let server,browser;
try{
const {port}=await get(), shippedBase='http://127.0.0.1:'+port;

const statuses={};for(const n of ['/','/src/app.js','/favicon.svg','/missing'])statuses[n]=(await fetch(shippedBase+n)).status;

A.deepEqual(Object.values(statuses),[200,200,200,404]);A.equal((await fetch(shippedBase+'/styles.css')).status,200);A.equal((await fetch(shippedBase+'/',{method:'HEAD'})).status,200);A.equal((await fetch(shippedBase+'/',{method:'POST'})).status,405);
const url=shippedBase;browser=await chromium.launch();const page=await browser.newPage({viewport:{width:1440,height:1000},acceptDownloads:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>r.request().url().startsWith(url+'/')?r.continue():r.abort());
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
await l('#export-selection').uncheck();const whole=await download('#export');A.equal(whole.bytes.subarray(0,4).toString(),'RIFF');await page.setViewportSize({width:720,height:850});await click('#select-all');A.deepEqual(errors,[]);cov.merge(await page.evaluate(()=>globalThis.__coverage__));
const result=get();shipped.send('save');cov.merge((await result).cov);
const summary=cov.getCoverageSummary().data, files=Object.fromEntries(names.map(n=>[n,cov.fileCoverageFor(n).toSummary().data]));const report={scope:names,statuses,tests,summary,files};if(coverageDir){fs.mkdirSync(coverageDir,{recursive:true});fs.writeFileSync(p.join(coverageDir,'coverage-summary.json'),JSON.stringify(report,null,2)+'\n');fs.writeFileSync(p.join(coverageDir,'coverage-final.json'),JSON.stringify(cov.toJSON(),null,2)+'\n');}
const rows=(name,data)=>'| '+name+' | '+data.lines.covered+'/'+data.lines.total+' ('+data.lines.pct+'%) | '+data.branches.covered+'/'+data.branches.total+' ('+data.branches.pct+'%) |';const table=['## Wave Room authored coverage (report only)','','| Scope | Lines | Branches |','| --- | ---: | ---: |',rows('Whole application',summary),...names.map(n=>rows(n,files[n])),'','Targets for comparison: 85% lines and 80% branches. Low coverage does not fail this job.',''].join('\n');console.log(table);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,table+'\n');
}finally{if(browser)await browser.close();if(shipped.exitCode===null&&shipped.signalCode===null){const done=require('node:events').once(shipped,'exit');shipped.kill();await done;}}}finally{fs.rmSync(stage,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
