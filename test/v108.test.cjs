'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const Reading=require('../src/reading.cjs'),AI=require('../src/ai.cjs');

function fixture(blocked){
 const calls=[],handlers={},store={data:{settings:{aiProvider:'deepseek',deepseekModel:'deepseek-v4-pro',gptModel:'gpt-4.1-mini'},readings:[]},save(){}};
 const activeAI=async settings=>{
   const options=AI.configuration(settings);
   if(options.provider===blocked)throw Error('KEY_REQUIRED');
   return {...options,key:'test-'+options.provider,fetcher:async(url,request)=>{
     calls.push({url,token:request.headers.Authorization,body:JSON.parse(request.body)});
     return new Response(JSON.stringify({choices:[{message:{content:'test '+options.provider},finish_reason:'stop'}]}));
   }};
 };
 Reading.connect({handle:(name,fn)=>handlers[name]=fn,store,activeAI,aiRequests:new Map(),changed(){},send(){}});
 return {calls,store,run:extra=>handlers['understand-pdf']({title:'paper',pages:[{text:'evidence'}],...extra})};
}
test('independent providers use saved model and credentials, with only text going to the theory service',async()=>{
 const {run,calls,store}=fixture();
 await run({provider:'gpt',technicalProvider:'deepseek',key:'ignored',model:'ignored',pages:[{text:'a',image:'data:image/jpeg;base64,AAAA'}]});
 assert.deepEqual(calls.map(c=>c.body.model),['gpt-4.1-mini','gpt-4.1-mini','gpt-4.1-mini','deepseek-v4-pro']);
 assert.deepEqual(calls.map(c=>c.token),['Bearer test-gpt','Bearer test-gpt','Bearer test-gpt','Bearer test-deepseek']);
 assert.match(calls[3].body.messages[0].content,/专业说明/);
 assert(!JSON.stringify(calls[3]).includes('image_url'));
 assert.equal(store.data.settings.aiProvider,'deepseek');
 const [r]=Reading.restore([],store.data.readings);
 assert.equal(r.technicalProvider,'deepseek');assert.equal(r.technicalModel,'deepseek-v4-pro');
 assert.equal(r.plain,'test gpt');assert.equal(r.technical,'test deepseek');
 assert(!JSON.stringify(r).includes('test-gpt'));
});
test('missing theory key or invalid selection prevents all requests',async()=>{
 const {calls,run}=fixture('gpt');
 await assert.rejects(run({technicalProvider:'gpt'}),/KEY_REQUIRED/);
 await assert.rejects(run({provider:'other'}),/INVALID_PROVIDER/);
 assert.equal(calls.length,0);
});
test('default provider follows saved settings and older reports remain accessible',async()=>{
 const {calls,run,store}=fixture();
 await run({});
 assert.equal(calls.length,4);assert(calls.every(c=>c.body.model==='deepseek-v4-pro'));
 const {technicalModel,technicalProvider,overview,...legacy}=store.data.readings[0];
 const [restored]=Reading.restore([],[legacy]);
 assert.equal(restored.technicalModel,legacy.model);
});
