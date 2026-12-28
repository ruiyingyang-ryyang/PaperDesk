'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const Reading=require('../src/reading.cjs');
const AI=require('../src/ai.cjs');
const response=(content,finish_reason='stop')=>new Response(JSON.stringify({
  choices:[{message:{content},finish_reason}],usage:{prompt_tokens:5,completion_tokens:3}
}));
const sample={title:'Study',pages:[{text:'first page'},{text:'second page'}]};

test('a truncated batch is replaced with ordered complete page reports and a brief analogy',async()=>{
  const calls=[],progress=[],usage=[];
  const fetcher=async(url,options)=>{
    const messages=JSON.parse(options.body).messages;
    const task=messages[0].content,source=messages[1].content;
    calls.push(messages);
    if(task.includes('逐项整理全部实验')){
      if(source.includes('first page')&&source.includes('second page'))return response('discarded partial','length');
      return response(source.includes('first page')?'Evidence A':'Evidence B');
    }
    assert.match(source,/Evidence A[\s\S]*Evidence B/);
    assert.doesNotMatch(source,/discarded partial/);
    if(task.includes('生活类比')){
      assert.match(task,/主要发现/);
      assert.match(task,/类比的局限/);
      return response('像用尺子量长度一样，\n研究人员用光学参照测频率。');
    }
    return response('complete');
  };
  const report=await Reading.analyze(sample,{provider:'gpt',model:'gpt-4.1',
    onProgress:p=>progress.push(p.stage),complete:m=>AI.complete('test',m,{provider:'gpt',model:'gpt-4.1',fetcher,onUsage:u=>usage.push(u)})});
  assert.equal(calls.length,7);
  assert.equal(usage.length,calls.length);
  assert(progress.includes('split'));
  assert.match(report.experiments,/PDF 第 1 页[\s\S]*Evidence A[\s\S]*PDF 第 2 页[\s\S]*Evidence B/);
  assert.doesNotMatch(report.experiments,/discarded partial/);
  assert.match(report.overview,/尺子/);
  assert(!report.overview.includes('\n'));
  assert.deepEqual(Reading.restore([],[report])[0],report);
  assert.throws(()=>Reading.restore([],[{...report,overview:{}}]),/INVALID_BACKUP/);
  const {overview,...legacy}=report;
  assert.equal(Reading.restore([],[legacy])[0].overview,undefined);
});

test('a dense page splits without losing text, and long reports reduce only the working notes',async()=>{
  const pages=Array.from({length:48},(_,i)=>({text:'page-'+i+' '+'x'.repeat(3100)}));
  const seen=[],notes=[];
  const result=await Reading.analyze({title:'Long',pages},{provider:'deepseek',complete:async m=>{
    const task=m[0].content,source=m[1].content;
    if(task.includes('逐项整理全部实验')){
      if(source.includes('page-0 ')&&source.length>2000)throw Error('AI_TRUNCATED');
      seen.push(...source.split(/\[PDF 第 \d+ 页\]\n/).filter(Boolean).map(s=>s.trim()));
      return 'record-'+seen.length+' '+ 'a'.repeat(3000);
    }
    if(task.includes('提炼这部分证据')){notes.push(source);return 'reduced notes';}
    assert(source.length<=24000);
    return 'done';
  }});
  assert.equal(seen.join(''),pages.map(p=>p.text).join(''));
  assert(notes.length>1);
  assert.match(result.experiments,/record-1 /);
  assert.match(result.experiments,/record-49 /);
  assert.equal(result.pages,48);
});

test('a single scan can resume and the separate technical provider continues using text only',async()=>{
  const routes=[];
  const service=provider=>async messages=>AI.complete('test',messages,{provider,model:provider==='gpt'?'gpt-4.1':'deepseek-flash',
    fetcher:async()=>{
      const task=messages[0].content;
      routes.push(provider);
      if(provider==='deepseek')assert(!JSON.stringify(messages).includes('image_url'));
      if(task.includes('专业说明')||task.includes('逐项整理全部实验')){
        if(messages.length===2)return response('The measured value is 5','length');
        assert.equal(messages[2].role,'assistant');
        assert.equal(messages[2].content,'The measured value is 5');
        return response('value is 5 nm.');
      }
      return response('finished');
    }});
  const report=await Reading.analyze({title:'Scan',pages:[{text:'',image:'data:image/jpeg;base64,AAAA'}]},
    {provider:'gpt',complete:service('gpt'),technicalAI:{provider:'deepseek',complete:service('deepseek')}});
  assert.equal(report.experiments,'The measured value is 5 nm.');
  assert.equal(report.technical,'The measured value is 5 nm.');
  assert.deepEqual(routes.slice(-2),['deepseek','deepseek']);
  assert(!JSON.stringify(report).includes('base64'));
});

test('empty length replies retry concisely, unrelated failures do not retry, failed work is not saved',async()=>{
  const handlers={},active=new Map(),store={data:{settings:{},readings:[]},save(){assert.fail('partial save');}};
  let calls=0,mode='length';
  Reading.connect({handle:(name,fn)=>handlers[name]=fn,store,aiRequests:active,changed(){},send(){},
    activeAI:async()=>({key:'fake',provider:'deepseek',fetcher:async()=>{
      calls++;
      return mode==='length'?response('','length'):new Response('no',{status:401});
    }})});
  const run=()=>handlers['understand-pdf']({title:'brief',pages:[{text:'one'}]});
  await assert.rejects(run(),/AI_TRUNCATED/);
  assert.equal(calls,2);
  mode='auth';
  await assert.rejects(run(),/DEEPSEEK_AUTH/);
  assert.equal(calls,3);
  assert.deepEqual(store.data.readings,[]);
  assert.equal(active.size,0);
});

test('cancel stops a pending continuation and context errors on a batch trigger subdivision',async()=>{
  const controller=new AbortController();
  let calls=0;
  const complete=messages=>AI.complete('test',messages,{fetcher:async()=>{
    calls++;
    if(calls===1)return Response.json({error:{code:'context_length_exceeded'}},{status:400});
    return response('not finished','length');
  }});
  await assert.rejects(Reading.analyze(sample,{provider:'deepseek',signal:controller.signal,complete,
    onProgress:p=>{if(p.stage==='resume')controller.abort();}
  }),{name:'AbortError'});
  assert.equal(calls,2);
});
