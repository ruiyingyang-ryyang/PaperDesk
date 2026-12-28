const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const {JSDOM}=require('jsdom');const C=require('../src/core.cjs');
const settle=()=>new Promise(r=>setTimeout(r,10));
test('UI: balance refresh reuses one dialog, rejects duplicate requests and stays closed after completion',async()=>{const f=await fixture();try{
 let count=0;const pending=[],original=f.w.desk.call;f.w.desk.call=(name,...args)=>name==='api-balance'?(count++,new Promise(resolve=>pending.push(resolve))):original(name,...args);
 const result=()=>({deepseek:{configured:false},serpapi:{configured:false},gpt:{configured:false,local:{requests:0,reportedRequests:0,inputTokens:0,outputTokens:0,cachedTokens:0}},checkedAt:Date.now()});
 await f.click('[data-action="api-balance"]');const backdrop=f.q('#modal-root>.modal-backdrop'),dialog=f.q('.modal');assert.equal(count,1);assert.equal(f.w.document.querySelectorAll('[role="dialog"]').length,1);assert(!f.q('#app .modal'));assert(f.q('.balance-modal-footer [data-action="refresh-balance"]'));assert(f.q('[data-action="refresh-balance"]').disabled);
 pending.shift()(result());await settle();assert.equal(f.q('.modal-backdrop'),backdrop);assert.equal(f.q('.modal'),dialog);assert(!f.q('[data-action="refresh-balance"]').disabled);
 await f.click('[data-action="refresh-balance"]');await f.click('[data-action="refresh-balance"]');assert.equal(count,2);f.push();assert.equal(f.q('.modal-backdrop'),backdrop);assert.equal(f.q('.modal'),dialog);assert.equal(f.w.document.querySelectorAll('.modal').length,1);
 await f.click('[data-action="modal-close"]');pending.shift()(result());await settle();assert.equal(f.w.document.querySelectorAll('.modal').length,0);assert.equal(f.q('#modal-root').childElementCount,0);
 }finally{f.dom.window.close();}});
test('UI: quick export options, independent provider and reading position survive state refreshes',async()=>{const f=await fixture();try{
 f.state.chats=[{id:'c1',title:'first',messages:[{id:'q1',role:'user',content:'question'},{id:'a1',role:'assistant',provider:'deepseek',status:'complete',content:'answer'}],updatedAt:Date.now()},{id:'c2',title:'second',messages:[{id:'q2',role:'user',content:'other'}],updatedAt:Date.now()}];f.push();await f.click('[data-view="quick"]');await f.click('.chat-open[data-id="c1"]');await f.change('#chat-provider','gpt');assert.equal(f.state.settings.chatProvider,'gpt');assert.equal(f.q('.chat-message.assistant .message-role').textContent,'DeepSeek');
 f.q('.chat-messages').scrollTop=431;f.push();assert.equal(f.q('.chat-messages').scrollTop,431);await f.click('[data-action="chat-export-dialog"]');assert.equal(f.q('#chat-export-scope').value,'current');assert.equal(f.q('#chat-export-format').options.length,3);await f.change('#chat-export-format','answers-pdf');await f.click('[data-action="chat-export-confirm"]');assert.deepEqual(JSON.parse(JSON.stringify(f.calls.find(c=>c[0]==='chat-export')[1])),{id:'c1',scope:'current',format:'answers-pdf'});await f.click('.chat-open[data-id="c2"]');assert.equal(f.q('.chat-messages').scrollTop,0);
 }finally{f.dom.window.close();}});
test('UI: removed favorite-paper collection has no navigation or PDF actions and preserves legacy data in state',async()=>{const f=await fixture();try{
 f.state.favoritePapers=[{id:'a'.repeat(64),title:'Legacy PDF',tag:'topic',important:true,highlights:[{page:2,quote:'saved mark'}]}];f.push();assert.equal(f.w.document.querySelector('[data-view="favorites"]'),null);assert.equal(f.w.document.querySelector('[data-action^="favorite-"]'),null);assert.equal(f.state.favoritePapers[0].highlights[0].quote,'saved mark');
 }finally{f.dom.window.close();}});
async function fixture(){const dom=new JSDOM('<html><body><div id="app"></div><div id="toast"></div></body></html>',{runScripts:'outside-only'});const w=dom.window;const listeners={};const calls=[];const state={settings:{groups:[[],[],[]],journals:[],maxPages:50,language:'zh',enrich:true},papers:[],runs:[],hasSerpKey:false,hasDeepseekKey:false,running:false,nextRun:Date.now(),timezone:'Asia/Shanghai'};w.desk={on:(n,f)=>listeners[n]=f,call:async(n,...args)=>{calls.push([n,...args]);if(n==='get-state'||n==='reset-app')return structuredClone(state);if(n==='idea-delete'){require('../src/ideas.cjs').deleteIdea(state.ideas,args[0]);listeners.state?.(structuredClone(state));return structuredClone(state);}if(n==='idea-save'){state.ideas||=[];return require('../src/ideas.cjs').saveIdea(state.ideas,args[0]);}if(n==='rename-group'){C.renameGroup(state,args[0]);listeners.state?.(structuredClone(state));return structuredClone(state);}if(n==='workspace-panel'){state.settings.panelsCollapsed||={};state.settings.panelsCollapsed[args[0].view]=args[0].collapsed;listeners.state?.(structuredClone(state));return structuredClone(state);}if(n==='chat-provider'){state.settings.chatProvider=args[0];return structuredClone(state);}if(n==='favorite-update'){Object.assign(state.favoritePapers.find(p=>p.id===args[0].id),args[0]);return structuredClone(state);}if(n==='language'){state.settings.language=args[0];listeners.state?.(structuredClone(state));}if(n==='paper-update'){Object.assign(state.papers.find(p=>p.id===args[0].id),args[0]);listeners.state?.(structuredClone(state));}if(n==='save-settings'){Object.assign(state.settings,args[0]);listeners.state?.(structuredClone(state));}return true;}};w.eval(fs.readFileSync(require.resolve('../src/controls.js'),'utf8') + fs.readFileSync(require.resolve('../src/paper-filters.js'),'utf8') + fs.readFileSync(require.resolve('../src/workspace.js'),'utf8') + fs.readFileSync(require.resolve('../src/v101.js'),'utf8') + fs.readFileSync(require.resolve('../src/dialogs.js'),'utf8') + fs.readFileSync(require.resolve('../src/reading.js'),'utf8') + fs.readFileSync(require.resolve('../src/saved-authors.js'),'utf8') + fs.readFileSync(require.resolve('../src/ui.js'),'utf8'));await settle();const q=s=>w.document.querySelector(s);const click=async s=>{assert(q(s),'missing selector '+s);q(s).click();await settle();};const input=(s,v)=>{q(s).value=v;q(s).dispatchEvent(new w.Event('input',{bubbles:true}));};const change=async(s,v)=>{q(s).value=v;q(s).dispatchEvent(new w.Event('change',{bubbles:true}));await settle();};return {dom,w,q,click,input,change,calls,state,push:()=>listeners.state(structuredClone(state))};}
test('UI: language switch, settings draft and cost estimate',async()=>{const f=await fixture();try{assert(f.w.document.body.textContent.includes('下一篇值得读'));await f.click('[data-action="language"]');assert(f.w.document.body.textContent.includes('Your next discovery'));await f.click('[data-view="settings"]');f.input('#group-0','model predictive control, valve');f.input('#journals','Nature\nScience');assert.equal(f.q('#cost').textContent,'200');f.input('#group-1','VALVE');assert.equal(f.q('#cost').textContent,'200');f.input('#serpapi-key','test-only');await f.click('[data-action="language"]');assert.equal(f.q('#serpapi-key').value,'test-only');await f.click('[data-action="save-settings"]');assert.deepEqual(Array.from(f.calls.find(x=>x[0]==='save-settings')[1].groups[0]),['model predictive control','valve']);}finally{f.dom.window.close();}});
test('UI: author settings explain grouped search and save grouped author conditions',async()=>{const f=await fixture();try{
 assert(!f.q('#author-name'));assert(!f.q('[data-action="author-search"]'));assert.match(f.q('.settings-hint').textContent,/检索设置/);

 await f.click('[data-view="settings"]');assert.match(f.q('.author-config .help').textContent,/用 & 连接同组共同作者/);assert.equal(f.q('#settings-author-name').getAttribute('placeholder'),null);assert.equal(f.q('#settings-author-school').getAttribute('placeholder'),null);assert.equal(f.q('#settings-author-mode'),null);
 f.input('#settings-author-name','Ming Li & Alice Chen');f.input('#settings-author-school','University A & University A');await f.click('[data-action="save-settings"]');assert.equal(f.calls.filter(c=>c[0]==='save-settings').length,1);
 assert.equal(f.state.settings.authorSchool,'University A & University A');assert(!f.q('#settings-author-name').hasAttribute('maxlength'));assert(!f.q('#settings-author-school').hasAttribute('maxlength'));
 await f.click('[data-action="language"]');assert.match(f.q('.author-config .help').textContent,/Join coauthors in the same group with &/);assert.equal(f.q('#settings-author-name').getAttribute('placeholder'),null);
 }finally{f.dom.window.close();}});
test('UI: old author query associations cannot display papers with the wrong institution',async()=>{const f=await fixture();try{
 const query={name:'Ming Li',school:'University A',role:'first'};f.state.hasSerpKey=true;f.state.papers=['University A','University A Hospital','University B'].map((school,i)=>C.normalizePaper({title:'Cached '+i,authors:[{name:'Ming Li',first:true}],authorDetails:[{name:'Ming Li',affiliations:[school]}],authorSearches:[query],authorVerification:i===1?[{...query,status:'unconfirmed'}]:[]}));f.push();assert.equal(f.w.document.querySelectorAll('.paper-card').length,3);
 Object.assign(f.state.settings,{authorName:'  Ming Li  ',authorSchool:' University A ',authorRole:'first'});f.push();await f.click('[data-action="run"]');assert.equal(f.w.document.querySelectorAll('.paper-card').length,2);assert(f.w.document.body.textContent.includes('待核实'));
 }finally{f.dom.window.close();}});
test('UI: author/tag filters, persisted star and tag actions',async()=>{const f=await fixture();try{f.state.papers=[C.normalizePaper({title:'Test A',journal:'Nature',authors:[{name:'Alice',first:true},{name:'Bob',corresponding:true}],starred:true,tags:['one']}),C.normalizePaper({title:'Test B',authors:['Carol'],starred:true,tags:['two']})];f.state.settings.journals=['Nature'];f.push();await f.click('[data-view="saved"]');assert.equal(f.w.document.querySelectorAll('.paper-card').length,2);await f.change('#author-filter','Bob');assert.equal(f.w.document.querySelectorAll('.paper-card').length,1);await f.click('.paper-card');assert.equal(f.q('.detail .author.first').textContent,'Alice');assert.equal(f.q('.detail .author.corresponding').textContent,'Bob ✉');f.input('#tags-input','research, valve');await f.click('[data-action="tags-save"]');assert.deepEqual(Array.from(f.state.papers[0].tags),['research','valve']);await f.click('.paper-card .star');assert.equal(f.state.papers[0].starred,false);}finally{f.dom.window.close();}});
test('UI: untrusted article text is escaped and unknown correspondence stays unknown',async()=>{const f=await fixture();try{f.state.papers=[C.normalizePaper({title:'Untrusted title',authors:['Alice','Bob'],snippet:'safe'})];f.state.papers[0].title='<img src=x onerror="alert(1)">';f.push();assert.equal(f.w.document.querySelectorAll('.paper-title img, .detail img').length,0);await f.click('.paper-card');assert.equal(f.w.document.querySelectorAll('.author.corresponding').length,0);assert(f.q('.detail').textContent.includes('来源未提供'));}finally{f.dom.window.close();}});
test('UI: group names update immediately and persist without saving other settings',async()=>{const f=await fixture();try{f.state.settings.groups=[['free space optical communication'],[],[]];f.push();await f.click('[data-view="settings"]');f.input('#group-name-0','空间链路');assert(f.q('#group-0').getAttribute('aria-label').includes('空间链路'));await f.click('.nav[data-view="inbox"]');assert.equal(f.state.settings.groupNames[0],'空间链路');assert(f.q('#group-filter').textContent.includes('空间链路'));assert(!f.calls.some(c=>c[0]==='save-settings'));}finally{f.dom.window.close();}});
test('UI: related research toolbars can collapse independently',async()=>{const f=await fixture();try{await f.click('[data-action="toggle-tools"]');assert(f.q('#research-tools').hidden);assert.equal(f.q('[data-action="toggle-tools"]').getAttribute('aria-expanded'),'false');await f.click('.nav[data-view="all"]');assert(!f.q('#research-tools').hidden);await f.click('[data-action="toggle-tools"]');assert(f.q('#research-tools').hidden);await f.click('.nav[data-view="inbox"]');assert(f.q('#research-tools').hidden);await f.click('[data-action="toggle-tools"]');assert(!f.q('#research-tools').hidden);assert(f.state.settings.panelsCollapsed.all);}finally{f.dom.window.close();}});
test('UI: quick search uses an Ask header and retains the welcome heading',async()=>{const f=await fixture();try{await f.click('[data-view="quick"]');assert.equal(f.q('.chat-panel-top h2').textContent,'提问');assert.equal(f.q('.chat-welcome h2').textContent,'从一个问题开始');}finally{f.dom.window.close();}});


test('UI: GPT settings survive navigation and writing sends source and multiple journals',async()=>{const f=await fixture();try{
 await f.click('[data-view="settings"]');f.input('#gpt-key','test-only');f.input('#gpt-model','gpt-4.1');await f.change('#ai-provider','gpt');await f.click('[data-action="save-settings"]');const config=f.calls.find(x=>x[0]==='save-settings')[1];assert.equal(config.aiProvider,'gpt');assert.equal(config.gptKey,'test-only');
 f.state.hasGptKey=true;f.push();await f.click('[data-view="writing"]');assert(f.q('.workspace-label').textContent);f.input('#writing-original','Source text.');f.input('#writing-journals','Nature Photonics; Science');await f.change('#writing-type','期刊');await f.click('[data-view="inbox"]');await f.click('[data-view="writing"]');assert.equal(f.q('#writing-original').value,'Source text.');await f.click('[data-action="writing-generate"]');const request=f.calls.find(x=>x[0]==='writing-generate')[1];assert.deepEqual(Array.from(request.journals),['Nature Photonics','Science']);assert.equal(request.original,'Source text.');assert.equal(request.type,'期刊');
 }finally{f.dom.window.close();}});
test('UI: opening a paper hides it immediately, keeps its reader open and can restore starred or unstarred reads',async()=>{const f=await fixture();try{
 f.state.papers=[C.normalizePaper({title:'Read hidden',read:true}),C.normalizePaper({title:'Read starred',read:true,starred:true}),C.normalizePaper({title:'Unread visible',abstract:'Full abstract'})];f.push();assert.equal(f.w.document.querySelectorAll('.paper-card').length,1);const id=f.state.papers[2].id;await f.click('.paper-card[data-id="'+id+'"]');assert.equal(f.q('[data-mode="ds"]').textContent,'AI');assert(f.q('.detail.is-selected'));await f.click('[data-action="detail-close"]');assert.equal(f.w.document.querySelectorAll('.paper-card').length,0);
 await f.click('[data-action="show-read"]');assert.equal(f.w.document.querySelectorAll('.paper-card').length,3);
 await f.click('.paper-card[data-id="'+id+'"]');await f.click('[data-action="mark-unread"]');await f.click('[data-action="show-read"]');
 assert.equal(f.w.document.querySelectorAll('.paper-card').length,1);assert.equal(f.q('.paper-card').dataset.id,id);
 }finally{f.dom.window.close();}});

test('UI: writing has three native types, removable multi-select presets and a scoped provider',async()=>{const f=await fixture();try{
 f.state.hasGptKey=true;f.state.hasDeepseekKey=true;f.state.settings.aiProvider='deepseek';f.state.settings.writing={journals:['Custom Journal'],type:'会议论文'};f.push();await f.click('[data-view="writing"]');
 assert.equal(f.q('#writing-type').tagName,'SELECT');assert.deepEqual(Array.from(f.q('#writing-type').options).map(o=>o.value),['期刊','会议','学位论文']);assert.equal(f.q('#writing-type').value,'会议');assert(!f.q('datalist'));assert(!f.q('.writing-options .help'));assert.equal(f.q('.writing-footer [role="status"]').textContent,'');
 assert.deepEqual(Array.from(f.w.document.querySelectorAll('.writing-journal-chip')).map(b=>b.textContent),['Nature Communications','Nature Photonics','Journal of Lightwave Technology']);
 f.input('#writing-original','Keep my text.');await f.click('[data-journal="Nature Communications"]');await f.click('[data-journal="Nature Photonics"]');assert.equal(f.q('#writing-journals').value,'Custom Journal; Nature Communications; Nature Photonics');assert.equal(f.w.document.querySelectorAll('.writing-journal-chip[aria-pressed="true"]').length,2);
 await f.click('[data-journal="Nature Communications"]');assert.equal(f.q('#writing-journals').value,'Custom Journal; Nature Photonics');f.input('#writing-journals','Nature Communications; nature communications; Optics, Research');assert.equal(f.q('[data-journal="Nature Communications"]').getAttribute('aria-pressed'),'true');assert.equal(f.q('[data-journal="Nature Photonics"]').getAttribute('aria-pressed'),'false');
 await f.change('#writing-type','学位论文');await f.change('#writing-provider','gpt');await f.click('[data-view="inbox"]');await f.click('[data-view="writing"]');assert.equal(f.q('#writing-provider').value,'gpt');assert.equal(f.q('#writing-original').value,'Keep my text.');await f.click('[data-action="writing-generate"]');let request=f.calls.filter(x=>x[0]==='writing-generate').at(-1)[1];assert.equal(request.provider,'gpt');assert.equal(request.type,'学位论文');assert.deepEqual(Array.from(request.journals),['Nature Communications','Optics, Research']);assert.equal(f.state.settings.aiProvider,'deepseek');
 await f.change('#writing-provider','deepseek');await f.change('#writing-type','会议');await f.click('[data-action="writing-generate"]');request=f.calls.filter(x=>x[0]==='writing-generate').at(-1)[1];assert.equal(request.provider,'deepseek');assert.equal(request.type,'会议');
 }finally{f.dom.window.close();}});
test('UI: writing checks the selected provider key even when the global provider is configured',async()=>{const f=await fixture();try{
 f.state.hasDeepseekKey=true;f.state.hasGptKey=false;f.push();await f.click('[data-view="writing"]');f.input('#writing-original','Text.');await f.change('#writing-provider','gpt');await f.click('[data-action="writing-generate"]');assert(!f.calls.some(c=>c[0]==='writing-generate'));assert(f.q('#toast').textContent.includes('GPT'));assert(f.q('#gpt-key'));
 }finally{f.dom.window.close();}});

test('UI: writing has three actions, sends the selected mode and language and preserves source text',async()=>{const f=await fixture();try{
 f.state.hasDeepseekKey=true;f.push();await f.click('[data-view="writing"]');
 assert.deepEqual(Array.from(f.w.document.querySelectorAll('.writing-actions button')).map(b=>b.textContent),['润色','翻译','润色与翻译']);assert(!f.q('.writing-page .writing-footer'));assert.equal(f.q('#writing-target').value,'en');
 f.input('#writing-original','原文数据为 99%。');await f.change('#writing-target','zh');
 for(const mode of ['polish','translate','polish-translate']){await f.click('[data-action="writing-generate"][data-mode="'+mode+'"]');const r=f.calls.filter(c=>c[0]==='writing-generate').at(-1)[1];assert.equal(r.mode,mode);assert.equal(r.targetLanguage,'zh');assert.equal(r.original,'原文数据为 99%。');}
 await f.click('[data-view="inbox"]');await f.click('[data-view="writing"]');assert.equal(f.q('#writing-original').value,'原文数据为 99%。');assert.equal(f.q('#writing-target').value,'zh');
 assert.equal(f.w.document.querySelectorAll('.sidebar-group').length,3);assert.deepEqual(Array.from(f.w.document.querySelectorAll('.sidebar-group')).map(g=>g.querySelectorAll('.nav').length),[3,2,2]);assert.equal(f.w.document.querySelectorAll('.sidebar-links .nav').length,2);
 }finally{f.dom.window.close();}});

test('UI: selected writing action follows each click while pending and after success or failure',async()=>{const f=await fixture();try{
 f.state.hasDeepseekKey=true;f.push();await f.click('[data-view="writing"]');f.input('#writing-original','Text.');
 const originalCall=f.w.desk.call;let pending;f.w.desk.call=async(n,...args)=>n==='writing-generate'?new Promise((resolve,reject)=>pending={resolve,reject}):originalCall(n,...args);
 for(const [i,mode] of ['polish','translate','polish-translate'].entries()){
  await f.click('[data-action="writing-generate"][data-mode="'+mode+'"]');
  assert.equal(f.w.document.querySelectorAll('.writing-action[aria-pressed="true"]').length,1);assert.equal(f.q('.writing-action.is-selected').dataset.mode,mode);assert.equal(f.q('.writing-action.primary').dataset.mode,mode);assert.equal(f.q('.writing-action[aria-busy="true"]').dataset.mode,mode);assert.equal(f.w.document.querySelectorAll('.writing-action:disabled').length,3);
  if(i===1)pending.reject(Error('NETWORK_ERROR'));else pending.resolve('Result '+mode);await settle();
  assert.equal(f.q('.writing-action.is-selected').dataset.mode,mode);assert.equal(f.w.document.querySelectorAll('.writing-action:disabled').length,0);assert.equal(f.w.document.querySelectorAll('.writing-action[aria-busy="true"]').length,0);
 }
 await f.click('[data-view="inbox"]');await f.click('[data-view="writing"]');assert.equal(f.q('.writing-action.is-selected').dataset.mode,'polish-translate');
 f.input('#writing-original','');await f.click('[data-action="writing-generate"][data-mode="translate"]');assert.equal(f.q('.writing-action.is-selected').dataset.mode,'translate');assert(f.q('#toast').textContent.includes('原文'));
 }finally{f.dom.window.close();}});



test('UI: past questions search finds renamed and follow-up question text without matching assistant answers',async()=>{const f=await fixture();try{
 f.state.chats=[
  {id:'a',title:'光通信笔记',updatedAt:1,messages:[{id:'a1',role:'user',content:'介绍通信系统'},{id:'a2',role:'assistant',status:'complete',content:'assistant-only-needle'},{id:'a3',role:'user',content:'如何补偿 Atmospheric turbulence？'}]},
  {id:'b',title:'另一条记录',updatedAt:2,messages:[{id:'b1',role:'user',content:'如何设计激光器？'}]},
  {id:'c',title:'<img src=x onerror=alert(1)>',updatedAt:3,messages:[{id:'c1',role:'user',content:'安全显示 <svg onload=alert(1)>'}]}
 ];f.push();await f.click('[data-view="quick"]');assert.equal(f.w.document.querySelectorAll('.chat-history-item').length,3);
 f.input('#chat-input','未发送草稿');f.q('#chat-search').focus();f.input('#chat-search','  ATMOSPHERIC   turbulence  ');
 assert.equal(f.w.document.activeElement.id,'chat-search');assert.equal(f.w.document.querySelectorAll('.chat-history-item').length,1);assert(f.q('.chat-match-snippet').textContent.includes('Atmospheric turbulence'));assert(f.q('.chat-search-count').textContent.includes('1'));
 f.state.chats[0].title='改名后仍能搜索';f.push();assert.equal(f.q('#chat-search').value,'  ATMOSPHERIC   turbulence  ');assert.equal(f.q('#chat-input').value,'未发送草稿');assert(f.q('.chat-open').textContent.includes('改名后'));
 await f.click('.chat-open');assert.equal(f.q('.chat-search-target').dataset.messageId,'a3');assert.equal(f.q('#chat-search').value,'  ATMOSPHERIC   turbulence  ');
 f.input('#chat-search','assistant-only-needle');assert.equal(f.w.document.querySelectorAll('.chat-history-item').length,0);assert(f.q('.chat-search-empty').textContent.includes('没有找到'));
 await f.click('[data-action="clear-chat-search"]');assert.equal(f.q('#chat-search').value,'');assert.equal(f.w.document.activeElement.id,'chat-search');assert.equal(f.w.document.querySelectorAll('.chat-history-item').length,3);
 f.input('#chat-search','激光器');assert.equal(f.q('.chat-open').dataset.id,'b');f.q('#chat-search').dispatchEvent(new f.w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));assert(!f.calls.some(c=>c[0]==='chat-send'));
 f.q('#chat-search').dispatchEvent(new f.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));assert.equal(f.q('#chat-search').value,'');assert.equal(f.w.document.querySelectorAll('.chat-history-item').length,3);
 f.input('#chat-search','安全显示');assert.equal(f.q('.chat-open').dataset.id,'c');assert(!f.q('.chat-history img'));assert(!f.q('.chat-match-snippet svg'));
 await f.click('[data-action="language"]');assert.equal(f.q('#chat-search').value,'安全显示');assert.equal(f.q('#chat-search').getAttribute('aria-label'),'Search past questions');
 await f.click('[data-view="inbox"]');await f.click('[data-view="quick"]');assert.equal(f.q('#chat-search').value,'安全显示');
 }finally{f.dom.window.close();}});

test('UI: selected group and inclusive dates filter old papers and pass through the search button', async()=>{
 const f=await fixture();
 try {
  f.state.settings.groups=[['comb'],['lens'],[]];
  f.state.papers=[
   C.normalizePaper({title:'Published on cutoff',keywords:['comb'],publicationDate:'2024-02-29'}),
   C.normalizePaper({title:'Unrelated',abstract:'comb',groups:[0],publicationDate:'2024-02-29'}),
   C.normalizePaper({title:'Comb later',publicationDate:'2024-03-01'})];
  f.push();await f.change('#group-filter','manual:0');
  for (const bound of ['from','to']) {
    await f.click('#publication-'+bound+'-trigger');await f.change('#date-picker-year','2024');await f.change('#date-picker-month','2');
    await f.click('[data-action="date-pick-day"][data-day="29"]');await f.click('[data-action="apply-date"]');
    assert.equal(f.q('#publication-'+bound+'-trigger span').textContent,'2024-02-29');
  }
  await f.click('#publication-to-trigger');await f.click('[data-action="date-pick-day"][data-day="28"]');await f.click('[data-action="apply-date"]');
  assert(f.q('.date-picker-modal'));assert.equal(f.q('#publication-to').value,'2024-02-29');await f.click('[data-action="modal-close"]');
  assert.equal(f.w.document.querySelectorAll('.paper-card').length,1);assert.match(f.q('.paper-card').textContent,/Published on cutoff/);
  await f.click('[data-action="run"]');
  const filters=f.calls.find(([name])=>name==='run')[1];assert.equal(filters.group,0);assert.equal(filters.to,'2024-02-29');
 } finally{f.dom.window.close();}
});
test('UI: ideas can be created and edited via the sidebar', async()=>{
 const f=await fixture();
 try {
  await f.click('[data-view="ideas"]');assert.notEqual(f.q('.nav[data-view="ideas"] svg').innerHTML,f.q('.nav[data-view="writing"] svg').innerHTML);f.input('#idea-body','A new idea');await f.click('[data-action="idea-save"]');
  await f.click('[data-action="idea-edit"]');assert.equal(f.q('#idea-body').value,'A new idea');
  f.input('#idea-body','Revised idea');await f.click('[data-action="idea-save"]');
  assert.equal(f.state.ideas.length,1);assert.equal(f.state.ideas[0].body,'Revised idea');assert.match(f.q('.view-ideas').textContent,/Revised idea/);
  await f.click('[data-action="idea-delete"]');assert.match(f.q('.idea-preview').textContent,/Revised idea/);
  await f.click('.modal-actions [data-action="modal-close"]');assert.equal(f.state.ideas.length,1);
  await f.click('[data-action="idea-edit"]');await f.click('[data-action="idea-delete"]');await f.click('[data-action="idea-delete-confirm"]');
  assert.equal(f.state.ideas.length,0);assert.equal(f.q('#idea-body').value,'');assert(!f.q('[data-action="idea-edit"]'));
 } finally{f.dom.window.close();}
});

test('UI: author results awaiting verification remain visible and carry a clear badge',async()=>{
 const f=await fixture();
 try{
  const query={name:'Ming Li',school:'University A',role:'first'};
  f.state.settings.authorName=query.name;f.state.settings.authorSchool=query.school;f.state.settings.authorRole=query.role;
  f.state.papers=[C.normalizePaper({title:'Author details pending',authors:[{name:'Ming Li'}],authorSearches:[query],authorVerification:[{...query,status:'unconfirmed'}]})];f.push();
  await f.click('[data-action="run"]');assert.equal(f.w.document.querySelectorAll('.paper-card').length,1);assert.match(f.q('.paper-card .author-unverified').textContent,/待核实/);
  await f.click('.paper-card');assert.match(f.q('.detail .author-unverified').textContent,/待核实/);
 }finally{f.dom.window.close();}
});

test('read visibility buttons describe their next action and remain available with the tools collapsed',async()=>{
 const f=await fixture();
 try{
  f.state.papers=[C.normalizePaper({title:'Read item',read:true})];f.push();
  for(const view of ['inbox']){
   await f.click('.nav[data-view="'+view+'"]');
   const read=()=>f.q('.page-heading .research-actions [data-action="show-read"]');
   assert.equal(read().textContent,'显示已读');assert.equal(read().getAttribute('aria-pressed'),'false');assert(!f.q('.paper-card'));
   await f.click('[data-action="toggle-tools"]');assert(f.q('#research-tools').hidden);
   await f.click('[data-action="show-read"]');assert.equal(read().textContent,'隐藏已读');assert.equal(read().getAttribute('aria-pressed'),'true');assert(f.q('.paper-card'));
   await f.click('[data-action="show-read"]');assert.equal(read().textContent,'显示已读');assert(!f.q('.paper-card'));
  }
 }finally{f.dom.window.close();}
});

test('paper selection preserves list position through read and abstract updates', async () => {
  const f = await fixture();
  try {
    for (const view of ['inbox', 'all']) {
      f.state.papers = Array.from({length: 48}, (_, i) => C.normalizePaper({
        title: 'Scroll paper ' + i, addedAt: 1000 + i
      }));
      f.push();
      await f.click('.nav[data-view="' + view + '"]');
      const card = f.w.document.querySelectorAll('.paper-card')[12];
      const title = card.querySelector('.paper-title').textContent;
      f.q('.paper-list').scrollTop = 700;
      await f.click('.paper-card[data-id="' + card.dataset.id + '"]');
      assert.equal(f.q('.paper-detail-title').textContent, title, view);
      assert.equal(f.q('.paper-list').scrollTop, 700, view + ' after marking read');
      assert.equal(!!f.q('.paper-card[data-id="' + card.dataset.id + '"]'), view === 'all');
      f.push();
      assert.equal(f.q('.paper-list').scrollTop, 700, view + ' after refresh');
      await f.click('[data-action="detail-close"]');
      assert.equal(f.q('.paper-list').scrollTop, 700, view + ' after closing');
      await f.click('[data-action="next"]');
      assert.equal(f.q('.paper-list').scrollTop, 0, view + ' on the next page');
    }
  } finally {
    f.dom.window.close();
  }
});

test('V1.0.7 navigation, role markers, bulk export and saved analyses',async()=>{
  const f=await fixture();
  try{
    const nav=[...f.w.document.querySelectorAll('.sidebar-group')].map(g=>[...g.querySelectorAll('.nav')].map(b=>b.dataset.view));
    assert.deepEqual(nav,[['inbox','reading','quick'],['writing','ideas'],['all','saved']]);
    assert(!f.q('.nav[data-view="schedule"],.nav[data-view="weekly"]'));
    f.state.papers=[C.normalizePaper({title:'A',authors:[{name:'First',first:true},{name:'Corr',corresponding:true},{name:'Both',first:true,corresponding:true}]})];
    f.state.readings=[{id:'r',title:'Experiment',plain:'Plain',technical:'Formal',experiments:'Figure 1',pages:3,createdAt:1,starred:true}];
    f.push();
    assert(!f.q('.paper-card input[type=checkbox]'));
    assert(f.q('.paper-card .first:not(.corresponding)'));
    assert(f.q('.paper-card .corresponding:not(.first)'));
    assert(f.q('.paper-card .first.corresponding'));
    await f.click('.export-pick');assert.equal(f.q('.export-pick').getAttribute('aria-pressed'),'true');
    await f.click('.nav[data-view="saved"]');await f.click('.reading-item');
    for(const [key,text] of [['plain','Plain'],['technical','Formal'],['experiments','Figure 1']]){
      await f.click('[data-tab="'+key+'"]');assert.equal(f.q('.reading-text').getAttribute('data-rich'),text);
    }
    await f.click('.nav[data-view="settings"]');assert(!f.q('[id^="schedule-"]'));
  }finally{f.dom.window.close();}
});

test('V1.0.8 archive, reading providers and Quick Search survive reset',async()=>{
 const f=await fixture();try{
  f.state.settings.aiProvider='deepseek';f.state.hasDeepseekKey=true;
  f.state.chats=[{id:'seed',title:'历史记录',messages:[{id:'a',role:'user',content:'问题'}]}];
  f.push();await settle();
  assert.match(f.q('.sidebar').textContent,/资料存档/);
  await f.click('[data-view="reading"]');
  await f.change('#reading-provider','gpt');
  assert(f.q('#reading-visual'));assert.match(f.q('.reading-error').textContent,/GPT/);
  await f.change('#reading-provider','deepseek');
  assert(!f.q('#reading-visual'));assert(!f.q('.reading-error'));
  await f.change('#theory-provider','gpt');
  assert.match(f.q('.reading-error').textContent,/GPT/);
  assert.equal(f.state.settings.aiProvider,'deepseek');
  await f.click('[data-view="quick"]');await f.click('.chat-open');
  f.input('#chat-input','草稿');f.input('#chat-search','历史');
  await f.click('[data-action="reset-dialog"]');await f.click('[data-action="reset-confirm"]');
  await f.click('[data-view="quick"]');
  assert.equal(f.q('#chat-search').value,'历史');assert.equal(f.q('#chat-input').value,'草稿');
  assert.equal(f.q('.chat-messages').dataset.chatId,'seed');
 } finally{f.dom.window.close();}
});

test('V1.0.9 removes seven page subtitles and the composer shortcut hint in both languages',async()=>{
  const f=await fixture();
  try{
    for(const lang of ['zh','en']){
      if(lang==='en')await f.click('[data-action="language"]');
      for(const view of ['inbox','quick','writing','all','saved','settings','history']){
        await f.click('.nav[data-view="'+view+'"]');
        assert(f.q('.page-heading h1')?.textContent,view);
        assert.equal(f.q('.page-heading p'),null,view);
        if(view==='quick'){
          assert.doesNotMatch(f.q('.chat-composer').textContent,/Enter/i);
          assert.match(f.q('.chat-composer').textContent,/实时文献|live literature/);
        }
      }
    }
  }finally{f.dom.window.close();}
});

test('V1.0.9 saves pairs independently and fills or appends to the current author query',async()=>{
  const f=await fixture();
  const dir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'paperdesk-authors-'));
  try{
    const store=new C.Store(dir);
    const original=f.w.desk.call;
    f.w.desk.call=async(n,...args)=>{
      if(n!=='update-saved-author')return original(n,...args);
      const result=store.updateSavedAuthor(args[0]);
      f.state.settings.savedAuthors=structuredClone(result);
      f.push();
      return structuredClone(result);
    };
    const button=a=>'[data-action="saved-author-'+a+'"]';
    const open=()=>f.click('[data-action="saved-authors"]');
    await f.click('[data-view="settings"]');
    f.input('#group-0','optics');
    f.input('#gpt-key','unsaved');
    await open();
    assert.equal(f.q('#modal-title').textContent,'常用作者');
    f.input('#saved-author-name','Ming Li');
    await f.click(button('save'));
    assert.match(f.q('#saved-author-status').textContent,/请填写/);
    f.input('#saved-author-school','University A');
    await f.click(button('save'));
    assert.equal(f.q('.saved-author-pair strong').textContent,'Ming Li');
    assert.equal(f.q('.saved-author-pair span').textContent,'University A');
    assert.equal(f.calls.some(c=>c[0]==='save-settings'),false);
    await f.click(button('fill'));
    assert.equal(f.q('#settings-author-name').value,'Ming Li');
    assert.equal(f.q('#settings-author-school').value,'University A');
    assert.equal(f.q('#group-0').value,'optics');
    assert.equal(f.q('#gpt-key').value,'unsaved');
    await open();
    f.input('#saved-author-name','Ming Li');
    f.input('#saved-author-school','University A');
    await f.click(button('save'));
    assert.match(f.q('#saved-author-status').textContent,/该姓名和机构已保存/);
    f.input('#saved-author-school','University B');
    await f.click(button('save'));
    await f.click(button('edit'));
    assert.equal(f.q('#saved-author-school').value,'University B');
    f.input('#saved-author-name','Chen <Li>');
    await f.click(button('save'));
    assert.equal(f.q('.saved-author-pair strong').textContent,'Chen <Li>');
    assert.equal(f.q('.saved-author-pair li'),null);
    await f.click(button('append'));
    assert.equal(f.q('#settings-author-name').value,'Ming Li; Chen <Li>');
    assert.equal(f.q('#settings-author-school').value,'University A; University B');
    await f.click('[data-action="save-settings"]');
    assert.equal(f.state.settings.authorSchool,'University A; University B');
    await open();
    f.input('#saved-author-name','Unfinished');
    await f.click(button('delete'));
    await f.click(button('cancel-delete'));
    assert.equal(f.state.settings.savedAuthors.length,2);
    await f.click(button('delete'));
    await f.click(button('confirm-delete'));
    assert.equal(f.q('#saved-author-name').value,'Unfinished');
    assert.equal(f.state.settings.savedAuthors.length,1);
    await f.click(button('fill'));
    assert.equal(f.q('#settings-author-school').value,'University A');
    assert.equal(f.state.settings.authorSchool,'University A; University B');
  }finally{f.dom.window.close();fs.rmSync(dir,{recursive:true,force:true});}
});

test('V1.1.0 overview is searchable in starred analyses and optional on legacy reports',async()=>{
  const f=await fixture();
  try{
    f.state.readings=['latest','legacy'].map(id=>({id,title:id,plain:'plain',technical:'technical',
      experiments:'evidence',pages:1,createdAt:1,starred:true,...(id==='latest'?{overview:'像两把刻度尺'}:{})}));
    f.push();
    await f.click('[data-view="reading"]');
    assert.equal(f.q('.page-heading p'),null);
    assert.equal(f.q('label[for="theory-provider"]').firstChild.textContent.trim(),'论文解读');
    await f.click('.reading-item[data-id="legacy"]');
    assert.equal(f.q('.reading-overview'),null);
    await f.click('[data-view="saved"]');
    f.input('#filter','刻度尺');
    assert.equal(f.w.document.querySelectorAll('.reading-item').length,1);
    await f.click('.reading-item');
    assert.equal(f.q('.reading-overview [data-rich]').getAttribute('data-rich'),'像两把刻度尺');
    assert.equal(f.q('[data-tab="technical"]').textContent,'论文解读');
    await f.click('[data-tab="technical"]');
    assert.equal(f.q('.reading-text').getAttribute('data-rich'),'technical');
  }finally{f.dom.window.close();}
});

test('V1.1.0 ordinary and mixed authors use neutral ink until the pairs match saved records',async()=>{
  const f=await fixture();
  try{
    f.state.settings.savedAuthors=[{id:'one',name:'Ming Li',school:'University A'}];
    f.push();
    await f.click('[data-view="settings"]');
    const marked=()=>f.q('#settings-author-name').classList.contains('saved-author-match');
    f.input('#settings-author-name','Ming Li');
    f.input('#settings-author-school','University B');
    assert(!marked());
    f.input('#settings-author-school','University A');
    assert(marked());
    f.input('#settings-author-name','Ming Li; Ming Li');
    f.input('#settings-author-school','University A; University B');
    assert(!marked());
    await f.click('[data-action="saved-authors"]');
    f.input('#saved-author-name','Other');
    f.input('#saved-author-school','University A');
    assert(!f.q('#saved-author-name').classList.contains('saved-author-match'));
    assert.equal(f.q('.saved-author-pair strong').textContent,'Ming Li');
  }finally{f.dom.window.close();}
});
