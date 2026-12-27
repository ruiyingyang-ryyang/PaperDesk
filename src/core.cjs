'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const text = (s, max = 20000) => String(s ?? '').slice(0, max);
const journalName = s => /^nature\s+photonics?$/i.test(s.trim()) ? 'Nature Photonics' : s.trim();
const norm = s => text(s).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const clean = s => text(s).replace(/<[^>]*>/g, ' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/\s+/g,' ').trim();
const cleanAbstract = s => {const content=clean(s);return content.replace(/^(?:(?:abstract|摘要)(?=\s|[:：.。\-–—]|$)[\s:：.。\-–—]*)+/i,'').trim()||content;};
const isTruncatedTitle=s=>/…|\.{3}/.test(String(s||''));
function mergeAuthorDetails(previous=[],next=[]){const result=[];for(const raw of [...previous,...next]){const name=clean(raw.name);if(!name)continue;const id=safeURL(raw.id),affiliations=[...new Map((raw.affiliations||[]).map(clean).filter(Boolean).map(s=>[identityText(s),s])).values()];const old=result.find(a=>identityText(a.name)===identityText(name)&&(!a.id||!id||a.id===id));if(old){old.id ||= id;old.affiliations=[...new Map([...old.affiliations,...affiliations].map(s=>[identityText(s),s])).values()];}else result.push({name,id,affiliations});}return result;}
function mergeAuthorVerification(previous=[],next=[]){const result=[...previous];for(const item of next){const index=result.findIndex(old=>identityText(old.name)===identityText(item.name)&&identityText(old.school)===identityText(item.school)&&old.role===item.role&&(old.mode||'individual')===(item.mode||'individual'));if(index<0)result.push(item);else if(item.status==='confirmed'||result[index].status!=='confirmed')result[index]=item;}return result;}
function correspondingInstitutions(p){const names=new Set(corresponding(p).map(norm));return [...new Map((p.authorDetails||[]).filter(a=>names.has(norm(a.name))).flatMap(a=>a.affiliations||[]).map(clean).filter(Boolean).map(s=>[norm(s),s])).values()];}
function renameGroup(data,{scope,index,name}){if(scope!=='manual'||!Number.isInteger(index)||index<0||index>2||typeof name!=='string'||name.trim().length>80)throw Error('INVALID_GROUP_NAME');const settings=data.settings,target=settings;target.groupNames||=['','',''];target.groupNames[index]=name.trim();for(const p of data.papers)if(p.groupRefs?.includes(scope+':'+index)){p.groupLabels=[...new Set(p.groupRefs.map(ref=>{const [type,i]=ref.split(':'),config=settings;return config.groupNames?.[Number(i)]||((settings.language==='en'?'Group ':'关键词组 ')+(Number(i)+1));}))];}return target.groupNames[index];}
function peopleList(value,maxLength=100){const list=[...new Set(String(value||'').split(/[;；\r\n]+/).map(s=>s.trim()).filter(Boolean))];if(list.some(s=>s.length>maxLength))throw Error('AUTHOR_LIST_LIMIT');return list;}
// Keep word boundaries and punctuation: partial names and institutions are not identities.
const identityText=s=>text(s).normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
function authorGroups({name='',school='',role='either'}={}){
  const parse=(value,max)=>{
    const groups=String(value).split(/[;；\r\n]+/).filter(s=>s.trim()).map(s=>s.split(/[&＆]/).map(x=>x.trim()));
    if(groups.some(g=>g.some(x=>!x)))throw Error('INVALID_AUTHOR_SEARCH');
    if(groups.some(g=>g.some(x=>x.length>max)))throw Error('AUTHOR_LIST_LIMIT');
    return groups;
  };
  const names=parse(name,100),schools=parse(school,200);
  if(!names.length&&!schools.length)return [];
  if(names.length!==schools.length||names.some((g,i)=>g.length!==schools[i].length)||!['first','corresponding','either'].includes(role))throw Error('INVALID_AUTHOR_SEARCH');
  return names.map((group,i)=>{const seen=new Set();return group.map((name,j)=>({name,school:schools[i][j],role})).filter(p=>{const key=JSON.stringify([identityText(p.name),identityText(p.school)]);if(seen.has(key))return false;seen.add(key);return true;});});
}
function authorPairs(query){return authorGroups(query).flat();}
function authorGroupStatus(p,group){
  const found=group.map(pair=>{const author=(p.authors||[]).find(a=>identityText(a.name)===identityText(pair.name));if(!author)return {affiliationPending:true,rolePending:true,identityPending:true};const detail=(p.authorDetails||[]).find(d=>identityText(d.name)===identityText(author.name)&&(!author.id||d.id===author.id)),affiliations=detail?.affiliations||[],requested=identityText(pair.school),affiliationExact=affiliations.some(s=>identityText(s)===requested),affiliationRelated=affiliations.some(s=>identityText(s).includes(requested)||requested.includes(identityText(s)));if(affiliations.length&&!affiliationExact&&!affiliationRelated)return {mismatch:true};const roleMatch=pair.role==='first'?author.first===true:pair.role==='corresponding'?author.corresponding===true:(author.first===true||author.corresponding===true),roleKnown=pair.role==='first'?typeof author.first==='boolean':pair.role==='corresponding'?typeof author.corresponding==='boolean':typeof author.first==='boolean'&&typeof author.corresponding==='boolean';return {affiliationPending:!affiliationExact,roleMatch,rolePending:!roleMatch&&!roleKnown};});
  if(found.some(x=>x.missing||x.mismatch)||!found.some(x=>x.roleMatch||x.rolePending))return 'no';
  return found.some(x=>x.affiliationPending||x.rolePending)?'unconfirmed':'confirmed';
}
function matchesAuthor(p,query){
  const groups=authorGroups(query);
  const names=new Set((p.authors||[]).map(a=>identityText(a.name)));
  return groups.some(group=>{
    // A provider may return an abbreviated name for a single verified author ID.
    if(group.length>1&&!group.every(pair=>names.has(identityText(pair.name))))return false;
    if(groups.length>1&&!group.some(pair=>names.has(identityText(pair.name))))return false;
    return authorGroupStatus(p,group)!=='no';
  });
}
function recordAuthorVerification(p,query){
  const groups=authorGroups(query),entries=[];
  for(const [groupIndex,group] of groups.entries()){
    if(groups.length>1&&!group.every(pair=>p.authors?.some(a=>identityText(a.name)===identityText(pair.name))))continue;
    const status=authorGroupStatus(p,group);
    if(status!=='no'||groups.length===1) for(const pair of group)entries.push({...pair,groupIndex,status:status==='confirmed'?'confirmed':'unconfirmed'});
  }
  p.authorVerification=mergeAuthorVerification(p.authorVerification,entries);
  return entries.some(x=>x.status==='confirmed')?'confirmed':'unconfirmed';
}
function monthOnly(value){const s=String(value||'').slice(0,7);return /^\d{4}-(0[1-9]|1[0-2])$/.test(s)&&Number(s.slice(0,4))>=1500?s:'';}
function defaults(){return {version:1,settings:{groups:[[],[],[]],groupNames:['','',''],journals:[],maxPages:50,language:'zh',enrich:true,savedAuthors:[],authorName:'',authorSchool:'',authorRole:'either',yearFrom:null,yearTo:null,monthFrom:'',monthTo:'',deepseekModel:'deepseek-flash',aiProvider:'deepseek',gptModel:'gpt-4.1',writing:{journals:[],type:'期刊'},appearance:{theme:'light',fontSize:13},panelsCollapsed:{inbox:false,all:false,saved:false}},readings:[],ideas:[],papers:[],runs:[],chats:[],favoritePapers:[],gptUsage:[],secrets:{},dsAnalogyVersion:1};}
function safeURL(s) { try { const u = new URL(s); return ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password ? u.href : ''; } catch { return ''; } }
function doiFrom(s) { let d; try { d = decodeURIComponent(text(s)); } catch { d = text(s); } return (d.match(/10\.\d{4,9}\/[^\s?#<>]+/i)?.[0] || '').replace(/[.,;]+$/, '').toLowerCase(); }
function validateSettings(input) {
  if (!input || !Array.isArray(input.groups) || input.groups.length > 3) throw Error('GROUP_LIMIT');
  const groups = input.groups.map(g => {
    if (!Array.isArray(g) || g.length > 5) throw Error('WORD_LIMIT');
    return [...new Set(g.map(x => text(x, 100).trim()).filter(Boolean))];
  });
  if (!Array.isArray(input.journals) || input.journals.length > 30) throw Error('JOURNAL_LIMIT');
  const journals = [...new Set(input.journals.map(x => journalName(text(x, 200))).filter(Boolean))];
  const maxPages = Number(input.maxPages);
  if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > 50) throw Error('PAGE_LIMIT');
  const groupNames = [0,1,2].map(i => text(input.groupNames?.[i], 80).trim());
  const year=v=>v===null||v===undefined||v===''?null:Number(v);
  const yearFrom=year(input.yearFrom),yearTo=year(input.yearTo);
  if([yearFrom,yearTo].some(v=>v!==null&&(!Number.isInteger(v)||v<1500||v>new Date().getFullYear()+1))||yearFrom&&yearTo&&yearFrom>yearTo)throw Error('INVALID_YEAR_RANGE');
  const monthFrom=input.monthFrom===undefined?(yearFrom?yearFrom+'-01':''):String(input.monthFrom||''),monthTo=input.monthTo===undefined?(yearTo?yearTo+'-12':''):String(input.monthTo||'');
  if([monthFrom,monthTo].some(v=>v&&(!monthOnly(v)||v!==monthOnly(v)||Number(v.slice(0,4))>new Date().getFullYear()+1))||monthFrom&&monthTo&&monthFrom>monthTo)throw Error('INVALID_MONTH_RANGE');
  const authorRole=['first','corresponding'].includes(input.authorRole)?input.authorRole:'either';
  const authorLists=authorGroups({name:input.authorName,school:input.authorSchool,role:authorRole});
  const authorName=authorLists.map(g=>g.map(p=>p.name).join(' & ')).join('; '),authorSchool=authorLists.map(g=>g.map(p=>p.school).join(' & ')).join('; ');
  return {groups,groupNames,journals,maxPages,language:input.language==='en'?'en':'zh',enrich:true,authorName,authorSchool,authorRole,monthFrom,monthTo,yearFrom:monthFrom?Number(monthFrom.slice(0,4)):null,yearTo:monthTo?Number(monthTo.slice(0,4)):null};
}
function searchSettings(settings) {
  return validateSettings(settings);
}
function queryFor(group, journal = '') {
  const quote = s => '"' + s.replace(/["\\]/g,' ').trim() + '"';
  return (group.length>1?'('+group.map(quote).join(' OR ')+')':group.map(quote).join('')) + (journal ? ' source:' + quote(journal) : '');
}
function queryPlan(settings) {
  // One query per distinct phrase so a common keyword cannot crowd out another.
  const terms=new Map();
  settings.groups.forEach((g,i)=>g.forEach(raw=>{const term=raw.trim(),key=identityText(term);if(!key)return;if(!terms.has(key))terms.set(key,{term,groups:[]});const entry=terms.get(key);if(!entry.groups.includes(i))entry.groups.push(i);}));
  const journals=settings.journals.length?settings.journals:[''];
  const plan=[...terms.values()].flatMap(({term,groups})=>journals.map(j=>({group:groups[0],groups:[...groups],journal:j,q:queryFor([term],j).trim()})));
  if(!plan.length&&settings.authorName){const pairs=authorPairs({name:settings.authorName,school:settings.authorSchool,role:settings.authorRole||'either'});return pairs.flatMap(p=>journals.map(j=>({group:0,groups:[],journal:j,q:'author:'+queryFor([p.name])+' '+queryFor([p.school],j)})));}
  return plan;
}
function paperId(p) { return crypto.createHash('sha256').update(p.doi ? 'doi:'+p.doi.toLowerCase() : 'title:'+norm(p.title)+'|'+norm(p.journal)+'|'+p.year).digest('hex').slice(0,24); }
function normalizePaper(raw) {
  const p = {
    title:clean(raw.title), doi:doiFrom(raw.doi || ''), url:safeURL(raw.url || raw.link),
    pdf:safeURL(raw.pdf), abstract:cleanAbstract(raw.abstract), snippet:clean(raw.snippet),
    journal:clean(raw.journal), year:text(raw.year,4),
    publicationDate:/^\d{4}-\d{2}-\d{2}$/.test(raw.publicationDate||'')?raw.publicationDate:'',
    publicationMonth:monthOnly(raw.publicationMonth||raw.publicationDate),
    authors:(Array.isArray(raw.authors) ? raw.authors : []).slice(0,5000).map(a=>({name:clean(typeof a==='string'?a:a.name),...(safeURL(a.id)?{id:safeURL(a.id)}:{}), ...(typeof a.first==='boolean'?{first:a.first}:{}), ...(typeof a.corresponding==='boolean'?{corresponding:a.corresponding}:{}), evidence:text(a.evidence,100)})).filter(a=>a.name),
    authorDetails:(Array.isArray(raw.authorDetails)?raw.authorDetails:[]).slice(0,5000).map(a=>({name:clean(a.name),id:safeURL(a.id),affiliations:(a.affiliations||[]).slice(0,20).map(clean)})),
    keywords:(Array.isArray(raw.keywords)?raw.keywords:[]).slice(0,100).map(x=>text(x,200)),
    topics:(Array.isArray(raw.topics)?raw.topics:[]).slice(0,100).map(x=>text(x,200)),
    sources:(Array.isArray(raw.sources)?raw.sources:[]).slice(0,10).map(x=>text(x,100)),
    metadataStatus:text(raw.metadataStatus || 'pending',100), metadataNote:text(raw.metadataNote,500),
    starred:!!raw.starred, read:!!raw.read,
    tags:(Array.isArray(raw.tags)?raw.tags:[]).slice(0,30).map(x=>text(x,80).trim()).filter(Boolean),
    manualCorresponding:Array.isArray(raw.manualCorresponding)?raw.manualCorresponding.slice(0,100).map(x=>text(x,200)):null,
    addedAt: Number.isFinite(raw.addedAt) ? raw.addedAt : Date.now(),
    groups:Array.isArray(raw.groups)?raw.groups.filter(x=>Number.isInteger(x)&&x>=0&&x<3):[],
    groupLabels:Array.isArray(raw.groupLabels)?raw.groupLabels.slice(0,12).map(x=>text(x,80)):[],
    groupRefs:Array.isArray(raw.groupRefs)?raw.groupRefs.filter(x=>/^manual:[0-2]$/.test(x)):[],
    authorSearches:Array.isArray(raw.authorSearches)?raw.authorSearches.map(x=>({name:String(x.name||''),school:String(x.school||''),role:['first','corresponding'].includes(x.role)?x.role:'either',mode:x.mode==='group'?'group':'individual'})):[],
    authorVerification:Array.isArray(raw.authorVerification)?raw.authorVerification.map(x=>({name:text(x.name,1200),school:text(x.school,2200),role:['first','corresponding'].includes(x.role)?x.role:'either',mode:x.mode==='group'?'group':'individual',status:x.status==='confirmed'?'confirmed':'unconfirmed'})):[],
    abstractViews:raw.abstractViews && typeof raw.abstractViews==='object' ? Object.fromEntries(['en','zh','ds'].filter(k=>typeof raw.abstractViews[k]==='string').map(k=>[k,text(raw.abstractViews[k],80000)])) : {},
    abstractViewsSource:text(raw.abstractViewsSource,80000)
  };
  if (!p.title) throw Error('EMPTY_TITLE');
  p.id = paperId(p); return p;
}
function fromScholar(r, group) {
  const summary=text(r.publication_info?.summary);
  const journal=summary.match(/\s[-–]\s(.+?),?\s*\b(?:19|20)\d{2}\b/)?.[1]?.replace(/[,\s]+$/,'')||'';
  return normalizePaper({title:r.title, link:r.link, snippet:r.snippet,
    authors:r.publication_info?.authors?.map(x=>({name:x.name,evidence:'Scholar author list; order not verified'})) || [],
    year:r.publication_info?.summary?.match(/\b(19|20)\d{2}\b/)?.[0] || '',
    journal,
    doi:doiFrom(r.link), pdf:r.resources?.find(x=>x.file_format==='PDF')?.link,
    sources:['Google Scholar / SerpApi'], groups:[group]});
}
function mergePaper(previous, next) {
  if (!previous) return next;
  const merged = {...previous, ...next, id:previous.id, starred:previous.starred, read:previous.read, tags:previous.tags,
    manualCorresponding:previous.manualCorresponding, addedAt:previous.addedAt,
    groups:[...new Set([...previous.groups,...next.groups])],sources:[...new Set([...previous.sources,...next.sources])],
    groupLabels:[...new Set([...(previous.groupLabels||[]),...(next.groupLabels||[])])],
    groupRefs:[...new Set([...(previous.groupRefs||[]),...(next.groupRefs||[])])],
    authorSearches:[...(previous.authorSearches||[]),...(next.authorSearches||[])].filter((x,i,a)=>a.findIndex(y=>JSON.stringify(y)===JSON.stringify(x))===i),
    authorVerification:mergeAuthorVerification(previous.authorVerification,next.authorVerification)};
  for (const field of ['doi','url','pdf','abstract','journal','year','publicationDate','publicationMonth']) if (!next[field]) merged[field]=previous[field];
  for (const field of ['authors','authorDetails','keywords','topics']) if (!next[field]?.length || (field==='authors' && next.metadataStatus==='pending' && previous.metadataStatus!=='pending')) merged[field]=previous[field];
  if (next.metadataStatus==='pending' && previous.metadataStatus!=='pending') {merged.metadataStatus=previous.metadataStatus;merged.metadataNote=previous.metadataNote;}
  if (merged.abstract === previous.abstract) {
    merged.abstractViews = {...(previous.abstractViews||{}), ...(next.abstractViewsSource===merged.abstract ? next.abstractViews : {})};
    merged.abstractViewsSource = previous.abstractViewsSource || '';
  } else { merged.abstractViews = {}; merged.abstractViewsSource = ''; }
  if(isTruncatedTitle(next.title)&&!isTruncatedTitle(previous.title))merged.title=previous.title;
  merged.authorDetails=mergeAuthorDetails(previous.authorDetails,next.authorDetails);
  return merged;
}
function upsert(papers, incoming) {
  const pos = papers.findIndex(p => {
    if(p.doi&&incoming.doi)return p.doi.toLowerCase()===incoming.doi.toLowerCase();
    return norm(p.title)===norm(incoming.title)&&(!p.journal||!incoming.journal||norm(p.journal)===norm(incoming.journal))&&(!p.year||!incoming.year||p.year===incoming.year);
  });
  if (pos<0) { papers.unshift(incoming); return {paper:incoming, added:true}; }
  papers[pos]=mergePaper(papers[pos],incoming);return {paper:papers[pos],added:false};
}
function journalMatch(p, journals) { return !!p.journal && journals.some(j=>norm(j)===norm(p.journal)); }
function corresponding(p) { return p.manualCorresponding !== null ? p.manualCorresponding : p.authors.filter(a=>a.corresponding).map(a=>a.name); }
function migrateAuthorMode(config){if(config.authorMatchMode==='group'){const names=String(config.authorName||'').split(/[;；\r\n]+/).map(s=>s.trim()).filter(Boolean),schools=String(config.authorSchool||'').split(/[;；\r\n]+/).map(s=>s.trim()).filter(Boolean);if(names.length===2&&schools.length===2){config.authorName=names.join(' & ');config.authorSchool=schools.join(' & ');}}delete config.authorMatchMode;}
class Store {
  constructor(dir) {
    this.file=path.join(dir,'library.json');fs.mkdirSync(dir,{recursive:true});
    this.data=defaults();
    if(fs.existsSync(this.file)) {try {this.data=JSON.parse(fs.readFileSync(this.file,'utf8'));}catch {const backup=this.file+'.bak';if(!fs.existsSync(backup))throw Error('STORE_CORRUPT');this.data=JSON.parse(fs.readFileSync(backup,'utf8'));fs.copyFileSync(this.file,this.file+'.corrupt-'+Date.now());fs.copyFileSync(backup,this.file);}}
    if(!Array.isArray(this.data.papers)||!this.data.settings||!Array.isArray(this.data.runs)||this.data.version!==1)throw Error('STORE_CORRUPT');
    const s=this.data.settings;
    s.groupNames ||= ['','',''];
    // Retire the old digest without removing any papers, annotations or stars.
    this.retireTask = Boolean(s.scheduleEnabled || s.schedulePath);
    for(const key of Object.keys(s))if(/^schedule|^(weekly|retryAfter|lastScheduleSuccess)$/.test(key))delete s[key];
    delete s.panelsCollapsed?.weekly;
    delete this.data.deliveryLedger;
    this.data.runs=this.data.runs.filter(run=>!run.scheduled);
    for(const run of this.data.runs){delete run.scheduled;delete run.queryConfig?.scheduleDay;delete run.queryConfig?.scheduleTime;}
    this.data.readings ||= [];
    s.deepseekModel ||= 'deepseek-flash';s.aiProvider ||= 'deepseek';s.gptModel ||= 'gpt-4.1';s.writing ||= {journals:[],type:'期刊'};
    for(const config of [s,s.writing])config.journals=[...new Set((config.journals||[]).map(journalName))];
    s.appearance ||= {theme:'light',fontSize:13};
    s.panelsCollapsed ||= {inbox:false,all:false,saved:false};
    migrateAuthorMode(s);
    if(!Array.isArray(s.savedAuthors))s.savedAuthors=[];
    s.authorName ||= '';s.authorSchool ||= '';s.authorRole ||= 'either';
    s.yearFrom ??= null;s.yearTo ??= null;
    s.monthFrom ??= s.yearFrom?s.yearFrom+'-01':'';s.monthTo ??= s.yearTo?s.yearTo+'-12':'';
    s.enrich=true;
    this.data.ideas ||= [];this.data.chats ||= [];this.data.favoritePapers ||= [];this.data.gptUsage ||= [];
    for(const chat of this.data.chats) for(const m of chat.messages||[]) if(m.status==='pending'){m.status='failed';m.error='AI_INTERRUPTED';}
    for(const p of this.data.papers){p.abstractViews ||= {};p.groupLabels ||= [];delete p.weeklyRuns;delete p.weeklyDeliveries;if(p.groupRefs?.some(ref=>ref.startsWith('weekly:'))){p.groupRefs=p.groupRefs.filter(ref=>ref.startsWith('manual:'));p.groupLabels=p.groupRefs.map(ref=>s.groupNames[Number(ref.split(':')[1])]||'').filter(Boolean);}p.authorDetails||=[];p.authorSearches||=[];const cleaned=cleanAbstract(p.abstract);if(cleaned!==p.abstract){p.abstract=cleaned;p.abstractViews={};p.abstractViewsSource='';}}
    if(!this.data.dsAnalogyVersion){for(const p of this.data.papers)delete p.abstractViews.ds;this.data.dsAnalogyVersion=1;}
    if(this.data.secrets) delete this.data.secrets.openalex;
  }
  save() {const tmp=this.file+'.tmp';fs.writeFileSync(tmp,JSON.stringify(this.data));if(fs.existsSync(this.file))fs.copyFileSync(this.file,this.file+'.bak');fs.renameSync(tmp,this.file);}
  // Persist the list independently of the active query and any unfinished settings.
  updateSavedAuthor(input) {
    const {action,id}=input||{};
    const settings=this.data.settings, previous=settings.savedAuthors;
    const index=previous.findIndex(item=>item.id===id);
    if(id!==undefined && (typeof id!=='string'||index<0))throw Error('SAVED_AUTHOR_MISSING');
    const next=previous.slice();
    if(action==='delete' && index>=0 && input.confirm===true){
      next.splice(index,1);
    }else if(action==='save'){
      if(typeof input.name!=='string'||typeof input.school!=='string')throw Error('INVALID_SAVED_AUTHOR');
      const name=input.name.trim(),school=input.school.trim();
      if(!name||!school||/[;；&＆\r\n]/.test(name+school))throw Error('INVALID_SAVED_AUTHOR');
      if(name.length>100||school.length>200)throw Error('AUTHOR_LIST_LIMIT');
      if(previous.some((item,i)=>i!==index && identityText(item.name)===identityText(name) &&
          identityText(item.school)===identityText(school)))throw Error('DUPLICATE_SAVED_AUTHOR');
      const entry={id:id??crypto.randomUUID(),name,school};
      if(index<0)next.unshift(entry);
      else next[index]=entry;
    }else throw Error('INVALID_SAVED_AUTHOR');
    settings.savedAuthors=next;
    try{this.save();}catch(error){settings.savedAuthors=previous;throw error;}
    return next;
  }
  resetPreservingAPI(){
    const {settings,secrets,ideas,favoritePapers,chats}=this.data;
    const fresh=defaults();
    for(const key of ['groups','groupNames','journals','maxPages','savedAuthors','authorName','authorSchool','authorRole','monthFrom','monthTo','yearFrom','yearTo','enrich','language','aiProvider','deepseekModel','gptModel','chatProvider']){
      if(settings[key]!==undefined)fresh.settings[key]=structuredClone(settings[key]);
    }
    Object.assign(fresh,{chats:chats||[],secrets:secrets||{},ideas:ideas||[],favoritePapers:favoritePapers||[]});
    this.data=fresh;this.save();fs.writeFileSync(this.file+'.bak',JSON.stringify(this.data));
    for(const file of fs.readdirSync(path.dirname(this.file)))if(/^library\.json\.corrupt-\d+$/.test(file))fs.unlinkSync(path.join(path.dirname(this.file),file));
    return this.data;
  }
}
function removeChat(data,{id,messageId}){const chat=data.chats.find(c=>c.id===id);if(!chat)throw Error('NOT_FOUND');if(!messageId){data.chats=data.chats.filter(c=>c.id!==id);return;}const at=chat.messages.findIndex(m=>m.id===messageId&&m.role==='user');if(at<0)throw Error('NOT_FOUND');let end=at+1;while(end<chat.messages.length&&chat.messages[end].role!=='user')end++;const oldTitle=chat.messages[at].content.trim().slice(0,48);chat.messages.splice(at,end-at);if(!chat.messages.length)data.chats=data.chats.filter(c=>c.id!==id);else{if(chat.title===oldTitle)chat.title=chat.messages.find(m=>m.role==='user')?.content.trim().slice(0,48)||chat.title;chat.updatedAt=Date.now();}}
module.exports={text,journalName,norm,clean,cleanAbstract,isTruncatedTitle,mergeAuthorDetails,correspondingInstitutions,renameGroup,peopleList,identityText,authorGroups,authorPairs,authorGroupStatus,matchesAuthor,recordAuthorVerification,monthOnly,removeChat,defaults,safeURL,doiFrom,validateSettings,searchSettings,queryFor,queryPlan,paperId,normalizePaper,fromScholar,mergePaper,upsert,journalMatch,corresponding,Store};
