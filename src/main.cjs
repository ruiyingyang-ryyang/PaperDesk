'use strict';
const {app,BrowserWindow,ipcMain,session,Tray,Menu,nativeTheme,safeStorage,dialog,shell}=require('electron');
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');const Reading=require('./reading.cjs');
const F=require('./features.cjs'),W=require('./windows.cjs'),SelectedReports=require('./paper-export.cjs');
const C=require('./core.cjs');const P=require('./providers.cjs');const AI=require('./ai.cjs');const crypto=require('node:crypto');
const PaperFilters=require('./paper-filters.js'),Ideas=require('./ideas.cjs');
const ChatExport=require('./chat-export.cjs'),Usage=require('./gpt-usage.cjs'),{Favorites}=require('./favorite-papers.cjs');
let favorites;
app.setName('PaperDesk');app.setAppUserModelId('PaperDesk.Research');
let win,tray,store,controller,running=false,resetting=false,quitting=false,progress=null;
const aiRequests=new Map();const abstractRequests=new Map();const titleRefreshAttempts=new Set();
// A separate profile lets release verification avoid touching the user's library.
const testProfile=process.argv.find(a=>a.startsWith('--paperdesk-test-profile='));
if(testProfile)app.setPath('userData',path.resolve(testProfile.slice('--paperdesk-test-profile='.length)));
if(testProfile)app.setAppUserModelId(W.APP_ID+'.Test');
const applicationIcon=()=>W.iconPath(app,process.resourcesPath,path.resolve(__dirname,'..'));
const uiURL=pathToFileURL(path.join(__dirname,'index.html')).href;
if(!app.requestSingleInstanceLock()){app.quit();}else {
  app.on('second-instance',(_e,args)=>{if(!args.includes('--scheduled'))show();});
  app.whenReady().then(boot).catch(e=>{dialog.showErrorBox('PaperDesk',String(e.message));app.quit();});
}
function show(){if(!win)return;win.show();if(win.isMinimized())win.restore();win.focus();}
function send(channel,data){if(win&&!win.isDestroyed())win.webContents.send(channel,data);}
function snapshot(){const {secrets,...publicData}=store.data;return {...publicData,hasSerpKey:!!secrets?.serpapi,hasDeepseekKey:!!secrets?.deepseek,hasGptKey:!!secrets?.gpt,hasGptAdminKey:!!secrets?.gptAdmin,activeAi:[...aiRequests.keys()],loadingAbstracts:[...abstractRequests.keys()],running,progress,platform:process.platform};}
function changed(){send('state',snapshot());}
async function secret(name){const encrypted=store.data.secrets?.[name];if(!encrypted)return '';try{return (await safeStorage.decryptStringAsync(Buffer.from(encrypted,'base64'))).result;}catch{throw Error('KEY_DECRYPT_FAILED');}}
function trackUsage(record){Usage.record(store.data,record);store.save();}
async function activeAI(settings=store.data.settings){const options=AI.configuration(settings),key=await secret(options.provider);if(!key)throw Error(options.provider==='gpt'?'GPT_KEY_REQUIRED':'DEEPSEEK_KEY_REQUIRED');return {key,...options,...(options.provider==='gpt'?{onUsage:trackUsage}:{})};}
async function encryptedSecret(value){if(typeof value!=='string'||value.length>500)throw Error('INVALID_KEY');if(!value.trim())return '';if(!await safeStorage.isAsyncEncryptionAvailable())throw Error('SECURE_STORAGE_UNAVAILABLE');return (await safeStorage.encryptStringAsync(value.trim())).toString('base64');}
async function runSearch(author=null,filters={}){
  if(running||resetting)throw Error('ALREADY_RUNNING');
  const s=C.searchSettings(store.data.settings);
  s.dateRange=PaperFilters.validateRange(filters);
  if (filters.group != null) {
    if (!Number.isInteger(filters.group) || !s.groups[filters.group]?.length) throw Error('KEYWORDS_REQUIRED');
    s.groups=s.groups.map((terms,i)=>i===filters.group?terms:[]);
  }
  author ||= s.authorName?{name:s.authorName,school:s.authorSchool,role:s.authorRole}:null;
  if (author && filters.group == null) s.groups=s.groups.map(()=>[]);
  if (s.dateRange.from) s.yearFrom=Math.max(s.yearFrom||0,Number(s.dateRange.from.slice(0,4)));
  if (s.dateRange.to) s.yearTo=Math.min(s.yearTo||9999,Number(s.dateRange.to.slice(0,4)));
  if(author&&!C.authorPairs(author).length)throw Error('INVALID_AUTHOR_SEARCH');
  if(!author&&!C.queryPlan(s).length)throw Error('KEYWORDS_REQUIRED');
  const startedAt=Date.now();
  running=true;let key;try{key=await secret('serpapi');}catch(e){running=false;changed();throw e;}
  controller=new AbortController();
  const run={id:crypto.randomUUID(),startedAt,trigger:'manual',authorQuery:author,status:'running',added:0,received:0,pages:0,capped:[],queries:author?1:C.queryPlan(s).length,queryConfig:structuredClone(s),paperIds:[],rejected:0,unverified:0,excludedDate:0,excludedYear:0,duplicates:0};
  store.data.runs.unshift(run);store.data.runs=store.data.runs.slice(0,100);store.save();changed();
  try{
    const options={signal:controller.signal,onProgress:p=>{progress=p;send('progress',p);},onPaper:async (raw,matched)=>{
      controller.signal.throwIfAborted();progress={phase:'metadata',current:run.received+1,total:run.received+1};send('progress',progress);
      const p=raw.metadataStatus==='checked'&&(!author||!raw.sources.includes('arXiv')||P.matchesAuthor(raw,matched||author))&&(!s.journals.length||C.journalMatch(raw,s.journals))&&!C.isTruncatedTitle(raw.title)&&raw.journal&&raw.year?raw:await P.enrichPaper(raw,controller.signal);
      if (!PaperFilters.withinDates(p,s.dateRange)) {run.excludedDate++;return;}
      if (!author || filters.group != null) {
        p.groups=PaperFilters.matchingGroups(p,s.groups);
        if (!p.groups.length) return;
      }
      if (s.journals.length && !C.journalMatch(p,s.journals)) return;
      if(author){const query=matched||author;if(!P.matchesAuthor(p,query)){run.rejected++;return;}if(P.recordAuthorVerification(p,query)==='unconfirmed')run.unverified++;}
      if(!F.inPublicationRange(p,s)){run.excludedYear++;return;}
      p.groupRefs=p.groups.map(i=>'manual:'+i);p.groupLabels=p.groups.map(i=>store.data.settings.groupNames[i]||((s.language==='zh'?'关键词组 ':'Group ')+(i+1)));
      const result=C.upsert(store.data.papers,p);run.received++;if(result.added)run.added++;
      if(!run.paperIds.includes(result.paper.id))run.paperIds.push(result.paper.id);store.save();changed();
    }};
    const stats=await P.searchSources(s,key,author,options);
    run.sourceErrors=stats.sourceErrors;
    run.pages=stats.pages;run.queries=stats.queries;run.capped=stats.capped;run.rejected+=stats.rejected||0;run.status=run.capped.length||stats.sourceErrors.length?'limited':'complete';
  }catch(e){run.status=controller.signal.aborted?'cancelled':'failed';run.error=controller.signal.aborted?'CANCELLED':e.message;}
  finally{run.endedAt=Date.now();running=false;controller=null;progress=null;store.save();changed();}
  return run;
}

function handle(name,fn){ipcMain.handle(name,async(e,...args)=>{
  if(e.sender!==win?.webContents||e.senderFrame!==win.webContents.mainFrame||e.senderFrame.url!==uiURL)throw Error('UNTRUSTED_CALLER');
  try{return {ok:true,value:await fn(...args)};}catch(err){return {ok:false,error:err.message||'UNKNOWN_ERROR'};}
});}
function wire(){
  handle('get-state',()=>snapshot());
  handle('update-saved-author',input=>{
    const authors=store.updateSavedAuthor(input);
    changed();
    return authors;
  });
  handle('idea-delete',input=>{Ideas.deleteIdea(store.data.ideas,input);store.save();changed();return snapshot();});
  handle('idea-save',input=>{const idea=Ideas.saveIdea(store.data.ideas,input);store.save();changed();return idea;});
  handle('chat-provider',provider=>{if(!['gpt','deepseek'].includes(provider))throw Error('INVALID_PROVIDER');if(aiRequests.size)throw Error('AI_BUSY');store.data.settings.chatProvider=provider;store.save();changed();return snapshot();});
  handle('chat-export',input=>ChatExport.exportChat({BrowserWindow,dialog,win,chats:store.data.chats,input,language:store.data.settings.language}));
  handle('save-settings',async input=>{if(running)throw Error('ALREADY_RUNNING');const valid=C.validateSettings(input);const secrets={...store.data.secrets};
    const sk=await encryptedSecret(input.serpapiKey||'');const dk=await encryptedSecret(input.deepseekKey||'');const gk=await encryptedSecret(input.gptKey||'');const admin=await encryptedSecret(input.gptAdminKey||'');if(admin)secrets.gptAdmin=admin;if(input.clearGptAdmin)delete secrets.gptAdmin;if(gk)secrets.gpt=gk;if(input.clearGpt)delete secrets.gpt;AI.configuration(input);if(sk)secrets.serpapi=sk;if(dk)secrets.deepseek=dk;
    if(input.clearSerpapi)delete secrets.serpapi;if(input.clearDeepseek)delete secrets.deepseek;delete secrets.openalex;
    if(!AI.MODELS.includes(input.deepseekModel))throw Error('INVALID_MODEL');
    store.data.secrets=secrets;Object.assign(store.data.settings,valid,{deepseekModel:input.deepseekModel,aiProvider:input.aiProvider||'deepseek',gptModel:input.gptModel||'gpt-4.1'});store.save();changed();return true;});
  handle('rename-group',input=>{C.renameGroup(store.data,input);store.save();changed();return snapshot();});
  handle('workspace-panel',input=>{if(!input||!['inbox','all','saved'].includes(input.view)||typeof input.collapsed!=='boolean')throw Error('INVALID_PANEL');store.data.settings.panelsCollapsed||={};store.data.settings.panelsCollapsed[input.view]=input.collapsed;store.save();changed();return snapshot();});
  handle('language',language=>{store.data.settings.language=language==='en'?'en':'zh';store.save();changed();return true;});
  handle('run',filters=>{if(running)throw Error('ALREADY_RUNNING');runSearch(null,filters).catch(e=>send('error',e.message));return true;});
  handle('author-search',input=>{if(running)throw Error('ALREADY_RUNNING');if(!input||typeof input.name!=='string'||typeof input.school!=='string'||!['first','corresponding','either'].includes(input.role)||!C.authorPairs(input).length)throw Error('INVALID_AUTHOR_SEARCH');const query={name:input.name.trim(),school:input.school.trim(),role:input.role,mode:input.mode==='group'?'group':'individual'};C.authorPairs(query);runSearch(query,input.filters).catch(e=>send('error',e.message));return true;});
  handle('test-serpapi',async input=>{const key=input?.key?.trim()||await secret('serpapi');return P.testSerpapi(key);});
  handle('open-external',url=>{const safe=C.safeURL(url);if(!safe)throw Error('INVALID_URL');return shell.openExternal(safe);});
  handle('cancel',()=>{controller?.abort();return true;});
  handle('paper-update',({id,starred,read,tags,manualCorresponding})=>{
    const p=store.data.papers.find(p=>p.id===id);if(!p)throw Error('NOT_FOUND');
    if(typeof starred==='boolean')p.starred=starred;if(typeof read==='boolean')p.read=read;
    if(tags!==undefined){if(!Array.isArray(tags)||tags.length>30)throw Error('TAG_LIMIT');p.tags=[...new Set(tags.map(x=>C.text(x,80).trim()).filter(Boolean))];}
    if(manualCorresponding!==undefined){if(manualCorresponding===null)p.manualCorresponding=null;else if(Array.isArray(manualCorresponding)&&manualCorresponding.every(n=>p.authors.some(a=>a.name===n)))p.manualCorresponding=[...new Set(manualCorresponding)];else throw Error('INVALID_AUTHOR');}
    store.save();changed();return true;
  });
  handle('load-abstract',id=>ensureAbstract(id));
  handle('abstract-view',async({id,mode})=>{
    const p=store.data.papers.find(x=>x.id===id);if(!p)throw Error('NOT_FOUND');
    if(!['en','zh','ds'].includes(mode))throw Error('INVALID_ABSTRACT_MODE');
    await ensureAbstract(id);const paper=store.data.papers.find(x=>x.id===id);
    if(!paper.abstract)throw Error('NO_FULL_ABSTRACT');
    if(paper.abstractViewsSource===paper.abstract&&paper.abstractViews?.[mode])return paper.abstractViews[mode];
    const requestId='abstract:'+id+':'+mode;if(aiRequests.has(requestId))throw Error('AI_BUSY');
    const {key,...aiOptions}=await activeAI();
    const control=new AbortController();aiRequests.set(requestId,control);changed();
    const source=paper.abstract;
    try{const answer=await AI.complete(key,AI.abstractMessages(source,mode),{...aiOptions,signal:control.signal});
      const current=store.data.papers.find(x=>x.id===id);if(current.abstract!==source)throw Error('ABSTRACT_CHANGED');
      if(current.abstractViewsSource!==source)current.abstractViews={};current.abstractViewsSource=source;current.abstractViews[mode]=answer;store.save();return answer;
    }finally{aiRequests.delete(requestId);changed();}
  });
  handle('chat-send',async({id,question})=>{
    if(typeof question!=='string'||!question.trim()||question.length>12000)throw Error('INVALID_QUESTION');
    const {key,...aiOptions}=await activeAI({...store.data.settings,aiProvider:store.data.settings.chatProvider||store.data.settings.aiProvider});
    let chat=store.data.chats.find(c=>c.id===id);
    if(id&&!chat)throw Error('NOT_FOUND');
    if(!chat){chat={id:crypto.randomUUID(),title:question.trim().slice(0,48),createdAt:Date.now(),updatedAt:Date.now(),messages:[]};store.data.chats.unshift(chat);}
    if(aiRequests.has(chat.id))throw Error('AI_BUSY');
    const control=new AbortController();aiRequests.set(chat.id,control);
    chat.messages.push({id:crypto.randomUUID(),role:'user',content:question.trim(),createdAt:Date.now()});
    const answer={id:crypto.randomUUID(),role:'assistant',provider:aiOptions.provider,model:aiOptions.model,content:'',status:'pending',createdAt:Date.now()};chat.messages.push(answer);chat.updatedAt=Date.now();
    store.save();changed();
    try{answer.content=await AI.complete(key,AI.conversationMessages(chat),{...aiOptions,signal:control.signal});answer.status='complete';}
    catch(e){answer.status='failed';answer.error=e.message;}
    finally{aiRequests.delete(chat.id);chat.updatedAt=Date.now();store.save();changed();}
    return {id:chat.id,status:answer.status,error:answer.error};
  });
  handle('chat-rename',({id,title})=>{const chat=store.data.chats.find(c=>c.id===id);if(!chat)throw Error('NOT_FOUND');if(typeof title!=='string'||!title.trim()||title.length>80)throw Error('INVALID_TITLE');chat.title=title.trim();store.save();changed();return true;});
  handle('chat-delete',input=>{if(input?.confirm!==true)throw Error('DELETE_CONFIRM_REQUIRED');if(aiRequests.has(input.id))throw Error('AI_BUSY');C.removeChat(store.data,input);store.save();changed();return snapshot();});
  handle('writing-generate',async input=>{
    const messages=AI.writingMessages(input);if(aiRequests.has('writing'))throw Error('AI_BUSY');
    const provider=input.provider??store.data.settings.writing?.provider??store.data.settings.aiProvider;
    const {key,...options}=await activeAI({...store.data.settings,aiProvider:provider}),control=new AbortController();
    aiRequests.set('writing',control);
    store.data.settings.writing={journals:[...new Set(input.journals.map(C.journalName))],type:input.type,provider:options.provider,targetLanguage:input.targetLanguage??'en'};store.save();changed();
    try{return await AI.complete(key,messages,{...options,signal:control.signal});}
    finally{aiRequests.delete('writing');changed();}
  });
  handle('test-gpt',async input=>{const key=input?.key?.trim()||await secret('gpt');return AI.complete(key,[{role:'user',content:'Reply OK.'}],{provider:'gpt',model:input?.model||store.data.settings.gptModel||'gpt-4.1',onUsage:trackUsage});});
  handle('api-balance',async(input={})=>{const window=Usage.range(input.period||'month');const query=async(name,fetchBalance)=>{try{const key=await secret(name);if(!key)return {configured:false};return {configured:true,...await fetchBalance(key)};}catch(e){return {configured:true,error:e.message};}};const [deepseek,serpapi,gpt]=await Promise.all([query('deepseek',AI.balance),query('serpapi',P.testSerpapi),query('gptAdmin',key=>Usage.official(key,window))]);return {deepseek,serpapi,gpt:{...gpt,local:Usage.local(store.data,window),window},checkedAt:Date.now()};});
  handle('ai-cancel',id=>{aiRequests.get(id)?.abort();return true;});
  handle('test-deepseek',async input=>{const key=input?.key?.trim()||await secret('deepseek');if(!key)throw Error('DEEPSEEK_KEY_REQUIRED');let r;try{r=await fetch('https://api.deepseek.com/models',{headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(15000)});}catch{throw Error('NETWORK_ERROR');}if(!r.ok)throw Error(r.status===401?'DEEPSEEK_AUTH':'DEEPSEEK_HTTP_'+r.status);return true;});
  handle('export',async type=>{
    if(type!=='json')throw Error('INVALID_FORMAT');
    const {canceled,filePath}=await dialog.showSaveDialog(win,{defaultPath:'PaperDesk-'+new Date().toISOString().slice(0,10)+'.'+type,filters:[{name:type.toUpperCase(),extensions:[type]}]});
    if(canceled)return false;const content=JSON.stringify({version:1,papers:store.data.papers,chats:store.data.chats,ideas:store.data.ideas,readings:store.data.readings,favoritePapers:favorites.backup()},null,2);fs.writeFileSync(filePath,content);return true;
  });
  handle('import',async()=>{if(running)throw Error('ALREADY_RUNNING');const {canceled,filePaths}=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:'PaperDesk backup',extensions:['json']}]});if(canceled)return false;
    if(fs.statSync(filePaths[0]).size>700*1024*1024)throw Error('FILE_TOO_LARGE');const data=JSON.parse(fs.readFileSync(filePaths[0],'utf8'));if(data.version!==1||!Array.isArray(data.papers)||data.papers.length>50000)throw Error('INVALID_BACKUP');
    const ideas=Ideas.importIdeas(store.data.ideas,data.ideas);
    const readings=Reading.restore(store.data.readings,data.readings);
    const normalized=data.papers.map(C.normalizePaper);if(data.favoritePapers)favorites.restore(data.favoritePapers);for(const p of normalized)C.upsert(store.data.papers,p);
    store.data.ideas=ideas;store.data.readings=readings;
    if(Array.isArray(data.chats))for(const c of data.chats.slice(0,5000)){if(typeof c.id!=='string'||!Array.isArray(c.messages)||store.data.chats.some(x=>x.id===c.id))continue;store.data.chats.push({id:C.text(c.id,100),title:C.text(c.title,80),createdAt:Number(c.createdAt)||Date.now(),updatedAt:Number(c.updatedAt)||Date.now(),messages:c.messages.slice(0,1000).filter(m=>['user','assistant'].includes(m.role)).map(m=>({id:crypto.randomUUID(),role:m.role,provider:['deepseek','gpt'].includes(m.provider)?m.provider:undefined,model:C.text(m.model,100),content:C.text(m.content,100000),status:m.role==='assistant'?(m.status==='complete'?'complete':'failed'):undefined,error:m.status==='complete'?undefined:'AI_INTERRUPTED'}))});}store.save();changed();return normalized.length;
  });
  handle('appearance',input=>{if(!input||!['light','dark'].includes(input.theme)||!Number.isInteger(input.fontSize)||input.fontSize<11||input.fontSize>20)throw Error('INVALID_APPEARANCE');store.data.settings.appearance={theme:input.theme,fontSize:input.fontSize};nativeTheme.themeSource=input.theme;store.save();changed();return snapshot();});
  handle('reset-app',async input=>{if(input?.confirm!==true)throw Error('RESET_CONFIRM_REQUIRED');if(running||resetting||aiRequests.size||abstractRequests.size)throw Error('RESET_BUSY');resetting=true;try{store.resetPreservingAPI();titleRefreshAttempts.clear();nativeTheme.themeSource='light';progress=null;changed();return snapshot();}finally{resetting=false;}});
  Reading.connect({handle,store,activeAI,aiRequests,changed,snapshot,send});

  handle('export-selected-md',async input=>{
    const request=input||{};
    if(aiRequests.has('paper-export'))throw Error('AI_BUSY');
    const chosen=F.selectPapers(store.data.papers,request.ids);if(!chosen.length)throw Error('EXPORT_SELECTION_REQUIRED');
    const {key,...aiOptions}=request.useAI?await activeAI():{};
    const picked=await dialog.showOpenDialog(win,{title:'导出筛选论文 Markdown',properties:['openDirectory','createDirectory']});if(picked.canceled)return false;
    const control=new AbortController();aiRequests.set('paper-export',control);changed();
    try{return await SelectedReports.exportSelected({papers:structuredClone(chosen),directory:picked.filePaths[0],useAI:!!request.useAI,signal:control.signal,summarize:(messages,signal)=>AI.complete(key,messages,{...aiOptions,signal}),onProgress:p=>send('export-progress',p)});}
    finally{aiRequests.delete('paper-export');changed();}
  });
  handle('quit',()=>{quitting=true;app.quit();return true;});
}
async function ensureAbstract(id){
  const p=store.data.papers.find(x=>x.id===id);if(!p)throw Error('NOT_FOUND');if(p.abstract&&(!C.isTruncatedTitle(p.title)||titleRefreshAttempts.has(id)))return true;
  if(abstractRequests.has(id))return abstractRequests.get(id);
  if(C.isTruncatedTitle(p.title))titleRefreshAttempts.add(id);
  const task=(async()=>{const rich=await P.enrichPaper(p,AbortSignal.timeout(45000));const i=store.data.papers.findIndex(x=>x.id===id);if(i>=0)store.data.papers[i]=C.mergePaper(store.data.papers[i],rich);store.save();return !!rich.abstract;})();
  abstractRequests.set(id,task);changed();try{return await task;}finally{abstractRequests.delete(id);changed();}
}
async function boot(){
  store=new C.Store(app.getPath('userData'));store.data.secrets ||= {};
  if(!testProfile&&app.isPackaged&&process.platform==='win32'&&(store.retireTask||process.argv.includes('--scheduled'))){
    const remove=require('node:util').promisify(require('node:child_process').execFile);
    for(const name of ['PaperDesk-Weekly','PaperDesk-Friday-0800'])await remove(path.join(process.env.SystemRoot,'System32','schtasks.exe'),['/Delete','/TN',name,'/F'],{windowsHide:true,timeout:10000}).catch(()=>{});
  }
  if(process.argv.includes('--scheduled')){app.quit();return;}
  favorites=new Favorites(store);
  nativeTheme.themeSource=store.data.settings.appearance.theme==='dark'?'dark':'light';
  for(const r of store.data.runs)if(r.status==='running'){r.status='interrupted';r.error='INTERRUPTED';r.endedAt=Date.now();}store.save();
  win=new BrowserWindow({width:1370,height:900,minWidth:420,minHeight:420,resizable:true,maximizable:true,thickFrame:true,backgroundColor:'#f6f6f7',autoHideMenuBar:true,title:'PaperDesk',icon:applicationIcon(),show:false,webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}});
  W.configureTaskbar(win,{app,icon:applicationIcon(),testProfile:!!testProfile});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());
  session.defaultSession.setPermissionRequestHandler((_wc,_perm,cb)=>cb(false));session.defaultSession.setPermissionCheckHandler(()=>false);
  wire();await win.loadFile(path.join(__dirname,'index.html'));
  tray=new Tray(applicationIcon());tray.setToolTip('PaperDesk');tray.setContextMenu(Menu.buildFromTemplate([{label:'打开 PaperDesk / Open',click:show},{label:'退出 / Quit',click:()=>{quitting=true;app.quit();}}]));tray.on('double-click',show);
  win.on('close',e=>{if(!quitting){e.preventDefault();win.hide();}});
  W.repairShortcuts({app,shell,icon:applicationIcon(),testProfile:!!testProfile});
  show();
}
app.on('before-quit',()=>{quitting=true;controller?.abort();for(const c of aiRequests.values())c.abort();});
app.on('window-all-closed',()=>{if(quitting)app.quit();});
