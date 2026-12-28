'use strict';
const {app,BrowserWindow,dialog}=require('electron'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),C=require('../src/core.cjs'),profile=require('./test-paths.cjs').profile(root,'v101-inprocess-'),shots=path.join(root,'screenshots-current');fs.mkdirSync(shots,{recursive:true});
process.argv.push('--paperdesk-test-profile='+profile);const store=new C.Store(profile);store.data.chats=[{id:'seed',title:'空间光通信研究笔记',messages:Array.from({length:8},(_,i)=>[{id:'q'+i,role:'user',content:'历史问题 '+i},{id:'a'+i,role:'assistant',status:'complete',provider:'deepseek',content:'## 研究回答\n\n'+('模型分析与实验结果。\n\n'.repeat(15))}]).flat(),updatedAt:Date.now()}];store.save();
let win;const checks=[],errors=[];let savePath,openPaths,requests=[],deferReply=false,releaseReply;
dialog.showSaveDialog=async()=>({canceled:false,filePath:savePath});dialog.showOpenDialog=async()=>({canceled:false,filePaths:openPaths});
globalThis.fetch=async(url,options={})=>{const u=new URL(url);requests.push({path:u.pathname,body:options.body?JSON.parse(options.body):null});
 if(u.pathname.includes('/organization/usage/completions'))return new Response(JSON.stringify({data:[{results:[{input_tokens:120,output_tokens:30,num_model_requests:4}]}],has_more:false}));
 if(u.pathname==='/v1/organization/costs')return new Response(JSON.stringify({data:[{results:[{amount:{value:.12,currency:'usd'}}]}],has_more:false}));
 if(u.pathname==='/user/balance')return new Response(JSON.stringify({is_available:true,balance_infos:[{currency:'CNY',total_balance:'12.34'}]}));
 if(requests.at(-1).body?.messages?.[0]?.content?.includes('生活类比')){
   return Response.json({choices:[{message:{content:'研究人员用两组光脉冲测量频率差，就像对比两把刻度略有差异的尺子。尺子只用来说明差值，光脉冲还涉及相位。'},finish_reason:'stop'}]});
 }
 if(u.pathname==='/v1/chat/completions'||u.pathname==='/chat/completions'){if(deferReply)await new Promise(r=>releaseReply=r);return new Response(JSON.stringify({usage:{prompt_tokens:80,completion_tokens:40,prompt_tokens_details:{cached_tokens:10}},choices:[{message:{content:'## 新回答\n\n'+('这是长回答，用于验证阅读位置。\n\n'.repeat(50))},finish_reason:'stop'}]}));}throw Error('Unexpected mock request');};
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const js=code=>win.webContents.executeJavaScript(code);
const state=()=>js('window.desk.call("get-state")');
async function wait(code){for(let i=0;i<300;i++){if(await js(code))return;await pause(50);}throw Error('Timed out: '+code);}
async function click(selector){await js(`document.querySelector(${JSON.stringify(selector)}).click()`);await pause(80);}
async function fill(selector,value,event='input'){await js(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event(${JSON.stringify(event)},{bubbles:true}));})()`);await pause(80);}
async function shot(name){await pause(350);fs.writeFileSync(path.join(shots,name),(await win.webContents.capturePage()).toPNG());}
async function check(name,fn){await fn();checks.push(name);console.log('PASS '+name);}
app.on('browser-window-created',(_e,w)=>{if(win)return;win=w;w.webContents.on('console-message',(_e,...args)=>{if(args[0]===3)errors.push(String(args[1]));if(String(args).includes('Error'))console.log('RENDER',String(args));});w.webContents.once('did-finish-load',()=>run().catch(async e=>{console.error(e);await shot('v101-direct-failure.png').catch(()=>{});app.exit(1);}));});
async function run(){await wait('!!document.querySelector(".nav")');
 await check('sidebar stays fixed and the shell starts at the viewport top on every page',async()=>{for(const view of ['inbox','reading','quick','ideas','settings']){await click('[data-view="'+view+'"]');const box=await js(`(()=>{const side=document.querySelector('#app>.sidebar'),shell=document.querySelector('#app>.shell'),heading=document.querySelector('.page-heading'),s=side.getBoundingClientRect(),m=shell.getBoundingClientRect();return {position:getComputedStyle(side).position,sideTop:s.top,sideBottom:s.bottom,shellTop:m.top,shellLeft:m.left,sideRight:s.right,headingTop:heading.getBoundingClientRect().top,scrollY,viewport:innerHeight};})()`);assert.equal(box.position,'fixed',view);assert(Math.abs(box.sideTop)<1&&Math.abs(box.shellTop)<1,view+JSON.stringify(box));assert(Math.abs(box.sideBottom-box.viewport)<1,view+JSON.stringify(box));assert(box.shellLeft>=box.sideRight-1,view+JSON.stringify(box));assert.equal(box.scrollY,0,view);assert(box.headingTop<130,view+JSON.stringify(box));}await click('[data-view="reading"]');await shot('v101-layout-fixed-empty.png');});
 await check('GPT and Admin keys are encrypted and excluded from renderer snapshots',async()=>{await click('[data-view="settings"]');await fill('#deepseek-key','ds-test-only');await fill('#gpt-key','gpt-test-only');await fill('#gpt-admin-key','admin-test-only');await click('[data-action="save-settings"]');await wait('(async()=> (await window.desk.call("get-state")).hasGptAdminKey)()');const s=await state();assert(s.hasGptKey&&s.hasDeepseekKey&&s.hasGptAdminKey);assert(!JSON.stringify(s).includes('admin-test-only'));});
 await check('DS/GPT switching and long answers preserve the reading position',async()=>{await click('[data-view="quick"]');await click('.chat-open');await fill('#chat-provider','gpt','change');await fill('#chat-input','新的光通信问题');deferReply=true;await click('[data-action="send-chat"]');await wait('!!document.querySelector(".chat-message .spinner")');await js('document.querySelector(".chat-messages").scrollTop=200');const before=await js('document.querySelector(".chat-messages").scrollTop');deferReply=false;releaseReply();await wait('!document.querySelector(".chat-message .spinner")');await pause(100);const after=await js('document.querySelector(".chat-messages").scrollTop');assert(Math.abs(after-before)<3,{before,after});assert.equal(requests.find(r=>r.body).path,'/v1/chat/completions');await shot('v101-quick-search.png');});
 async function exportUI(format,name){savePath=path.join(profile,name);await click('[data-action="chat-export-dialog"]');await fill('#chat-export-format',format,'change');await click('[data-action="chat-export-confirm"]');await wait('!document.querySelector(".modal")');assert(fs.existsSync(savePath));return savePath;}
 let pdf;
 await check('question-only MD, full MD and PDF exports contain the requested saved content',async()=>{const count=requests.length;const q=await exportUI('questions-md','questions.md'),a=await exportUI('answers-md','answers.md');assert(!fs.readFileSync(q,'utf8').includes('模型分析'));assert(fs.readFileSync(a,'utf8').includes('模型分析'));pdf=await exportUI('answers-pdf','answers.pdf');const bytes=fs.readFileSync(pdf);assert(bytes.includes(Buffer.from('/Outlines')));assert(bytes.includes(Buffer.from('/Subtype /Link')));assert.equal(requests.length,count);});
 await check('local PDF analysis, three modes and starred analysis reopen',async()=>{
   await click('[data-view="reading"]');
   assert(await js('document.querySelector(".sidebar").textContent.includes("资料存档")'));
   await fill('#reading-provider','gpt','change');
   assert(await js('!!document.querySelector("#reading-visual")'));
   await fill('#reading-provider','deepseek','change');
   await fill('#theory-provider','gpt','change');
   assert(await js('!document.querySelector("#reading-visual")'));
   await shot('v108-providers.png');
   const bytes=fs.readFileSync(pdf).toString('base64');
   await js("(()=>{const dt=new DataTransfer();dt.items.add(new File([Uint8Array.from(atob('"+bytes+"'),c=>c.charCodeAt(0))],'test.pdf',{type:'application/pdf'}));const el=document.querySelector('#reading-file');el.files=dt.files;el.dispatchEvent(new Event('change',{bubbles:true}));})()");
   await click('[data-action="reading-start"]');
   await wait('!!document.querySelector(".reading-report,.reading-error")');
   assert.equal(await js('document.querySelector(".reading-error")?.textContent||""'),'');
   assert.equal(await js('document.querySelectorAll(".reading-tabs button").length'),3);
   assert(await js('document.querySelector(".reading-overview").textContent.includes("尺子")'));
   assert.equal(await js('document.querySelector("[data-tab=technical]").textContent'),'论文解读');
   assert(await js('!document.querySelector(".view-reading .page-heading p")'));
   await click('[data-tab="experiments"]');await click('[data-action="reading-star"]');
   await click('.nav[data-view="saved"]');await click('.reading-item');
   assert.equal((await state()).readings[0].starred,true);
   assert.equal((await state()).readings[0].technicalProvider,'gpt');
   assert.equal((await state()).readings[0].provider,'deepseek');
   assert.equal(requests.filter(r=>r.body).at(-1).path,'/v1/chat/completions');
   await shot('v108-analysis.png');
 });
 await check('GPT local tokens and organization costs use read-only queries',async()=>{const count=requests.filter(r=>r.body).length;await click('[data-action="api-balance"]');await wait('document.querySelector(".modal").textContent.includes("USD 0.1200")');const text=await js('document.querySelector(".modal").textContent');const geometry=await js("(()=>{const d=document.querySelector('.modal').getBoundingClientRect(),b=document.querySelector('[data-action=\"refresh-balance\"]').getBoundingClientRect();return {count:document.querySelectorAll('.modal').length,right:d.right-b.right,bottom:d.bottom-b.bottom};})()");assert.equal(geometry.count,1);assert(geometry.right>=12&&geometry.bottom>=12);await js("document.querySelector('.modal').dataset.testIdentity='same'");await click('[data-action="refresh-balance"]');await wait("!document.querySelector('[data-action=\"refresh-balance\"]').disabled");assert.equal(await js("document.querySelector('.modal').dataset.testIdentity"),'same');assert(text.includes('160'));assert(text.includes('120'));assert.equal(requests.filter(r=>r.body).length,count);await shot('v101-api-usage.png');await click('[data-action="modal-close"]');});
 await check('refresh stays visible at the lower right while the usage cards scroll',async()=>{
   win.setSize(440,500);
   await click('[data-action="api-balance"]');
   await wait('!!document.querySelector(".balance-modal-footer button:enabled")');
   const geometry=await js(`(()=>{
     const modal=document.querySelector('.balance-modal').getBoundingClientRect();
     const body=document.querySelector('.balance-modal-body');
     const button=document.querySelector('[data-action="refresh-balance"]');
     const rect=button.getBoundingClientRect();
     body.scrollTop=body.scrollHeight;
     return {width:rect.width,height:rect.height,top:rect.top,after:button.getBoundingClientRect().top,
       right:modal.right-rect.right,bottom:modal.bottom-rect.bottom,visible:rect.bottom<=innerHeight,
       overlap:body.getBoundingClientRect().bottom>rect.top};
   })()`);
   assert(geometry.width>=100&&geometry.height>=35);
   assert(geometry.bottom>=12&&geometry.bottom<32&&geometry.right>=12&&geometry.right<32);
   assert(geometry.visible&&!geometry.overlap);
   assert.equal(geometry.top,geometry.after);
   await click('[data-action="modal-close"]');
   win.setSize(1370,900);
 });
 await check('analysis and token totals persist without saving PDF bytes',async()=>{const s=new C.Store(profile);assert(s.data.readings[0].starred);assert.equal(s.data.readings[0].title,'test');assert(s.data.readings[0].pages>0);assert.equal(s.data.gptUsage.reduce((n,row)=>n+row.inputTokens,0),160);});
 await check('ordinary text is neutral, saved author pairs fill both fields and remain red',async()=>{
   await click('[data-view="settings"]');
   await fill('#settings-author-name','Temporary author');
   await fill('#settings-author-school','University B');
   assert.equal(await js('getComputedStyle(document.querySelector("#settings-author-name")).color'),'rgb(0, 0, 0)');
   await click('[data-action="saved-authors"]');
   await fill('#saved-author-name','Ming Li');
   await fill('#saved-author-school','University A');
   const color=selector=>js('getComputedStyle(document.querySelector('+JSON.stringify(selector)+')).color');
   assert.equal(await color('#saved-author-name'),'rgb(0, 0, 0)');
   assert.equal(await color('#saved-author-school'),await color('#saved-author-name'));
   await click('[data-action="saved-author-save"]');
   await wait('!!document.querySelector(".saved-author-pair")');
   const saved=new C.Store(profile).data.settings;
   assert.equal(saved.savedAuthors[0].name,'Ming Li');
   assert.equal(saved.authorName,'');
   assert.equal(await color('.saved-author-pair strong'),'rgb(191, 39, 56)');
   await shot('v110-saved-authors.png');
   await click('[data-action="saved-author-fill"]');
   assert.equal(await js('document.querySelector("#settings-author-name").value'),'Ming Li');
   assert.equal(await js('document.querySelector("#settings-author-school").value'),'University A');
   assert.equal(await color('#settings-author-name'),'rgb(191, 39, 56)');
   await click('[data-action="toggle-theme"]');
   win.setSize(420,760);
   await click('[data-action="saved-authors"]');
   assert.equal(await color('.saved-author-pair strong'),'rgb(255, 141, 150)');
   assert.notEqual(await color('#saved-author-school'),await color('.saved-author-pair strong'));
   assert(await js('document.querySelector(".modal").scrollWidth<=document.querySelector(".modal").clientWidth+1'));
   await shot('v110-narrow-dark.png');
   await click('[data-action="modal-close"]');
   win.setSize(1370,900);
 });
 await check('Chinese and English dark/narrow layouts have no document overflow',async()=>{await js('window.desk.call("appearance",{theme:"dark",fontSize:16})');for(const size of [[960,850],[600,780],[420,760]]){win.setSize(...size);await pause(100);for(const view of ['quick','reading']){await click('[data-view="'+view+'"]');assert(await js('document.documentElement.scrollWidth<=innerWidth+1'),view+' overflow '+size);}}await shot('v101-narrow-dark.png');win.setSize(1370,900);await click('[data-action="language"]');await click('[data-view="reading"]');await shot('v101-reading-english.png');});
 await check('start over keeps the active chat, draft, search and history',async()=>{
   await click('[data-view="quick"]');
   await fill('#chat-input','未发送的草稿');await fill('#chat-search','空间光');
   const before=await state();
   await click('[data-action="reset-dialog"]');await click('[data-action="reset-confirm"]');
   await wait('!!document.querySelector(".view-inbox")');
   await click('[data-view="quick"]');
   assert.deepEqual((await state()).chats,before.chats);
   assert.equal((await state()).settings.savedAuthors[0].school,'University A');
   assert.equal(await js('document.querySelector("#chat-input").value'),'未发送的草稿');
   assert.equal(await js('document.querySelector("#chat-search").value'),'空间光');
   assert.equal(await js('document.querySelector(".chat-messages").dataset.chatId'),'seed');
   assert.equal(await js('document.querySelector("#chat-provider").value'),'gpt');
 });
 assert.deepEqual(errors,[]);fs.writeFileSync(path.join(shots,'v101-direct-verification.json'),JSON.stringify({version:require('../package.json').version,runtime:process.versions.electron,checks,errors,profile},null,2));console.log('PASS '+checks.length+' in-process desktop checks on Electron '+process.versions.electron);app.quit();
}
setTimeout(()=>{console.error('Desktop verification timed out.');app.exit(1);},120000).unref();
require('../src/main.cjs');
