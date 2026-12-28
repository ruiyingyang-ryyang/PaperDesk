'use strict';

function savedAuthorsHTML(){
  const authors=state.settings.savedAuthors||[];
  const hasQuery=Boolean(draft.authorName||draft.authorSchool);
  const rows=authors.map(({id,name,school})=>{
    const button=(action,label,cls='')=>btn('saved-author-'+action,label,'','small '+cls,`data-id="${esc(id)}"`);
    const actions=modal.deleting===id
      ? button('cancel-delete',t('cancel'))+button('confirm-delete',wx('确认删除','Confirm deletion'),'remove-author')
      : button('fill',hasQuery?wx('替换','Replace'):wx('填入','Use'))+
        (hasQuery?button('append',wx('追加','Append')):'')+
        button('edit',wx('编辑','Edit'),'ghost')+button('delete',wx('删除','Delete'),'ghost');
    return `<li class="saved-author-row">
      <div class="saved-author-pair"><strong>${esc(name)}</strong><span>${esc(school)}</span></div>
      <div class="row wrap">${actions}</div>
    </li>`;
  }).join('');
  return `<div class="saved-author-fields">
    <label for="saved-author-name">${t('authorName')}
      <input id="saved-author-name" maxlength="100" required autocomplete="off" value="${esc(modal.name)}">
    </label>
    <label for="saved-author-school">${t('authorSchool')}
      <input id="saved-author-school" maxlength="200" required autocomplete="off" value="${esc(modal.school)}">
    </label>
  </div>
  <div class="saved-author-toolbar row wrap">
    <span id="saved-author-status" role="status"></span>
    ${modal.editing?btn('saved-author-cancel-edit',t('cancel'),'','small'):''}
    ${btn('saved-author-save',modal.editing?wx('保存修改','Save changes'):wx('保存作者','Save author'),'check','primary small')}
  </div>
  <h3>${wx('作者名单','Authors')} (${authors.length})</h3>
  ${rows?`<ul class="saved-author-list">${rows}</ul>`:`<p class="help">${wx('还没有常用作者。','No saved authors yet.')}</p>`}`;
}

function authorNotice(text){
  $('#saved-author-status').textContent=text;
}

function editSavedAuthor(author){
  Object.assign(modal,{editing:author?.id,name:author?.name||'',school:author?.school||'',deleting:null});
  renderModal();
  syncAuthorInk();
  $('#saved-author-name').focus();
}

async function savedAuthorAction(action,button){
  if(action==='saved-authors'){
    openModal({kind:'saved-authors',name:'',school:''});
    return;
  }
  const dialog=modal;
  if(dialog?.kind!=='saved-authors'||dialog.busy)return;
  const id=button.dataset.id;
  const item=state.settings.savedAuthors?.find(entry=>entry.id===id);
  if(id&&!item)return;
  if(action==='saved-author-fill'||action==='saved-author-append'){
    const append=action==='saved-author-append';
    if(append&&!validAuthorInput({name:draft.authorName,school:draft.authorSchool})){
      authorNotice(wx('请先补全检索框中的姓名和机构。','Complete the current name and institution pairs first.'));
      return;
    }
    const fill=(current,value)=>append&&current?current.replace(/[;；\s]+$/u,'')+'; '+value:value;
    draft.authorName=fill(draft.authorName,item.name);
    draft.authorSchool=fill(draft.authorSchool,item.school);
    closeModal();
    toast(wx('已填入，请保存检索设置。','Author added. Save search settings to apply.'));
    return;
  }
  if(action==='saved-author-edit'||action==='saved-author-cancel-edit'){
    editSavedAuthor(item);
    return;
  }
  if(action==='saved-author-delete'||action==='saved-author-cancel-delete'){
    dialog.deleting=action==='saved-author-delete'?id:null;
    renderModal();
    syncAuthorInk();
    return;
  }
  const removing=action==='saved-author-confirm-delete'&&dialog.deleting===id;
  if(!removing&&action!=='saved-author-save')return;
  const request=removing?{action:'delete',id,confirm:true}:
    {action:'save',id:dialog.editing,name:$('#saved-author-name').value,school:$('#saved-author-school').value};
  dialog.busy=true;
  button.disabled=true;
  try{
    const authors=await call('update-saved-author',request);
    state.settings.savedAuthors=authors;
    if(draft)draft.savedAuthors=authors;
    if(modal!==dialog)return;
    if(!removing||dialog.editing===id)editSavedAuthor(null);
    else{dialog.deleting=null;renderModal();syncAuthorInk();}
    authorNotice(removing?wx('已删除','Deleted'):wx('已保存','Saved'));
  }catch(error){
    if(modal!==dialog)return;
    const messages={
      INVALID_SAVED_AUTHOR:wx('请填写一组姓名和机构，不要使用分号或 &。','Enter one name and institution without semicolons or &.'),
      DUPLICATE_SAVED_AUTHOR:wx('该姓名和机构已保存。','This name and institution are already saved.'),
      SAVED_AUTHOR_MISSING:wx('该记录已不存在。','This entry no longer exists.'),
      AUTHOR_LIST_LIMIT:message('AUTHOR_LIST_LIMIT')
    };
    authorNotice(messages[error.message]||wx('保存失败，请重试。','Could not save. Please try again.'));
  }finally{
    dialog.busy=false;
    button.disabled=false;
  }
}

document.addEventListener('input',event=>{
  if(modal?.kind!=='saved-authors')return;
  if(event.target.id==='saved-author-name')modal.name=event.target.value;
  else if(event.target.id==='saved-author-school')modal.school=event.target.value;
  else return;
  authorNotice('');
});
