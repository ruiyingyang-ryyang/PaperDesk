'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const C=require('../src/core.cjs'),F=require('../src/features.cjs'),P=require('../src/providers.cjs'),W=require('../src/windows.cjs'),SelectedReports=require('../src/paper-export.cjs');
const temporary=path.resolve(__dirname,'../tmp');fs.mkdirSync(temporary,{recursive:true});
const temp=()=>fs.mkdtempSync(path.join(temporary,'library-store-'));
const remove=dir=>{assert(path.resolve(dir).startsWith(temporary+path.sep));fs.rmSync(dir,{recursive:true,force:true});};
test('abstract heading is removed without removing scientific words or abstract content',()=>{
 for(const value of ['Abstract Accurate spectral measurement','Abstract: Accurate spectral measurement','<h2>Abstract</h2><p>Accurate spectral measurement</p>','摘要：Accurate spectral measurement'])assert.equal(C.cleanAbstract(value),'Accurate spectral measurement');
 assert.equal(C.cleanAbstract('Abstractness is studied.'),'Abstractness is studied.');assert.equal(C.cleanAbstract('An abstract representation is used.'),'An abstract representation is used.');assert.equal(C.normalizePaper({title:'A',abstract:'Abstract Accurate spectral measurement'}).abstract,'Accurate spectral measurement');
});
test('partial publication dates are never invented',()=>{assert.equal(F.fromParts([2026]),'');assert.equal(F.fromParts([2026,11]),'');assert.equal(F.fromParts([2026,11,6]),'2026-11-06');assert.equal(F.fromParts([2026,2,30]),'');});
test('author-only settings are searchable',()=>{
 const s=C.defaults().settings;s.authorName='Alice Chen';s.authorSchool='University A';s.yearFrom=2020;s.yearTo=2026;
 assert(C.queryPlan(C.searchSettings(s)).some(p=>p.q.includes('author:"Alice Chen"')));
 assert.throws(()=>C.validateSettings({...s,yearFrom:2026,yearTo:2020}),/INVALID_YEAR_RANGE/);
});
test('manual year filters reject unknown and out-of-range years only when a limit is set',()=>{
 assert(F.inYearRange({year:'2024'},{yearFrom:2020,yearTo:2026}));assert(!F.inYearRange({year:'2019'},{yearFrom:2020}));assert(!F.inYearRange({year:''},{yearTo:2026}));assert(F.inYearRange({year:''},{}));
});
test('reset clears local records and recovery snapshots while preserving chats, ideas and encrypted API credentials',()=>{
 const dir=temp();try{const store=new C.Store(dir);store.data.secrets={serpapi:'encrypted-serp',deepseek:'encrypted-ds'};store.data.settings.deepseekModel='deepseek-v4-pro';store.data.settings.appearance={theme:'dark',fontSize:19};store.data.papers=[C.normalizePaper({title:'Remove me'})];store.data.chats=[{id:'chat',title:'Old question',messages:[{id:'q',role:'user',content:'Question'},{id:'a',role:'assistant',content:'Answer'}]}];store.data.ideas=[{id:'idea-1',body:'Keep this research idea',updatedAt:1}];store.data.deliveryLedger=[{title:'Old delivery'}];store.save();fs.writeFileSync(path.join(dir,'library.json.corrupt-123'),'Old records');store.resetPreservingAPI();
  const restored=new C.Store(dir);assert.deepEqual(restored.data.secrets,{serpapi:'encrypted-serp',deepseek:'encrypted-ds'});assert.deepEqual(restored.data.ideas,[{id:'idea-1',body:'Keep this research idea',updatedAt:1}]);assert.equal(restored.data.settings.deepseekModel,'deepseek-v4-pro');assert.equal(restored.data.papers.length,0);assert.equal(restored.data.chats[0].title,'Old question');assert.deepEqual(restored.data.chats[0].messages.map(m=>m.content),['Question','Answer']);assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'library.json.bak'),'utf8')).chats,restored.data.chats);assert.equal(restored.data.runs.length,0);assert.equal(restored.data.deliveryLedger,undefined);assert.equal(restored.data.settings.appearance.fontSize,13);assert.equal(restored.data.settings.scheduleEnabled,undefined);assert(!fs.readFileSync(path.join(dir,'library.json.bak'),'utf8').includes('Remove me'));assert(!fs.existsSync(path.join(dir,'library.json.corrupt-123')));
 }finally{remove(dir);}
});
test('legacy abstract headings and weekly associations migrate without losing API keys',()=>{
 const dir=temp();try{const store=new C.Store(dir),p=C.normalizePaper({title:'A',abstract:'Original'});p.abstract='Abstract Accurate';store.data.papers=[p];store.data.runs=[{id:'week',scheduled:true,startedAt:new Date(2026,10,6,8).getTime(),paperIds:[p.id]}];store.data.secrets.deepseek='cipher';store.save();const loaded=new C.Store(dir);assert.equal(loaded.data.papers[0].abstract,'Accurate');assert.equal(loaded.data.runs.length,0);assert.equal(loaded.data.deliveryLedger,undefined);assert.equal(loaded.data.secrets.deepseek,'cipher');}finally{remove(dir);}
});
test('filtered-paper export honors selected IDs and marks author roles awaiting verification',async()=>{
 const dir=temp();try{const papers=[C.normalizePaper({title:'Unselected'}),C.normalizePaper({title:'Selected',abstract:'Abstract A useful result',journal:'Journal A',year:'2026',url:'https://arxiv.org/abs/1234.5678'})];papers[1].authorVerification=[{status:'unconfirmed'}];
  const chosen=F.selectPapers(papers,[papers[1].id]);assert.deepEqual(chosen.map(p=>p.title),['Selected']);assert.throws(()=>F.selectPapers(papers,[]),/EXPORT_SELECTION_REQUIRED/);assert.throws(()=>F.selectPapers(papers,Array.from({length:1001},(_,i)=>String(i))),/EXPORT_SELECTION_LIMIT/);
  const markdown=SelectedReports.paperMarkdown(chosen);assert(markdown.includes('### 1. Selected'));assert(markdown.includes('作者身份 / 角色：待核实（已收录）'));assert(!markdown.includes('Unselected'));
  const result=await SelectedReports.exportSelected({papers:chosen,directory:dir});assert.equal(result.files[0],'selected-papers.md');assert(fs.readFileSync(path.join(result.directory,result.files[0]),'utf8').includes('A useful result'));
 }finally{remove(dir);}
});
test('AI report chunks keep original citation numbers and use only selected source material',()=>{const messages=F.summaryMessages([C.normalizePaper({title:'Selected',abstract:'Abstract Accurate'})],12);const input=JSON.parse(messages[1].content);assert.equal(input[0].number,13);assert.equal(input[0].abstract,'Accurate');assert(messages[0].content.includes('不补造'));});
test('a failed AI summary never leaves a partially exported batch',async()=>{
 const dir=temp();try{const papers=[C.normalizePaper({title:'A'})];await assert.rejects(SelectedReports.exportSelected({papers,runs:[],selection:{ids:papers.map(p=>p.id)},directory:dir,useAI:true,summarize:async()=>{throw Error('PROVIDER_ERROR');}}),/PROVIDER_ERROR/);assert.deepEqual(fs.readdirSync(dir),[]);}finally{remove(dir);}
});
test('taskbar properties use the app ID and an explicit physical icon/relaunch target',()=>{
 let details,icon;W.configureTaskbar({setIcon:p=>icon=p,setAppDetails:p=>details=p},{app:{},icon:'C:\\app\\resources\\PaperDesk.ico',exe:'C:\\app\\PaperDesk.exe'});assert.equal(icon,'C:\\app\\resources\\PaperDesk.ico');if(process.platform==='win32'){assert.equal(details.appId,W.APP_ID);assert.equal(details.appIconPath,icon);assert.equal(details.relaunchCommand,'"C:\\app\\PaperDesk.exe"');}
});
test('shortcut repair updates only this app and makes desktop/start/pinned identities consistent',()=>{
 const dir=temp();try{const pinned=path.join(dir,'Microsoft/Internet Explorer/Quick Launch/User Pinned/TaskBar');fs.mkdirSync(pinned,{recursive:true});fs.writeFileSync(path.join(pinned,'PaperDesk.lnk'),'');fs.writeFileSync(path.join(pinned,'Other.lnk'),'');const writes=[];
  const shell={readShortcutLink:p=>({target:p.endsWith('Other.lnk')?'C:\\other\\Other.exe':'C:\\old\\PaperDesk.exe',args:''}),writeShortcutLink:(file,mode,details)=>{writes.push({file,mode,details});return true;}};
  const result=W.repairShortcuts({app:{isPackaged:true,getPath:()=>dir},shell,icon:path.join(dir,'icon.ico'),exe:path.join(dir,'PaperDesk.exe')});if(process.platform==='win32'){assert.equal(result.updated,3);assert(writes.every(w=>w.details.appUserModelId===W.APP_ID));assert(!writes.some(w=>w.file.endsWith('Other.lnk')));}
 }finally{remove(dir);}
});
test('SerpApi receives the requested publication year bounds',async()=>{
 let requested;await P.searchScholar({groups:[['photonics']],journals:[],maxPages:1,yearFrom:2020,yearTo:2026},'dummy',{onProgress:()=>{},onPaper:()=>{},fetcher:async url=>{requested=new URL(url);return new Response(JSON.stringify({search_information:{organic_results_state:'Fully empty'}}));}});assert.equal(requested.searchParams.get('as_ylo'),'2020');assert.equal(requested.searchParams.get('as_yhi'),'2026');
});

test('saved authors migrate independently of searches, survive resets and roll back failed writes',()=>{
  const dir=temp();
  try{
    const legacy=C.defaults();
    delete legacy.settings.savedAuthors;
    legacy.settings.authorName='Alice';
    legacy.settings.authorSchool='College X';
    fs.writeFileSync(path.join(dir,'library.json'),JSON.stringify(legacy));
    const store=new C.Store(dir);
    assert.deepEqual(store.data.settings.savedAuthors,[]);
    const save=(name,school,id)=>store.updateSavedAuthor({action:'save',id,name,school});
    for(const pair of [['','A'],['Li',' '],['A; B','X'],['Li','A＆B'],['Li','A\nB'],[55,'X']])
      assert.throws(()=>save(...pair),/INVALID_SAVED_AUTHOR/);
    assert.throws(()=>save('a'.repeat(101),'x'),/AUTHOR_LIST_LIMIT/);
    assert.throws(()=>save('Li','x'.repeat(201)),/AUTHOR_LIST_LIMIT/);
    const [first]=save(' Ming Li ',' University A ');
    assert.equal(first.name,'Ming Li');
    assert.throws(()=>save('ming  LI','university a'),/DUPLICATE_SAVED_AUTHOR/);
    const [other]=save('Ming Li','University B');
    assert.throws(()=>save('Ming Li','University A',other.id),/DUPLICATE_SAVED_AUTHOR/);
    assert.throws(()=>save('A','B','no-such-id'),/SAVED_AUTHOR_MISSING/);
    assert.throws(()=>store.updateSavedAuthor({action:'delete',id:first.id}),/INVALID_SAVED_AUTHOR/);
    save('闫明','华东师范大学',other.id);
    assert.equal(store.data.settings.authorName,'Alice');
    assert(!('savedAuthors' in C.searchSettings(store.data.settings)));
    const expected=[{id:other.id,name:'闫明',school:'华东师范大学'},first];
    const reopened=new C.Store(dir);
    assert.deepEqual(reopened.data.settings.savedAuthors,expected);
    reopened.resetPreservingAPI();
    const reset=new C.Store(dir);
    assert.deepEqual(reset.data.settings.savedAuthors,expected);
    reset.updateSavedAuthor({action:'delete',id:first.id,confirm:true});
    assert.deepEqual(new C.Store(dir).data.settings.savedAuthors,[expected[0]]);
    reset.save=()=>{throw Error('disk full');};
    assert.throws(()=>reset.updateSavedAuthor({action:'delete',id:other.id,confirm:true}),/disk full/);
    assert.deepEqual(reset.data.settings.savedAuthors,[expected[0]]);
  }finally{remove(dir);}
});
