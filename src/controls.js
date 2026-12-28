'use strict';
const AUTHOR_GITHUB_URL='https://github.com/ruiyingyang-ryyang';
let paperSelected=new Set(),preferenceTimer,pendingAppearance=null,appearanceRevision=0,balances=null,balanceBusy=false,balanceError='';
const moreLabels={zh:{appearance:'显示设置',theme:'主题',light:'日间',dark:'夜间',font:'字号',reset:'清空并重新开始',resetHelp:'清空论文列表、星标、论文解读、标签和运行记录。保留快速检索中的对话、未发送的草稿和历史搜索词，以及已保存的检索设置、研究想法、本机 PDF 与标注数据、DeepSeek / GPT / SerpApi 密钥和连接模型，不会更改服务商账户、用量或账单。已导出的文件不会删除。',resetConfirm:'确认清空，保留对话和检索设置',authorOptional:"作者姓名",schoolOptional:"对应学校 / 机构",years:'发表年份限制',fromYear:'起始年份',toYear:'结束年份',yearHelp:'留空不限制；填写后只收录范围内的论文。',useAI:'使用所选 AI 接口按研究主题归纳',selected:'已选',papersUnit:'篇',exported:'导出完成',corrShort:'通讯',firstShort:'首作',range:'日期范围',stopExport:'停止导出'},en:{appearance:'Appearance',theme:'Theme',light:'Light',dark:'Dark',font:'Text size',reset:'Start over',resetHelp:'Clear papers, stars, analyses, tags and runs. Keep Quick Search conversations, drafts, history filters, saved search settings, research ideas, local PDFs and annotations, DeepSeek / GPT / SerpApi keys and the connection model. Provider accounts, usage, billing and exported files remain intact.',resetConfirm:'Keep chats and search settings',authorOptional:"Author names",schoolOptional:"Institution",years:'Publication year range',fromYear:'From year',toYear:'To year',yearHelp:'Leave blank for no limit. Only papers in the chosen years are collected.',useAI:'Summarize research themes with the selected AI',selected:'Selected',papersUnit:'papers',exported:'Export complete',corrShort:'Corr.',firstShort:'First',range:'Date range',stopExport:'Stop export'}};

Object.assign(moreLabels.zh,{font:'字号',resetShort:'重新开始',fromYear:'起始年月',toYear:'结束年月',yearHelp:'留空不限制；填写后只收录范围内的论文，缺少发表月份的候选排除。',authorOptional:"作者姓名",schoolOptional:"对应学校 / 机构",balance:'API 用量与余量',refreshBalance:'刷新余量',balanceHelp:'查询已保存密钥所属账户的余额或剩余检索次数，不发起论文检索或模型对话。',noSavedKey:'未保存密钥',checking:'正在查询…',searchesLeft:'剩余检索次数',available:'账户可用',unavailable:'当前余额不可用',checked:'查询时间',deleteChat:'删除对话',deleteQuestion:'删除此问题',deleteChatHelp:'删除这条对话及其中的全部问题和回答。',deleteQuestionHelp:'删除这个问题及对应回答，保留本对话的其他内容。',delete:'确认删除'});
Object.assign(moreLabels.en,{font:'Text size',resetShort:'Start over',fromYear:'From month',toYear:'Through month',yearHelp:'Leave blank for no limit. Papers without a known publication month are excluded when a range is set.',authorOptional:"Author names",schoolOptional:"Institution",balance:'API usage & balance',refreshBalance:'Refresh balance',balanceHelp:'Query saved accounts for balance and remaining searches without a model conversation or paper search.',noSavedKey:'No saved key',checking:'Checking…',searchesLeft:'Searches remaining',available:'Account available',unavailable:'Balance unavailable',checked:'Last checked',deleteChat:'Delete conversation',deleteQuestion:'Delete question',deleteChatHelp:'Delete this conversation and all its questions and answers.',deleteQuestionHelp:'Delete this question and its answer. Keep the rest of the conversation.',delete:'Delete'});
Object.assign(moreLabels.zh,{authorSearchHelp:'作者和作者组数量不限。用 & 连接同组共同作者，用分号连接多个作者条件组；组内作者必须共同出现在论文中，组间任一组命中即可。作者姓名和机构按相同分组、相同顺序对应。'});
Object.assign(moreLabels.en,{authorSearchHelp:'Search for any number of authors or groups. Join coauthors in the same group with & and separate alternative groups with semicolons. All authors in a group must appear on the same paper; any matching group qualifies. Author names and institutions correspond by group and position.'});

Object.assign(moreLabels.zh,{selectFiltered:'选择当前筛选结果',exportSelectedMD:'导出已选论文 MD',exportSelectedTitle:'导出筛选论文',exportSelectedHelp:'在指定文件夹生成一份 Markdown 文件，包含已选论文的信息和摘要。可选按研究主题归纳；启用后会调用所选 AI 接口。一次最多导出 1000 篇。',exportSelectedNow:'选择文件夹并导出'});
Object.assign(moreLabels.en,{selectFiltered:'Select current results',exportSelectedMD:'Export selected papers MD',exportSelectedTitle:'Export selected papers',exportSelectedHelp:'Create one Markdown file in the chosen folder with the selected papers and abstracts. Optionally summarize research themes with the selected AI provider. Up to 1,000 papers per export.',exportSelectedNow:'Choose folder & export'});
const u=k=>moreLabels[state?.settings.language||'zh'][k]||k;
function appearance(){return state.settings.appearance||{theme:'light',fontSize:13};}
function applyAppearance(){const p=appearance();document.documentElement.dataset.theme=p.theme==='dark'?'dark':'light';document.documentElement.style.setProperty('--app-font',Math.max(11,Math.min(20,p.fontSize||13))+'px');}
async function saveAppearance(value){if(editingSettings())draft=capture();const revision=++appearanceRevision;pendingAppearance={...appearance(),...value};state.settings.appearance={...pendingAppearance};applyAppearance();const result=await call('appearance',{...pendingAppearance});if(revision===appearanceRevision){pendingAppearance=null;if(result&&result.settings)state=normalState(result);}}
function appearancePanel(){return '<section class="appearance-panel"><label class="appearance-row" for="font-size"><span>'+u('font')+'</span><output id="font-value" for="font-size">'+(appearance().fontSize||13)+'</output></label><input id="font-size" type="range" min="11" max="20" step="1" value="'+(appearance().fontSize||13)+'" aria-label="'+u('font')+'"><div class="font-endpoints"><span>11</span><span>20</span></div></section>';}
// A name alone cannot identify a saved record: the institution and grouping must match too.
function syncAuthorInk(){
  const normalize=value=>value.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
  const pair=(name,school)=>JSON.stringify([normalize(name),normalize(school)]);
  const saved=new Set((state.settings.savedAuthors||[]).map(a=>pair(a.name,a.school)));
  const names=$('#settings-author-name'),schools=$('#settings-author-school');
  if(names&&schools){
    const groups=parseAuthorGroups(names.value),orgs=parseAuthorGroups(schools.value);
    const match=groups.length>0&&groups.length===orgs.length&&groups.every((group,i)=>
      group.length===orgs[i].length&&group.every((name,j)=>saved.has(pair(name,orgs[i][j]))));
    for(const field of [names,schools])field.classList.toggle('saved-author-match',match);
  }
  const name=$('#saved-author-name'),school=$('#saved-author-school');
  if(name&&school){
    const match=saved.has(pair(name.value,school.value));
    for(const field of [name,school])field.classList.toggle('saved-author-match',match);
  }
}
document.addEventListener('input',event=>{
  if(event.target.matches('#settings-author-name,#settings-author-school,#saved-author-name,#saved-author-school'))syncAuthorInk();
});

function authorConfig(s){return `<section class="panel author-config"><div class="row between author-heading"><h2>${t('authorLookup')}</h2>${btn('saved-authors',wx('常用作者','Saved authors'),'','small','aria-haspopup="dialog"')}</div><p class="help">${esc(u('authorSearchHelp'))}</p><label for="settings-author-name">${u('authorOptional')}</label><textarea id="settings-author-name" rows="2">${esc(s.authorName||'')}</textarea><div class="field"><label for="settings-author-school">${u('schoolOptional')}</label><textarea id="settings-author-school" rows="2">${esc(s.authorSchool||'')}</textarea></div><div class="field"><label for="settings-author-role">${t('authorRole')}</label><select id="settings-author-role">${option('either',t('eitherRole'),s.authorRole||'either')}${option('first',t('first'),s.authorRole)}${option('corresponding',t('corr'),s.authorRole)}</select></div>${view==='settings'?`<div class="year-range">${monthField('month-from',u('fromYear'),s.monthFrom??(s.yearFrom?s.yearFrom+'-01':''))}${monthField('month-to',u('toYear'),s.monthTo??(s.yearTo?s.yearTo+'-12':''))}</div>`:''}</section>`;}

function ymd(value){const d=new Date(value);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}
function paperSelectionTools(){return '<section class="filter-tools paper-selection-tools"><div class="filter-actions"><span id="paper-selected-count">'+u('selected')+' '+paperSelected.size+' '+u('papersUnit')+'</span>'+btn('paper-select-all',u('selectFiltered'),'check','small')+btn('paper-export',u('exportSelectedMD'),'download','primary small')+(state.activeAi.includes('paper-export')?btn('cancel-ai',u('stopExport'),'close','small','data-id="paper-export"'):'')+'</div></section>';}
function resetSession(){reset101();writingDraft=null;writingBusy=false;selected=null;draft=null;view='inbox';chatSending=false;filter='';groupFilter='';authorFilter='';tagFilter='';journalFilter='';activeAuthorQuery=null;ideaDraft={id:'',body:''};showRead={inbox:false};publicationRange={from:'',to:''};paperSelected.clear();if(typeof resetReading==='function')resetReading();abstractModes={};abstractBusy.clear();page=0;modal=null;}
function authorFeedbackHTML(){return `<p class="field">${wx('是否前往作者的 GitHub 主页？','Open the author’s GitHub profile?')}</p><p class="feedback-homepage">${AUTHOR_GITHUB_URL}</p><p class="help feedback-network-note">${wx('访问 GitHub 可能需要科学上网。','Accessing GitHub may require a VPN or proxy, depending on your network.')}</p><div class="row modal-actions">${btn('modal-close',t('cancel'))}${btn('confirm-author-feedback',wx('确认跳转','Open GitHub'),'external','primary')}</div>`;}
function controlsModal(){let content='',title='';if(modal.kind==='saved-authors'){title=wx('常用作者','Saved authors');content=savedAuthorsHTML();}if(modal.kind==='author-feedback'){title=wx('问题反馈','Feedback');content=authorFeedbackHTML();}if(modal.kind==='appearance'){title=u('appearance');content=appearancePanel();}if(modal.kind==='date-picker'){title=publicationLabel(modal.field);content=datePicker();}if(modal.kind==='month-picker'){title=modal.field==='month-from'?u('fromYear'):u('toYear');content=monthPicker();}if(modal.kind==='reset'){title=u('reset');content=`<p class="reset-description">${u('resetHelp')}</p><div class="row modal-actions">${btn('modal-close',t('cancel'))}${btn('reset-confirm',u('resetConfirm'),'refresh','primary')}</div>`;}if(modal.kind==='balance'){title=u('balance');content=balanceHTML();}if(modal.kind==='idea-delete'){
  title=wx('删除研究想法','Delete research idea');
  const idea=(state.ideas||[]).find(item=>item.id===modal.id);
  content=`<p class="reset-description">${wx('确认删除这条研究想法？','Delete this research idea?')}</p><p class="idea-preview">${esc((idea?.body||'').slice(0,140))}</p><div class="row modal-actions">${btn('modal-close',t('cancel'))}${btn('idea-delete-confirm',u('delete'),'trash','primary')}</div>`;
}if(modal.kind==='chat-delete'){title=u(modal.messageId?'deleteQuestion':'deleteChat');content='<p class="reset-description">'+u(modal.messageId?'deleteQuestionHelp':'deleteChatHelp')+'</p><div class="row modal-actions">'+btn('modal-close',t('cancel'))+btn('delete-chat-confirm',u('delete'),'trash','primary')+'</div>';}if(modal.kind==='paper-export'){title=u('exportSelectedTitle');content='<p class="help">'+u('exportSelectedHelp')+'</p><p>'+u('selected')+' '+paperSelected.size+' '+u('papersUnit')+'</p><label class="checkbox field"><input id="paper-export-ai" type="checkbox" '+(hasAIKey()?'checked':'')+'>'+u('useAI')+'</label><div class="row modal-actions">'+btn('modal-close',t('cancel'))+btn('export-papers-confirm',u('exportSelectedNow'),'download','primary')+'</div>';}return `<div class="modal-backdrop" data-action="modal-backdrop"><section class="modal ${modal.kind==='saved-authors'?'saved-authors-modal':modal.kind==='balance'?'balance-modal':modal.kind==='date-picker'?'date-picker-modal':''}" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div class="row between modal-header"><h2 id="modal-title">${title}</h2>${btn('modal-close','','close','ghost icon',`id="modal-close" aria-label="${t('close')}"`)}</div>${content}</section></div>`;}
async function additionalAction(a,b){
 if(a==='saved-authors'||a.startsWith('saved-author-')){await savedAuthorAction(a,b);return true;}
 if(a==='author-feedback'){openModal({kind:'author-feedback'});return true;}
 if(a==='confirm-author-feedback'){
  if(modal?.kind!=='author-feedback')return true;
  b.disabled=true;
  try{await call('open-external',AUTHOR_GITHUB_URL);closeModal();}catch(error){b.disabled=false;throw error;}
  return true;
 }
 if(a==='toggle-tools'){const current=view,collapsed=!toolsCollapsed();state.settings.panelsCollapsed={...state.settings.panelsCollapsed,[current]:collapsed};render();const result=await call('workspace-panel',{view:current,collapsed});if(result?.settings)state=normalState(result);return true;}


 if(a==='choose-date'){
  if(!['publication-from','publication-to'].includes(b.dataset.field))return true;
  const value=b.dataset.value||ymd(new Date()),[year,month,day]=value.split('-').map(Number);openModal({kind:'date-picker',field:b.dataset.field,year,month,day,focusId:b.id});return true;
 }
 if(a==='date-month-prev'||a==='date-month-next'){const date=new Date(modal.year,modal.month-1+(a==='date-month-prev'?-1:1),1);if(updatePickerMonth(date.getFullYear(),date.getMonth()+1))render();return true;}
 if(a==='date-pick-day'){modal.day=Number(b.dataset.day);for(const day of $$('.date-day')){const active=Number(day.dataset.day)===modal.day;day.classList.toggle('is-selected',active);day.setAttribute('aria-pressed',String(active));}return true;}
 if(a==='apply-date'||a==='clear-date'){
  if(a==='apply-date'&&!updatePickerMonth(Number($('#date-picker-year').value),Number($('#date-picker-month').value)))throw Error('INVALID_DATE');
  const value=a==='clear-date'?'':modal.year+'-'+String(modal.month).padStart(2,'0')+'-'+String(modal.day).padStart(2,'0');
  if(modal.field.startsWith('publication-')){
    const bound=modal.field==='publication-from'?'from':'to';
    publicationRange=PaperFilters.validateRange({...publicationRange,[bound]:value});
  }
  selected=null;page=0;closeModal();return true;
 }
 if(a==='choose-month'){openModal({kind:'month-picker',field:b.dataset.field,value:b.dataset.value});return true;}
 if(a==='apply-month'||a==='clear-month'){let value='';if(a==='apply-month'){const year=Number($('#month-year').value);if(!Number.isInteger(year)||year<1500||year>new Date().getFullYear()+1)throw Error('INVALID_MONTH_RANGE');value=year+'-'+$('#month-number').value;}draft[modal.field==='month-from'?'monthFrom':'monthTo']=value;draft.yearFrom=null;draft.yearTo=null;closeModal();return true;}

 if(a==='api-balance'){await refreshBalances(true);return true;}
 if(a==='refresh-balance'){await refreshBalances();return true;}
 if(a==='delete-chat'||a==='delete-question'){openModal({kind:'chat-delete',id:b.dataset.id,messageId:b.dataset.messageId});return true;}
 if(a==='delete-chat-confirm'){b.disabled=true;const deleting=modal.id;state=normalState(await call('chat-delete',{id:deleting,messageId:modal.messageId,confirm:true}));if(!state.chats.some(c=>c.id===chatId)){chatId=state.chats[0]?.id||null;chatInput='';}closeModal();return true;}
 if(a==='appearance'){openModal({kind:'appearance'});return true;}
 if(a==='toggle-theme'||a==='set-theme'){await saveAppearance({theme:a==='set-theme'?b.dataset.theme:appearance().theme==='dark'?'light':'dark'});render();return true;}
 if(a==='reset-dialog'){openModal({kind:'reset'});return true;}
 if(a==='reset-confirm'){b.disabled=true;await flushGroupRenames();clearTimeout(preferenceTimer);pendingAppearance=null;appearanceRevision++;state=normalState(await call('reset-app',{confirm:true}));resetSession();render();toast(t('savedOK'));return true;}
 if(a==='paper-check'){const id=b.dataset.id;if(!paperSelected.has(id)&&paperSelected.size>=1000)throw Error('EXPORT_SELECTION_LIMIT');if(paperSelected.has(id))paperSelected.delete(id);else paperSelected.add(id);renderResults({preserveListPosition:true});const counter=$('#paper-selected-count');if(counter)counter.textContent=u('selected')+' '+paperSelected.size+' '+u('papersUnit');return true;}
 if(a==='paper-select-all'){const ids=filtered().map(p=>p.id),all=ids.length&&ids.every(id=>paperSelected.has(id));if(!all&&paperSelected.size+ids.filter(id=>!paperSelected.has(id)).length>1000)throw Error('EXPORT_SELECTION_LIMIT');for(const id of ids)if(all)paperSelected.delete(id);else paperSelected.add(id);render();return true;}
 if(a==='paper-export'){if(!paperSelected.size)throw Error('EXPORT_SELECTION_REQUIRED');openModal({kind:'paper-export'});return true;}
 if(a==='export-papers-confirm'){b.disabled=true;const input={ids:[...paperSelected],useAI:$('#paper-export-ai').checked};const result=await call('export-selected-md',input);closeModal();if(result)toast(u('exported')+' · '+result.papers+' '+u('papersUnit')+' · '+result.files.length+' MD');return true;}
 return false;
}
document.addEventListener('input',e=>{if(e.target.id==='font-size'){appearanceRevision++;pendingAppearance={...appearance(),fontSize:Number(e.target.value)};state.settings.appearance={...pendingAppearance};applyAppearance();$('#font-value').textContent=e.target.value;clearTimeout(preferenceTimer);const value=Number(e.target.value);preferenceTimer=setTimeout(()=>saveAppearance({fontSize:value}).catch(err=>toast(message(err.message))),400);}});
document.addEventListener('change',e=>{switch(e.target.id){case'date-picker-year':case'date-picker-month':{if(modal?.kind!=='date-picker')return;const field=e.target.id;if(updatePickerMonth(Number($('#date-picker-year').value),Number($('#date-picker-month').value))){render();$('#'+field)?.focus();}return;}default:return;}});

document.addEventListener('change',e=>{if(e.target.id==='font-size'){clearTimeout(preferenceTimer);saveAppearance({fontSize:Number(e.target.value)}).catch(err=>toast(message(err.message)));}});
function topbarTools(){const tool=(action,label,ico,cls='')=>'<button data-action="'+action+'" class="topbar-tool small '+cls+'" title="'+esc(label)+'" aria-label="'+esc(label)+'">'+icon(ico)+'<span class="tool-label">'+esc(label)+'</span></button>';return tool('toggle-theme',u(appearance().theme==='dark'?'light':'dark'),appearance().theme==='dark'?'sun':'moon','theme-tool')+tool('author-feedback',wx('问题反馈','Feedback'),'external','feedback-tool')+tool('api-balance',u('balance'),'wallet')+tool('appearance',u('font'),'type')+tool('reset-dialog',u('resetShort'),'refresh')+tool('language',state.settings.language==='zh'?'EN / 中':'中 / EN','globe','language-tool');}
function balanceHTML(){return balance101HTML();}
async function refreshBalances(open=false){
 if(balanceBusy){if(open&&modal?.kind!=='balance')openModal({kind:'balance'});return;}
 balanceBusy=true;balanceError='';
 if(open){balances=null;openModal({kind:'balance'});}else renderModal();
 try{balances=await call('api-balance',{period:usagePeriod});}
 catch(error){balanceError=message(error.message);throw error;}
 finally{balanceBusy=false;if(modal?.kind==='balance')renderModal();}
}

function monthField(id,label,value){const text=value?(state.settings.language==='zh'?value.slice(0,4)+' 年 '+Number(value.slice(5))+' 月':value):(state.settings.language==='zh'?'不限':'Any month');return `<div class="month-field"><span>${label}</span><input type="hidden" id="${id}" value="${esc(value)}"><button class="month-button" data-action="choose-month" data-field="${id}" data-value="${esc(value)}" aria-label="${label}"><span>${esc(text)}</span>${icon('calendar')}</button></div>`;}
function monthPicker(){const zh=state.settings.language==='zh',value=modal.value||new Date().getFullYear()+'-01';return `<div class="month-picker-grid"><label for="month-year">${zh?'年份':'Year'}<input id="month-year" type="number" min="1500" max="${new Date().getFullYear()+1}" value="${value.slice(0,4)}"></label><label for="month-number">${zh?'月份':'Month'}<select id="month-number">${Array.from({length:12},(_,i)=>String(i+1).padStart(2,'0')).map(v=>option(v,zh?Number(v)+' 月':v,value.slice(5))).join('')}</select></label></div><div class="row modal-actions">${btn('clear-month',zh?'不限':'No limit')}${btn('modal-close',t('cancel'))}${btn('apply-month',t('save'),'check','primary')}</div>`;}

function dateField(id,label,value){
  return `<div class="month-field filter-date-field"><label for="${id}-trigger">${label}</label><input type="hidden" id="${id}" value="${esc(value)}"><button id="${id}-trigger" class="month-button date-button" data-action="choose-date" data-field="${id}" data-value="${esc(value)}" aria-haspopup="dialog"><span>${esc(value||wx('不限日期','Any date'))}</span>${icon('calendar')}</button></div>`;
}
function datePicker(){
  const zh=state.settings.language==='zh',{year,month,day}=modal;
  const first=(new Date(year,month-1,1).getDay()+6)%7,days=new Date(year,month,0).getDate();
  const weekdays=zh?['一','二','三','四','五','六','日']:['Mo','Tu','We','Th','Fr','Sa','Su'];
  return `<div class="date-picker-content"><div class="date-picker-heading">
    ${btn('date-month-prev','','back','ghost icon small',`id="date-month-prev" aria-label="${zh?'上个月':'Previous month'}" ${year===1500&&month===1?'disabled':''}`)}
    <label for="date-picker-year">${zh?'年份':'Year'}<input id="date-picker-year" type="number" min="1500" max="9999" value="${year}"></label>
    <label for="date-picker-month">${zh?'月份':'Month'}<select id="date-picker-month">${Array.from({length:12},(_,i)=>option(i+1,zh?(i+1)+' 月':String(i+1).padStart(2,'0'),month)).join('')}</select></label>
    ${btn('date-month-next','','arrow','ghost icon small',`id="date-month-next" aria-label="${zh?'下个月':'Next month'}" ${year===9999&&month===12?'disabled':''}`)}
  </div><div class="date-weekdays" aria-hidden="true">${weekdays.map(w=>`<span>${w}</span>`).join('')}</div>
  <div class="date-days" role="group" aria-label="${zh?'选择日期':'Choose date'}">${'<span></span>'.repeat(first)}${Array.from({length:days},(_,i)=>{const d=i+1,value=year+'-'+String(month).padStart(2,'0')+'-'+String(d).padStart(2,'0');return btn('date-pick-day',String(d),'','date-day'+(d===day?' is-selected':''),`data-day="${d}" aria-label="${value}" aria-pressed="${d===day}"`);}).join('')}</div>
  <div class="row modal-actions">${btn('clear-date',zh?'不限日期':'Any date')}${btn('modal-close',t('cancel'))}${btn('apply-date',t('save'),'check','primary')}</div></div>`;
}
function updatePickerMonth(year,month){
  if(!Number.isInteger(year)||year<1500||year>9999||!Number.isInteger(month)||month<1||month>12)return false;
  modal.year=year;modal.month=month;modal.day=Math.min(modal.day,new Date(year,month,0).getDate());return true;
}
