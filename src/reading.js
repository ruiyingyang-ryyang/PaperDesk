'use strict';
let readingFile=null, readingId='', readingTab='plain', readingJob=null, readingStatus='', readingError='', readingVisual=false;
let readingChoice='', theoryChoice='';
function readingProviders(){
  const primary=readingChoice||state.settings.aiProvider||'deepseek';
  const theory=theoryChoice||primary;
  const missing=[primary,theory].find(p=>!hasAIKey(p));
  return {primary,theory,missing};
}
function readingSelectors(busy,primary,theory,missing){
  const picker=(id,label,automatic,value)=>`<label for="${id}">${label}
    <select id="${id}" ${busy?'disabled':''}>
      ${option('',automatic,value)}${option('deepseek','DeepSeek',value)}${option('gpt','GPT',value)}
    </select></label>`;
  const model=p=>p==='gpt'?'GPT · '+(state.settings.gptModel||'gpt-4.1'):'DeepSeek · '+(state.settings.deepseekModel||'deepseek-flash');
  return `<div class="reading-providers">
    ${picker('reading-provider',wx('主解读接口','Main provider'),wx('跟随检索设置','Use search settings'),readingChoice)}
    ${picker('theory-provider',wx('论文解读','Paper interpretation'),wx('跟随主解读接口','Use main provider'),theoryChoice)}
  </div>
  <p class="help">${esc(model(primary))}${primary===theory?'':' · '+wx('论文解读','Interpretation')+' — '+esc(model(theory))}</p>
  ${primary===theory?'':`<p class="help">${wx('论文解读会将文本和整理后的证据发送给另一家服务商，页面图像仅发送给主解读接口。','The interpretation provider also receives text and evidence. Only the main provider receives page images.')}</p>`}
  ${missing?`<p class="reading-error">${esc(missing==='gpt'?'GPT':'DeepSeek')} ${wx('尚未配置密钥，请在检索设置中保存。','needs a key in Search settings.')}</p>`:''}`;
}
const readingLabel=key=>({
  plain:wx('通俗解说','Plain language'),technical:wx('论文解读','Paper interpretation'),
  experiments:wx('实验与图表详解','Experiments & figures'),summary:wx('整理证据','Organizing evidence'),
  overview:wx('简短概述','Brief overview'),split:wx('分段解读','Splitting section'),
  resume:wx('接续解读','Continuing section'),compact:wx('精简重试','Retrying concisely'),
  index:wx('汇总跨页实验','Indexing experiments'),extract:wx('本机解析','Reading locally')
})[key];
function resetReading(){
  readingJob?.abort();
  readingFile=null;readingId='';readingTab='plain';readingError='';readingStatus='';readingVisual=false;
}
function readingItem(r,saved=false){
  const active=!saved&&r.id===readingId;
  return `<button data-action="reading-open" data-id="${esc(r.id)}" class="reading-item${active?' current':''}" aria-pressed="${active}">
    <small>${saved?t('reading'):esc(date(r.createdAt))} · ${r.pages} ${wx('页','pages')} ${r.starred?'★':''}</small>
    <strong>${esc(r.title)}</strong></button>`;
}
function readingHTML(){
  const {primary,theory,missing}=readingProviders();
  const gpt=primary==='gpt',busy=!!readingJob;
  const r=state.readings.find(item=>item.id===readingId);
  const empty=wx('导入论文 PDF，生成简短概述与详细解读。','Import a PDF for a brief overview and detailed analysis.');
  const tabs=['plain','technical','experiments'];
  const tools=`<input hidden type="file" id="reading-file" accept=".pdf,application/pdf">
    ${btn('reading-import',wx('导入 PDF','Import PDF'),'folder',readingFile||r?'':'primary',busy?'disabled':'')}
    ${busy?btn('reading-cancel',t('stop'),'close'):readingFile?btn('reading-start',wx('开始解读','Analyze'),'book','primary'):''}`;
  const intro=`<section class="panel reading-intro">
    <h2>${esc(readingFile?.name||empty)}</h2>
    ${readingSelectors(busy,primary,theory,missing)}
    <p class="help">${wx('文件在本机解析。点击开始解读后，正文将分批发送到所选 AI 服务，长文会自动拆分，超限时会重试，可能产生多次调用费用。','The PDF is parsed locally. Starting analysis sends text to the selected AI service in batches. Long papers and automatic retries may incur multiple charges.')}</p>
    ${gpt?`<label class="vision-option"><input type="checkbox" id="reading-visual" ${readingVisual?'checked':''} ${busy?'disabled':''}>${wx('同时发送页面图像，适用于扫描件和图表。需支持图像的模型，会增加用量。','Include page images for scans and plots. Requires a vision model and uses more tokens.')}</label>`:''}
    ${!gpt||!readingVisual?`<p class="help">${wx('文字模式依据正文、图注和可提取的表格解读。扫描件或图中独有的数值请选用支持图像的 GPT 模型并开启页面图像。','Text mode uses extractable text, captions and tables. For scans or values only in plots, use a vision-capable GPT model with page images.')}</p>`:''}
    ${missing?btn('nav',wx('配置 API 密钥','Configure API key'),'sliders','small','data-view="settings"'):''}
    <div id="reading-status" role="status">${esc(readingStatus)}</div>
    ${readingError?`<p class="reading-error" role="alert">${esc(readingError)}</p>`:''}
  </section>`;
  return `<div class="page-heading"><div><h1>${t('reading')}</h1></div><div class="row wrap">${tools}</div></div>
    <div class="reading-grid">
      <aside class="reading-history"><h3>${wx('解读记录','History')}</h3>
      ${readingFile?btn('reading-pending',readingFile.name,'book','reading-pending'):''}
      ${state.readings.map(item=>readingItem(item)).join('')||`<p class="help">${wx('完成的解读将保存在本机。','Completed analyses are saved locally.')}</p>`}</aside>
      <div class="reading-body">${r?`<section class="panel reading-report">
        <div class="row between wrap"><small>${esc(r.model)}${r.technicalModel&&r.technicalModel!==r.model?' · '+wx('论文解读','Interpretation')+' '+esc(r.technicalModel):''} · ${r.pages} ${wx('页','pages')} · ${r.visual?wx('图文模式','Text + images'):wx('文字模式','Text only')}</small>
        <div class="row wrap">${btn('reading-star',r.starred?wx('取消星标','Unstar'):t('saved'),'star','small',`data-id="${r.id}" aria-pressed="${r.starred}"`)}
        ${btn('reading-remove',wx('删除解读','Delete analysis'),'trash','small ghost',`data-id="${r.id}"`)}</div></div>
        <h2>${esc(r.title)}</h2>
        ${r.overview?`<section class="reading-overview"><h3>${readingLabel('overview')}</h3>
          <div data-rich="${esc(r.overview)}"></div></section>`:''}
        <div class="reading-tabs">${tabs.map(k=>btn('reading-tab',readingLabel(k),'','small',`data-tab="${k}" aria-pressed="${k===readingTab}"`)).join('')}</div>
        <p class="help">${wx('AI 生成的解读可能有误，请按页码核对原文和图表。','Check AI-generated details against the original pages and figures.')}</p>
        <article class="rich-text reading-text" data-rich="${esc(r[readingTab])}"></article></section>`:
        intro+(!busy?`<div class="reading-guide">${tabs.map((key,i)=>`<section><strong>${readingLabel(key)}</strong><p>${[
          wx('用直观例子解释研究问题、思路和发现。','Examples, intuition and findings.'),
          wx('梳理理论、公式、假设、定量结论及局限。','Theory, equations, assumptions and limitations.'),
          wx('逐项核对平台、器材、输入输出、参数、步骤及图表含义。','Platforms, equipment, inputs, outputs, settings, procedures and figures.')
        ][i]}</p></section>`).join('')}</div>`:'')}</div>
    </div>`;
}
function readingProgress({stage,current,total}){
  readingStatus=readingLabel(stage)+' · '+current+' / '+total;
  const label=$('#reading-status');if(label)label.textContent=readingStatus;
}
window.desk.on('reading-progress',readingProgress);
document.addEventListener('change',event=>{
  const el=event.target;
  if(el.id==='reading-provider'||el.id==='theory-provider'){
    if(readingJob||!['','deepseek','gpt'].includes(el.value))return;
    if(el.id==='reading-provider'){readingChoice=el.value;readingVisual=false;}
    else theoryChoice=el.value;
    readingError='';render();return;
  }
  if(el.id==='reading-visual'){readingVisual=el.checked;render();}
  if(el.id!=='reading-file'||!el.files?.length||readingJob)return;
  readingFile=el.files[0];readingId='';readingError='';readingStatus='';render();
});
async function parseReading(file,visual,signal){
  if(!file.size || file.size>150*1024*1024)throw Error('PDF_SIZE');
  const base=new URL('../assets/vendor/pdfjs/',document.baseURI);
  const pdfjs=await import(new URL('pdf.min.mjs',base).href);
  pdfjs.GlobalWorkerOptions.workerSrc=new URL('pdf.worker.min.mjs',base).href;
  const bytes=new Uint8Array(await file.arrayBuffer());
  signal.throwIfAborted();
  if(!new TextDecoder().decode(bytes.subarray(0,1024)).includes('%PDF-'))throw Error('INVALID_PDF');
  const job=pdfjs.getDocument({data:bytes,isEvalSupported:false,enableXfa:false,
    cMapUrl:new URL('cmaps/',base).href,cMapPacked:true,standardFontDataUrl:new URL('standard_fonts/',base).href,
    wasmUrl:new URL('wasm/',base).href,iccUrl:new URL('iccs/',base).href,useWorkerFetch:false});
  const cancel=()=>job.destroy().catch(()=>{});
  signal.addEventListener('abort',cancel,{once:true});
  try{
    const pdf=await job.promise,pages=[];
    let imageBytes=0;
    for(let n=1;n<=pdf.numPages;n++){
      signal.throwIfAborted();
      readingProgress({stage:'extract',current:n,total:pdf.numPages});
      const page=await pdf.getPage(n);
      const {items}=await page.getTextContent();
      const text=items.map(item=>(item.str||'')+(item.hasEOL?'\n':' ')).join('').trim();
      const record={text};
      if(visual){
        const size=page.getViewport({scale:1});
        const viewport=page.getViewport({scale:1800/Math.max(size.width,size.height)});
        const canvas=document.createElement('canvas');
        canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
        await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
        record.image=canvas.toDataURL('image/jpeg',0.86);
        imageBytes+=record.image.length;canvas.width=canvas.height=0;
        if(imageBytes>110*1024*1024)throw Error('PDF_IMAGES_SIZE');
      }
      pages.push(record);page.cleanup();
    }
    if(!visual&&!pages.some(p=>p.text))throw Error('PDF_VISION_REQUIRED');
    return {title:file.name.replace(/\.pdf$/i,'')||file.name,pages};
  }finally{
    signal.removeEventListener('abort',cancel);
    await job.destroy().catch(()=>{});
  }
}
async function readingAction(action,b){
  const id=b.dataset.id;
  if(action==='reading-import')return $('#reading-file').click();
  if(action==='reading-pending'){readingId='';render();return;}
  if(action==='reading-open'){
    readingId=id;readingTab='plain';
    if(view!=='reading')await navigate('reading');else render();
    $('.reading-body').scrollTop=0;return;
  }
  if(action==='reading-tab'){
    readingTab=b.dataset.tab;render();$('.reading-body').scrollTop=0;return;
  }
  if(action==='reading-star'){
    const r=state.readings.find(x=>x.id===id);
    state=normalState(await call('reading-star',{id,starred:!r.starred}));render();return;
  }
  if(action==='reading-remove'){
    if(!window.confirm(wx('删除本次解读及其星标？原始 PDF 将保留。','Delete this analysis and its star? The original PDF will be kept.')))return;
    state=normalState(await call('reading-remove',{id,confirm:true}));readingId='';render();return;
  }
  if(action==='reading-cancel'){
    readingJob?.abort();await call('ai-cancel','reading');return;
  }
  if(action!=='reading-start'||!readingFile||readingJob)return;
  const {primary,theory,missing}=readingProviders();
  if(missing){await navigate('settings');toast(message(missing==='gpt'?'GPT_KEY_REQUIRED':'DEEPSEEK_KEY_REQUIRED'));return;}
  const control=readingJob=new AbortController();
  const visual=readingVisual&&primary==='gpt';
  readingError='';readingStatus=readingLabel('extract');render();
  let local=true;
  try{
    const input=await parseReading(readingFile,visual,control.signal);
    control.signal.throwIfAborted();
    local=false;
    const newId=await call('understand-pdf',{...input,provider:primary,technicalProvider:theory});
    state=normalState(await call('get-state'));
    readingId=newId;readingFile=null;readingTab='plain';
    if(view!=='reading')toast(wx('论文解读已保存','Analysis saved'));
  }catch(err){
    const problem={
      PDF_SIZE:wx('请选择不超过 150 MB 的非空 PDF。','Choose a nonempty PDF up to 150 MB.'),
      PDF_IMAGES_SIZE:wx('页面图像过大，请分卷导入或关闭图像。','Split the PDF or disable images.'),
      PDF_VISION_REQUIRED:wx('没有提取到文字，请使用支持看图的 GPT 模型并开启页面图像。','No text extracted. Use a vision-capable GPT model with page images.'),
      AI_TRUNCATED:wx('自动重试后仍未生成完整解读。请换用输出容量更大的模型，或选取相关章节重试。','Automatic retries could not finish the report. Try a model with a larger output limit or select relevant sections.'),
      AI_CONTEXT_LIMIT:wx('模型无法容纳当前材料，请更换支持长文本的模型，或关闭页面图像。','Try a longer-context model or turn off page images.'),
      GPT_HTTP_400:wx('请求未被接受。请检查模型是否支持图像或缩小文件后重试。','Request rejected. Check vision support or try a smaller file.')
    };
    readingError=control.signal.aborted?wx('已停止解读。','Analysis stopped.'):problem[err.message]||
      (local?wx('PDF 读取失败。请检查文件是否损坏或加密。','Could not read PDF. Check for damage or password protection.'):message(err.message));
    if(view!=='reading'||readingId)toast(readingError);
  }finally{
    if(readingJob===control){readingJob=null;readingStatus='';if(view==='reading')render();}
  }
}
