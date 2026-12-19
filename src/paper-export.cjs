'use strict';
const fs=require('node:fs'),path=require('node:path'),F=require('./features.cjs'),C=require('./core.cjs');

function mdText(value){return String(value||'').replace(/[\\_*{}\[\]<>#|]/g,match=>'\\'+match);}
function paperMarkdown(papers,summary=''){
 const journals=[...new Set(papers.map(p=>p.journal).filter(Boolean))];
 return '# 论文筛选导出\n\n共 '+papers.length+' 篇论文，涉及 '+journals.length+' 个期刊。\n\n'+
  (summary?'## 研究主题归纳\n\n'+summary.trim()+'\n\n':'')+'## 论文清单\n\n'+
  papers.map((p,i)=>{
   const first=p.authors.filter(a=>a.first).map(a=>a.name).join(', ')||'来源未提供';
   const corr=C.corresponding(p).join(', ')||'来源未提供';
   const unverified=(p.authorVerification||[]).some(item=>item.status==='unconfirmed');
   return '### '+(i+1)+'. '+mdText(p.title)+'\n\n'+
    '- 发表日期：'+mdText(p.publicationDate||p.publicationMonth||p.year||'来源未提供')+'\n'+
    '- 期刊：'+(mdText(p.journal)||'来源未提供')+'\n'+
    '- 第一作者：'+mdText(first)+'\n'+
    '- 通讯作者：'+mdText(corr)+'\n'+
    (unverified?'- 作者身份 / 角色：待核实（已收录）\n':'')+
    '- DOI：'+mdText(p.doi||'来源未提供')+'\n'+
    '- 原始链接：'+(p.url||'')+'\n\n'+
    (p.abstract?'**摘要**\n\n'+C.cleanAbstract(p.abstract):'数据源未提供完整摘要。')+'\n\n';
  }).join('');
}

async function exportSelected({papers,directory,useAI=false,summarize,onProgress=()=>{},signal}){
 if(!Array.isArray(papers)||!papers.length)throw Error('EXPORT_SELECTION_REQUIRED');
 if(useAI&&typeof summarize!=='function')throw Error('DEEPSEEK_KEY_REQUIRED');
 const summaries=[];
 if(useAI)for(let at=0;at<papers.length;at+=12){
  signal?.throwIfAborted();
  onProgress({current:Math.floor(at/12)+1,total:Math.ceil(papers.length/12),label:'论文筛选'});
  summaries.push(await summarize(F.summaryMessages(papers.slice(at,at+12),at),signal));
 }
 signal?.throwIfAborted();
 const destination=fs.mkdtempSync(path.join(directory,'PaperDesk-selected-papers-'));
 const file='selected-papers.md';
 fs.writeFileSync(path.join(destination,file),paperMarkdown(papers,summaries.join('\n\n')),'utf8');
 return {directory:destination,files:[file],papers:papers.length};
}
module.exports={exportSelected,paperMarkdown};