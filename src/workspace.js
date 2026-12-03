'use strict';
const pendingGroupRenames=new Map(),groupRenameTimers=new Map(),groupRenameQueued=new Map();let groupRenameSequence=0,groupRenameWrites=Promise.resolve();
const wx=(zh,en)=>state.settings.language==='zh'?zh:en;
function toolsCollapsed(){return !!state.settings.panelsCollapsed?.[view];}
function panelButton(){return btn('toggle-tools',wx(toolsCollapsed()?'展开工具栏':'收起工具栏',toolsCollapsed()?'Show tools':'Hide tools'),toolsCollapsed()?'chevron-down':'chevron-up','tools-toggle',`aria-expanded="${!toolsCollapsed()}" aria-controls="research-tools"`);}
function applyPendingGroupNames(s){s.settings.panelsCollapsed||={inbox:false,weekly:false,all:false,saved:false};for(const item of pendingGroupRenames.values()){const target=item.scope==='weekly'?s.settings.weekly:s.settings;target.groupNames||=['','',''];target.groupNames[item.index]=item.name;}return s;}
function correspondingUnits(p){const names=new Set(corr(p).map(norm));return [...new Map((p.authorDetails||[]).filter(a=>names.has(norm(a.name))).flatMap(a=>a.affiliations||[]).filter(Boolean).map(s=>[norm(s),s])).values()];}
function institutionsHTML(p,compact=false){const units=correspondingUnits(p),label=wx('通讯单位','Corresponding institutions'),value=units.join('; ')||t('notProvided');return compact?`<div class="paper-institutions" title="${esc(label+': '+value)}"><span>${label}: ${esc(value)}</span></div>`:`<section class="reader-institutions"><div class="reader-meta-label">${label}</div><p>${esc(value)}</p></section>`;}
function keywordGroupsHTML(s){return [0,1,2].map(i=>`<section class="keyword-group"><div class="keyword-group-heading"><span class="keyword-group-index">${String(i+1).padStart(2,'0')}</span><label class="keyword-name-wrap" for="group-name-${i}">${icon('edit')}<input id="group-name-${i}" class="group-name-input" data-index="${i}" data-scope="${view==='schedule'?'weekly':'manual'}" maxlength="80" value="${esc(s.groupNames?.[i]||'')}" placeholder="${esc([wx('空间光通信','Space optical communication'),wx('捕获与跟踪','Acquisition and tracking'),wx('自适应光学','Adaptive optics')][i])}" aria-label="${t('group')} ${i+1} ${t('groupName')}" title="${esc(groupName(s,i))}"></label><span class="keyword-group-count" id="group-count-${i}">${s.groups[i]?.length||0}/5</span></div><input id="group-${i}" class="group-input" value="${esc((s.groups[i]||[]).join(', '))}" placeholder="${esc(keywordExample(i))}" aria-label="${esc(groupName(s,i)+' · '+t('queriesTitle'))}"><div class="group-save-state" id="group-save-${i}" role="status">${wx('名称自动保存','Names save automatically')}</div></section>`).join('');}
function groupRenameStatus(item,text){const el=$('#group-save-'+item.index),input=$('#group-name-'+item.index);if(el&&input?.dataset.scope===item.scope)el.textContent=text;}
function enqueueGroupRename(key){clearTimeout(groupRenameTimers.get(key));groupRenameTimers.delete(key);const item=pendingGroupRenames.get(key);if(!item||groupRenameQueued.get(key)===item.revision)return groupRenameWrites;groupRenameQueued.set(key,item.revision);const task=groupRenameWrites.catch(()=>{}).then(async()=>{const result=await call('rename-group',{scope:item.scope,index:item.index,name:item.name});if(pendingGroupRenames.get(key)?.revision===item.revision){pendingGroupRenames.delete(key);groupRenameStatus(item,wx('已保存','Saved'));}if(result?.settings)state=normalState(result);const select=$('#group-filter');if(select)select.innerHTML=option('',t('allGroups'),groupFilter)+groupOptions();}).catch(error=>{groupRenameStatus(item,wx('保存失败，请重试','Could not save; retry'));throw error;}).finally(()=>{if(groupRenameQueued.get(key)===item.revision)groupRenameQueued.delete(key);});groupRenameWrites=task;task.catch(error=>toast(message(error.message)));return task;}
async function flushGroupRenames(){for(const key of pendingGroupRenames.keys())enqueueGroupRename(key);await groupRenameWrites;}
function queueGroupRename(input){const index=Number(input.dataset.index),scope=input.dataset.scope,name=input.value.trim(),key=scope+':'+index;draft=capture();const target=scope==='weekly'?state.settings.weekly:state.settings;target.groupNames||=['','',''];target.groupNames[index]=name;const item={scope,index,name,revision:++groupRenameSequence};pendingGroupRenames.set(key,item);input.title=name||t('group')+' '+(index+1);$('#group-'+index)?.setAttribute('aria-label',(name||t('group')+' '+(index+1))+' · '+t('queriesTitle'));groupRenameStatus(item,wx('正在保存…','Saving…'));clearTimeout(groupRenameTimers.get(key));groupRenameTimers.set(key,setTimeout(()=>enqueueGroupRename(key).catch(()=>{}),250));}
document.addEventListener('input',e=>{if(e.target.matches('.group-name-input'))queueGroupRename(e.target);});
document.addEventListener('change',e=>{if(e.target.matches('.group-name-input'))enqueueGroupRename(e.target.dataset.scope+':'+e.target.dataset.index).catch(()=>{});});
document.addEventListener('keydown',e=>{if(e.target.matches('.group-name-input')&&e.key==='Enter'){e.preventDefault();e.target.blur();}});
let ideaDraft={id:'',body:''}, showRead={inbox:false,weekly:false}, publicationRange={from:'',to:''};
function ideasHTML(){
  const ideas=[...(state.ideas||[])].sort((a,b)=>b.updatedAt-a.updatedAt);
  return `<div class="page-heading"><h1>${t('ideas')}</h1></div><div class="scroll"><section class="panel"><label for="idea-body">${ideaDraft.id?wx('编辑想法','Edit idea'):wx('新想法','New idea')}</label><textarea id="idea-body" rows="5" maxlength="20000">${esc(ideaDraft.body)}</textarea><div class="row">${btn('idea-save',wx('保存想法','Save idea'),'check','primary')}${ideaDraft.id?btn('idea-new',t('cancel')):''}</div></section>${ideas.map(idea=>`<article class="panel"><small>${esc(date(idea.updatedAt))}</small><p style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(idea.body)}</p><div class="row">${btn('idea-edit',wx('编辑','Edit'),'edit','small',`data-id="${esc(idea.id)}"`)}${btn('idea-delete',u('delete'),'trash','small',`data-id="${esc(idea.id)}"`)}</div></article>`).join('')}</div>`;
}
function researchFilters(){
  const filters={};
  if (view==='inbox') Object.assign(filters,PaperFilters.validateRange(publicationRange));
  if (['inbox','weekly'].includes(view) && groupFilter) filters.group=Number(groupFilter.split(':')[1]);
  return filters;
}
function matchesSelectedGroup(paper){
  if (!groupFilter) return true;
  const [scope,index]=groupFilter.split(':');
  const config=scope==='weekly'?state.settings.weekly:state.settings;
  return PaperFilters.matchingGroups(paper,config.groups).includes(Number(index));
}
function readVisibilityButton(){
  if (!['inbox','weekly'].includes(view)) return '';
  const visible=showRead[view];
  return btn('show-read',visible?wx('隐藏已读','Hide read'):wx('显示已读','Show read'),'','read-visibility',`aria-pressed="${visible}"`);
}
function publicationLabel(field){
  return field==='publication-from'?wx('发表日期起','Published from'):wx('发表日期止','Published through');
}
function publicationTools(){
  return `<section class="weekly-tools publication-tools"><div class="weekly-range publication-range">
    ${dateField('publication-from',publicationLabel('publication-from'),publicationRange.from)}
    ${dateField('publication-to',publicationLabel('publication-to'),publicationRange.to)}
    </div><p class="help settings-hint">${wx('请在「检索设置」中配置作者、对应机构、作者身份、关键词和期刊。','Configure authors, affiliations, author roles, keywords and journals in Search settings.')}</p></section>`;
}
function highlightReader(){const reader=$('.detail.is-selected'),needle=filter.trim();if(!reader||!needle||needle.length>500)return;const walker=document.createTreeWalker(reader,NodeFilter.SHOW_TEXT),nodes=[];for(let node;node=walker.nextNode();)if(node.parentElement&&!node.parentElement.closest('.katex,pre,code,mark,button,a,textarea,script,style')&&node.nodeValue.toLowerCase().includes(needle.toLowerCase()))nodes.push(node);for(const node of nodes){const value=node.nodeValue,lower=value.toLowerCase(),find=needle.toLowerCase(),fragment=document.createDocumentFragment();let start=0,at;while((at=lower.indexOf(find,start))>=0){fragment.append(document.createTextNode(value.slice(start,at)));const mark=document.createElement('mark');mark.textContent=value.slice(at,at+needle.length);fragment.append(mark);start=at+needle.length;}fragment.append(document.createTextNode(value.slice(start)));node.replaceWith(fragment);}}
