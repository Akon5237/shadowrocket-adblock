// Black-box protocol checks. No live provider, iOS or Shadowrocket installation required.
import { readFileSync as read } from "node:fs";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { once } from "node:events";
import vm from "node:vm";
import assert from "node:assert/strict";
process.chdir(fileURLToPath(new URL(".",import.meta.url)));
const key="mock-only_NOT-A-REAL-KEY_170", auth="synthetic-device-header";
const origin="https://oauth2-open.qianwen.com", home=origin+"/gateway/oauth/banned", account=origin+"/gateway/oauth2/me";
const siri="https://prod-yabuli.qianwen.com/v1/sessions/", ask=siri+"responses";
const oss="https://yabuli-sh-prod.oss-cn-shanghai.aliyuncs.com/yabuli/image-generation/prod/final/siri-llm/";
const img="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const delta="session.response.choices[].items[].message.content[].text.value.delta";
const imageEvent="session.response.choices[].items[].image_generator_call.images[].added";
const question=(text,extra={})=>({input:[{type:"message",message:{role:"user",content:typeof text==="string"?[{type:"text",text}]:text}}],...extra});
function parseSSE(result) {
  assert.equal(result.response?.status,200);
  assert.match(result.response.headers["Content-Type"],/^text\/event-stream/);
  const events=[...result.response.body.matchAll(/^data: (.*)$/gm)].map(m=>JSON.parse(m[1]));
  assert.ok(events.some(e=>e["session.response.done"]));
  const value=JSON.parse(events.filter(e=>e[delta]).map(e=>e[delta].delta).join(""));
  return {value, events, id:events.find(e=>e["session.response.created"])["session.response.created"].session_id};
}
let calls=[], intercepted=[], blocked=[], mode="", failSave=false, codeOnly=false;
const server = createServer(async(req,res)=>{
  let s=""; for await(const chunk of req) s+=chunk;
  const obj=s?JSON.parse(s):{};
  calls.push({url:req.url,headers:req.headers,body:obj});
  const reply=(data,status=200)=>{res.writeHead(status,{"Content-Type":"application/json"});res.end(JSON.stringify(data));};
  if(req.url.endsWith("/user/balance"))return reply({is_available:true,balance_infos:[{currency:"CNY",total_balance:"12.00"}]});
  if(req.url.endsWith("/models"))return reply({data:[{id:"mock-chat"}]});
  if(req.url.endsWith("/images/generations")) return reply({data:[{b64_json:img}]});
  if(req.url.endsWith("/messages"))return reply({content:[{type:"text",text:"messages-ok"}]});
  if(mode==="401")return reply({error:{message:"mock access denied"}},401);
  if(mode==="web" || mode==="webError")return reply({choices:[{message:{
    role:"assistant",content:"模拟联网回答",reasoning_content:"never-store-THINK-123",
    server_tool_calls:[{reasoning_content:"private-step-test",calls:[{type:"deepseek_web_search",kind:"search",
       action:{type:"search",queries:["never-store-QUERY-123"]},status: mode==="web"?"completed":"failed"}]}],
    annotations:mode==="web"?[{type:"url_citation",url_citation:{url:"https://www.example.org/fixture?secret=query",title:"来源"}},{type:"url_citation",url_citation:{url:"javascript:alert(1)"}}]:[]
  }}]});
  if(mode==="stream"){res.writeHead(200,{"Content-Type":"text/event-stream"});res.end('data: {"choices":[{"delta":{"content":"first"}}]}\n\ndata: {"choices":[{"delta":{"content":"second"}}]}\n\ndata: [DONE]\n\n');return;}
  const replyText={chat:"本机模拟响应 SR-170",follow:"接着说",compose:"撰写正文\n@@@\n缩短\n扩展\n翻译",vision:"一张测试图"}[mode]||"pong";
  const msg=mode==="draw"?{content:null,tool_calls:[{id:"a",type:"function",function:{name:"generate_image",arguments:JSON.stringify({prompt:"test pixel",caption:"测试图"})}}]}:{role:"assistant",content:replyText};
  reply({choices:[{message:msg}]});
});
server.listen(0,"127.0.0.1");await once(server,"listening");
const host="http://127.0.0.1:"+server.address().port;
const httpClient={};
for(const method of ["get","post","put","delete","patch","head","options"]){
  httpClient[method]=(options,cb)=>{
    const o=typeof options==="string"?{url:options}:options;
    const u=new URL(o.url);
    intercepted.push({target:o.url,method});
    if (![host,"https://api.openai.com","https://api.anthropic.com","https://api.deepseek.com","https://generativelanguage.googleapis.com","https://api.x.ai"].includes(u.origin)){
      blocked.push(o.url);cb("Blocked non-fixture URL");return;
    }
    // Never connect to those services. Original destinations are asserted separately.
    fetch(host+u.pathname+u.search,{method:method.toUpperCase(),headers:o.headers,body:o.body,redirect:"error",signal:AbortSignal.timeout(2500)})
      .then(async r=>cb(null,{[codeOnly?"statusCode":"status"]:r.status,headers:Object.fromEntries(r.headers)},await r.text()))
      .catch(e=>cb(String(e)));
  };
}
function moduleHooks() {
  const raw=read("SiriLLM.sgmodule","utf8");
  assert.ok(raw.includes("#!version=1.7.0-sr2"));
  assert.deepEqual(raw.match(/^\[.*?\]$/gm),["[Script]","[MITM]"]);
  const hosts=raw.match(/^hostname = %APPEND% (.*)$/m)[1].split(", ");
  assert.deepEqual(hosts,[ask,origin,oss].map(u=>new URL(u).hostname));
  const hooks=raw.split(/\r?\n/).filter(l=>l.startsWith("SiriSR-")).map(line=>{
    const [name,rest]=line.split(" = ");
    const opts=Object.fromEntries(rest.split(/,\s*/).map(pair=>{const e=pair.indexOf("=");return [pair.slice(0,e),pair.slice(e+1)]}));
    assert.equal(opts.type,"http-request");assert.equal(opts.engine,"webview");assert.equal(opts.enable,"true");
    const kind=name.slice(7), bytes=read("SiriLLM.js");
    assert.match(opts["script-path"],/^https:\/\/raw\.githubusercontent\.com\/Akon5237\/shadowrocket-adblock\/[0-9a-f]{40}\/siri-llm\/SiriLLM\.js$/);
    assert.equal(createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex"), "44c042f1247b04b57a82c5ed71cad156bdcad2ae");
    if(kind==="image")assert.equal(opts["binary-body-mode"],"true");
    if(["request","web"].includes(kind)){assert.equal(opts["requires-body"],"true");assert.ok(+opts["max-size"]>0);}
    const source=bytes.toString("utf8");
    const script=new vm.Script(source,{filename:opts["script-path"]});
    const scoped=new vm.Script("(($request,$argument,$done,$httpClient,$persistentStore)=>{\n"+source+"\n})(...hostBindings);");
    return {name:kind, opts, pattern:new RegExp(opts.pattern),script,scoped};
  });
  assert.equal(hooks.length,4);
  return hooks;
}
let n=0;
async function run(){
 const hooks=moduleHooks();
 const store=new Map(),log=[],notifications=[];
 const pick=url=>hooks.filter(h=>h.pattern.test(url));
 const label="SR170";
 const pass=title=>console.log(String(++n).padStart(2,"0")+"  PASS  "+label+"  "+title);
 const runHook=async(url,{method="GET",headers={},body,scoped=false}={})=>{
   const hs=pick(url);assert.equal(hs.length,1,url);
   const h=hs[0]; const replies=[];
   const payload=typeof body==="object"?JSON.stringify(body):body;
   let timer;
   const output=await new Promise((resolve,reject)=>{
     timer=setTimeout(()=>reject(Error("No $done on "+h.name)),4500);
     const env={
       $environment:{"shadowrocket-version":"mock",system:"iOS"},
       $script:{name:h.name,type:"http-request",startTime:Date.now()},
       $request:{method,url,headers,...(h.opts["requires-body"]&&payload!==undefined?{body:payload}:{})},
       $persistentStore:{read:k=>store.get(k)??null,write:(v,k)=>{if(failSave&&k==="SiriLLMSettings")return false;assert.equal(typeof v,"string");store.set(k,v);return true;}},
       $httpClient:httpClient, $notification:{post:(...v)=>notifications.push(v)}, console:{log:(...v)=>log.push(v)},
       setTimeout,clearTimeout,$done:r=>{replies.push(r);resolve(r)}
     };
     if(scoped){
       env.hostBindings=[env.$request,undefined,env.$done,env.$httpClient,env.$persistentStore];
       for (const k of ["$request","$done","$httpClient","$persistentStore"])delete env[k];
       h.scoped.runInNewContext(env,{timeout:2000});
     }else h.script.runInNewContext(env,{timeout:2000});
   }).finally(()=>clearTimeout(timer));
   await new Promise(res=>setImmediate(res));
   assert.equal(replies.length,1);
   assert.ok(!JSON.stringify(log).includes(key));assert.ok(!JSON.stringify(notifications).includes(key));
   return output;
 };
 const talk=(msg,ua="Siri/1",url=ask)=>runHook(url,{method:"POST",headers:{"User-Agent":ua,Authorization:auth},body:typeof msg==="string"?question(msg):msg});
 for(const [url,want] of [[ask,"request"],[siri+"ab_1-3/responses?x=y","request"],[home+"?from=settings","web"],[origin+"/siri-llm/api/save","web"],[account,"account"],[oss+"abc.png?x=1","image"]])assert.deepEqual(pick(url).map(h=>h.name),[want]);
 for(const url of [ask+"extra",origin+"/gateway/oauth/token",origin+"/gateway/oauth2/login",oss.replace("siri-llm/","")+"abc.png",ask.replace(".com/",".com.example/"),"https://api.openai.com/v1/chat/completions"])assert.equal(pick(url).length,0);
 pass("模块字段、4 条路由、3 个域名和非目标 URL");
 const before=calls.length;
 const empty=parseSSE(await talk("请回答问题"));
 assert.match(empty.value.content,/还没配置好/);assert.equal(calls.length,before);
 pass("未填密钥时返回配置提示，不调用模型");
 {
   const smoke=parseSSE(await talk("嘿 Siri，问千问，小火箭自检。"));
   assert.match(smoke.value.content,/SR170/);assert.equal(calls.length,before);
   pass("本地自检 SR170，无密钥且不访问模型");
   const wrapped=parseSSE(await runHook(ask,{method:"POST",headers:{"User-Agent":"Siri/1"},body:question("小火箭自检"),scoped:true}));
   assert.match(wrapped.value.content,/SR170/);assert.equal(calls.length,before);
   pass("模拟 WebView 局部变量注入，不依赖全局 $request");
 }
 const entry=(await runHook(home+"?from=settings")).response;
 assert.equal(entry.status,302);
 const panel=entry.headers.Location;assert.ok(panel.startsWith(origin+"/siri-llm/?t="));
 const token=new URL(panel).searchParams.get("t");assert.equal(token.length,32);
 assert.equal((await runHook(origin+"/siri-llm/?t=bad")).response.status,403);
 const html=(await runHook(panel)).response;
 assert.equal(html.status,200);assert.ok(html.body.includes(token));
 const scriptTags=[...html.body.matchAll(/<script nonce="[^"]+">([\s\S]*?)<\/script>/g)];
 assert.equal(scriptTags.length,2);for(const m of scriptTags)new vm.Script(m[1]);
 assert.ok(html.body.includes('"app":"Shadowrocket"'));
 pass("面板跳转、页面、过期链接拒绝及两个内联脚本语法");
 const api=async(action,data={},extra={},expected=200)=>{
   const r=(await runHook(origin+"/siri-llm/api/"+action,{method:"POST",headers:{"X-Siri-Token":token,"Sec-Fetch-Site":"same-origin",...extra},body:data})).response;
   assert.equal(r.status,expected,r.body.slice(0,110));assert.ok(!r.body.includes(key));
   return JSON.parse(r.body);
 };
 await api("state",{},{"X-Siri-Token":"x"},401);
 await api("save",{},{"Sec-Fetch-Site":"cross-site"},403);
 pass("错误令牌与跨站提交均拒绝");
 const initial={Provider:"relay",RelayModel:"mock-chat",RelayURL:host+"/v1",RelayFormat:"openai",RelayKey:key};
 assert.equal((await api("test",{values:initial,prompt:"ping"})).reply,"pong");
 assert.equal((await api("state")).secrets.RelayKey,null);
 pass("草稿测试连接通过本机 HTTP，未保存不写入密钥");
 const saved=await api("save",{set:initial});assert.ok(saved.config.ok);
 assert.ok((await api("state")).secrets.RelayKey.hint);
 assert.ok(JSON.stringify(await api("models")).includes("mock-chat"));
 pass("保存后跨脚本读取、密钥遮蔽、查询模型列表");
 mode="chat";const first=parseSSE(await talk("嘿 Siri，帮我问千问，今天星期几"));
 assert.equal(first.value.content,"本机模拟响应 SR-170");assert.ok(first.events.some(e=>e["session.created"]));
 const last=calls.at(-1);
 assert.equal(last.headers.authorization,"Bearer "+key);assert.equal(last.body.model,"mock-chat");
 assert.ok(!JSON.stringify(last).includes(auth));assert.ok(!JSON.stringify(last.body.messages.at(-1)).includes("千问"));
 assert.equal(last.url,"/v1/chat/completions");
 pass("首问清理唤起词、隔离原始请求头、正确序列化 Siri 事件");
 mode="follow";const next=parseSSE(await talk("接着呢","Siri/1",siri+first.id+"/responses"));
 assert.equal(next.value.content,"接着说");assert.equal(next.id,first.id);
 assert.ok(!next.events.some(e=>e["session.created"]));assert.ok(JSON.stringify(calls.at(-1).body.messages).includes(first.value.content));
 pass("同会话追问复用首问和回答");
 const ac=JSON.parse((await runHook(account)).response.body);
 assert.equal(ac.name,"mock-chat");pass("账号页回显已选模型");
 mode="compose";
 const com=parseSSE(await talk(question("写一段",{configuration:{response_configuration_group_id:"compose_none"}}),"WritingTools/1"));
 assert.equal(com.value.body,"撰写正文");assert.equal(com.value.refinements.length,3);
 pass("写作工具正文和三条建议");
 mode="vision";
 const pic=parseSSE(await talk(question([{type:"image_url",image_url:{url:"data:image/png;base64,"+img}}]),"VisualIntelligence/1"));
 assert.ok(JSON.stringify(calls.at(-1).body).includes(img));assert.equal(pic.value.content,"一张测试图");
 pass("视觉智能请求附图与模拟响应");
 await api("save",{set:{ImageProvider:"relay",ImageModel:"mock-image"}});
 mode="draw";
 const drawing=parseSSE(await talk("画一张测试图"));
 const imageURL=drawing.events.find(e=>e[imageEvent])?.[imageEvent].image.url;
 assert.ok(imageURL?.startsWith(oss),drawing.value.content);
 const served=(await runHook(imageURL)).response;
 assert.equal(served.status,200);assert.equal(Buffer.from(served.body).toString("base64"),img);
 assert.equal((await runHook(oss+"deadbeef.png")).response.status,404);
 pass("模拟画图工具调用、缓存取回 PNG、缺失图片返回 404");
 await api("save",{set:{ImageProvider:""}});
 mode="stream";assert.equal(parseSSE(await talk("stream")).value.content,"firstsecond");
 pass("合并上游流式分段");
 mode="401";const count=calls.length;
 assert.match(parseSSE(await talk("fail")).value.content,/401/);assert.equal(calls.length,count+1);
 pass("上游 401 显示错误，未转发原问题");
 mode="";
 await api("save",{set:{EnableChat:"0"}});
 const nCalls=calls.length;
 assert.equal(Object.keys(await talk("放行")).length,0);assert.equal(calls.length,nCalls);
 await api("save",{set:{EnableChat:"1"}});
 pass("手动关闭接管后返回放行信号");
 const malformed=await runHook(ask,{method:"POST",body:"{invalid"});
 assert.equal(malformed.response.status,422);pass("未知格式在脚本内停止处理");
 for(const [provider,prefix,url] of [
    ["openai","OpenAI","https://api.openai.com/v1/chat/completions"],
    ["gemini","Gemini","https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"],
    ["claude","Claude","https://api.anthropic.com/v1/messages"],
    ["grok","Grok","https://api.x.ai/v1/chat/completions"],
    ["deepseek","DeepSeek","https://api.deepseek.com/v1/chat/completions"]]){
    const draft={Provider:provider,[prefix+"Key"]:key,[prefix+"Model"]:"mock-chat"};
    const out=await api("test",{values:draft,prompt:"simulated"});
    assert.ok(out.ok,out.error);assert.equal(intercepted.at(-1).target,url);
    const hdr=calls.at(-1).headers;
    if (provider==="claude") assert.equal(hdr["x-api-key"],key); else assert.equal(hdr.authorization,"Bearer "+key);
    pass(prefix+" 请求地址及认证格式，回环模拟");
 }
 {
   codeOnly=true;
   assert.equal((await api("test",{prompt:"ping"})).reply,"pong");codeOnly=false;
   pass("仅有 statusCode 时仍能处理");
   failSave=true;await api("save",{set:{RelayModel:"save-failure"}},{},500);failSave=false;
   assert.equal((await api("state")).values.RelayModel,"mock-chat");
   pass("写入失败时不误报保存成功");
 }
 const ds={Provider:"deepseek",DeepSeekKey:key,DeepSeekModel:"deepseek-flash"};
 const save=async set=>api("save",{set});
 const state=async()=>api("state");
 const top=async()=>(await state()).history[0];
 const body=()=>calls.at(-1).body;
 const isDS=()=>assert.equal(intercepted.at(-1).target,"https://api.deepseek.com/v1/chat/completions");
 const native=async (inbox,why)=>{
    const was=calls.length;
    const ans=await inbox();
    assert.equal(Object.keys(ans).length,0,why);
    assert.equal(calls.length,was);
    assert.ok((await top()).pass);assert.equal((await top()).route,why);
 };
 mode="chat";
 const start=await save(ds);
 assert.equal(start.version,"1.7.0-sr2");assert.equal(start.values.DeepSeekThinking,"auto");assert.equal(start.values.DeepSeekWeb,"auto");assert.equal(start.values.DeepSeekRoute,"0");
 assert.equal(start.values.RelayModel,"mock-chat");assert.ok(start.secrets.DeepSeekKey);
 await api("save",{set:{DeepSeekWeb:"wrong"}},{},400);
 await api("save",{set:{DeepSeekRoute:"nope-123"}},{},400);
 await api("save",{set:{DeepSeekThinking:"invalid"}},{},400);
 pass("原设置保留，新项默认值及非法值校验");
 const pre=await talk("嘿 Siri，问千问，什么是空气动力学");
 assert.ok(parseSSE(pre).value.content);isDS();
 assert.equal(body().thinking.type,"disabled");assert.equal(body().tools,undefined);
 assert.match((await top()).route,/快速 · 未联网/);assert.equal((await top()).model,"deepseek-flash");
 pass("DeepSeek 普通问题快速回答，不附加搜索工具");
 const complex=parseSSE(await talk("深度思考，如何用行列式求解方程组"));
 assert.equal(body().thinking.type,"enabled");assert.equal(body().reasoning_effort,"high");assert.ok(!body().tools);
 pass("数学问题自动开启思考");
 mode="web";
 const searched=parseSSE(await talk("联网查一下最新的 F1 积分榜"));
 assert.deepEqual(body().tools,[{type:"deepseek_web_search"}]);
 assert.equal(body().thinking.type,"disabled");assert.ok(!body().tool_choice);
 assert.ok(searched.value.content.includes("example.org"));
 assert.ok(!searched.value.content.includes("secret=query"));assert.ok(!searched.value.content.includes("javascript:"));
 assert.match((await top()).route,/已搜索/);
 pass("检索请求格式和搜索标记，来源仅显示域名");
 const join=parseSSE(await talk("深度思考并联网核实现在的积分规则","Siri/1",siri+complex.id+"/responses"));
 assert.equal(join.id,complex.id);assert.equal(body().thinking.type,"enabled");
 assert.ok(body().tools[0].type==="deepseek_web_search");
 assert.ok(!body().messages.some(m=>m.role==="assistant"));
 assert.ok(JSON.stringify(body().messages).includes("行列式"));
 assert.ok(JSON.stringify(body().messages).includes(complex.value.content));
 for (const sample of [JSON.stringify(join),JSON.stringify([...store]),JSON.stringify(await state())]) {
    assert.doesNotMatch(sample,/never-store|private-step-test|reasoning_content|secret=query/);
 }
 pass("思考和搜索并用的多轮追问保留可见上下文，无隐藏推理或查询持久化");
 const orig=(await state()).stats.total;
 const testWeb=await api("test",{values:{DeepSeekThinking:"on"},prompt:"请联网查一下今天的天气"});
 assert.ok(testWeb.ok);assert.match(testWeb.route,/深度思考 · 已搜索/);
 assert.match(testWeb.reply,/example.org/);assert.equal((await state()).stats.total,orig);
 assert.equal((await state()).values.DeepSeekThinking,"auto");
 pass("模型草稿测试显示搜索状态，未保存不改变偏好");
 mode="chat";
 assert.match(parseSSE(await talk("查询最新赛程")).value.content,/未检测到成功/);
 assert.match((await top()).route,/未触发搜索/);
 mode="webError";
 assert.match(parseSSE(await talk("联网查一下比赛结果")).value.content,/搜索失败/);
 assert.match((await top()).route,/搜索失败/);
 pass("模型未调用与检索失败分别提示，不虚报成功");
 mode="chat";await save({DeepSeekThinking:"on",DeepSeekWeb:"on"});
 await talk("你好");assert.equal(body().thinking.type,"enabled");assert.deepEqual(body().tools,[{type:"deepseek_web_search"}]);
 await talk("不要联网，快速回答今年的比赛");assert.equal(body().thinking.type,"disabled");assert.ok(!body().tools);
 await save({DeepSeekThinking:"off",DeepSeekWeb:"off"});await talk("深度思考并联网查一下今日消息");
 assert.equal(body().thinking.type,"disabled");assert.ok(!body().tools);
 pass("始终开启、明确关闭和单次快速或离线请求");
 await save({DeepSeekThinking:"auto",DeepSeekWeb:"auto"});
 const pdf=question([{type:"file",file_id:"doc-mock-1"},{type:"text",text:"总结这个文件"}]);
 const nPdf=calls.length;
 assert.match(parseSSE(await talk(pdf)).value.content,/不能直接读取文档/);assert.equal(calls.length,nPdf);
 await talk("画一只猫");isDS();assert.equal(calls.length,nPdf+1);
 pass("分流未授权时不把文件或绘图请求转给千问");
 await save({DeepSeekRoute:"1"});
 await native(()=>talk(pdf),"文档附件");
 await native(()=>talk(question([{type:"input_file",file_data:"data:application/pdf;base64,QUJD"}])),"文档附件");
 await native(()=>talk(question("读取幻灯片",{attachments:[{type:"presentation"}]})),"文档附件");
 await talk("PDF 格式的优点有哪些");isDS();assert.ok(!(await top()).pass);
 pass("文件、纯附件、演示文稿走千问，泛谈 PDF 不误转");
 await native(()=>talk("帮我问千问，请画一张赛车图片"),"未配置绘图模型");
 await native(()=>talk("原生千问，写一则故事"),"指定千问");
 await native(()=>talk("继续描述","Siri/1",siri+"native-fixture/responses"),"千问会话续问");
 await talk("别画图，讲一下绘画历史");isDS();assert.ok(!(await top()).pass);
 pass("绘图、指定千问与原生续问按规则分流");
 const localTurn=parseSSE(await talk("问千问，概括一下狭义相对论"));
 assert.ok(localTurn.id.startsWith("sess_52a2"));
 const kept=parseSSE(await talk("画一只熊猫","Siri/1",siri+localTurn.id+"/responses"));
 assert.equal(kept.id,localTurn.id);isDS();
 const nf=calls.length;
 assert.match(parseSSE(await talk(pdf,"Siri/1",siri+kept.id+"/responses")).value.content,/新开/);
 assert.equal(calls.length,nf);
 pass("本地会话不跨服务续问，附件建议另开对话");
 await save({DeepSeekModel:"deepseek-v4-pro"});
 await native(()=>talk("帮我查一下最近的消息"),"当前型号无搜索工具");
 await native(()=>talk(question([{type:"image_url",image_url:{url:"data:image/png;base64,"+img}}]),"VisualIntelligence/1"),"当前模型不识图");
 await save({DeepSeekModel:"deepseek-flash"});
 mode="vision";const photo=parseSSE(await talk(question([{type:"image_url",image_url:{url:"data:image/png;base64,"+img}}]),"VisualIntelligence/1"));
 assert.equal(photo.value.content,"一张测试图");assert.ok(JSON.stringify(body()).includes(img));isDS();
 pass("纯文字型号按能力分流，Flash 正常接管图片");
 await save({EnableVision:"0"});
 await native(()=>talk(question("看看"),"VisualIntelligence/1"),"接管已关闭");await save({EnableVision:"1"});
 pass("原有功能独立开关优先于自动分流");
 mode="draw";await save({ImageProvider:"relay",ImageModel:"mock-image"});
 const dr=parseSSE(await talk("画一只企鹅"));assert.ok(dr.events.some(e=>e[imageEvent]));
 assert.equal(calls.at(-2).body.tools[0].function.name,"generate_image");
 pass("已配置的绘图接口优先保留");
 mode="401";await save({ImageProvider:""});const nf2=calls.length;
 assert.match(parseSSE(await talk("普通对话")).value.content,/401/);assert.equal(calls.length,nf2+1);isDS();assert.ok(!(await top()).pass);
 pass("DeepSeek 报错不把请求二次发送给千问");
 mode="chat";await save({Provider:"relay"});
 await talk("帮我画一张照片");assert.equal(body().model,"mock-chat");assert.equal(body().thinking,undefined);assert.equal(body().tools,undefined);
 pass("切换到其他服务商时不附加 DeepSeek 特有参数");
 // Run the exact inline UI scripts against a lightweight DOM and the real state/save hooks.
 await save({...ds,DeepSeekRoute:"0"});
 class El {
  constructor(tag){this.tag=tag;this.kids=[];this.props={};this.events={};this.classList={toggle:()=>{}};}
  get textContent(){return this.kids.map(k=>typeof k==="object"?k.textContent:k).join("");}
  set textContent(s){this.kids=[s];}
  append(...args){this.kids.push(...args);}
  replaceChildren(...args){this.kids=args;}
  addEventListener(k,f){this.events[k]=f;}
  setAttribute(k,v){this.props[k]=v;}
  getAttribute(k){return this.props[k];}
  all(){return [this,...this.kids.filter(n=>n instanceof El).flatMap(n=>n.all())];}
  find(t){const n=this.all().find(k=>k.props['aria-label']===t||k.tag==='button'&&k.textContent===t);assert.ok(n,t);return n;}
 }
 const app=new El("main"),layer=new El("aside"),doc=new El("document");
 Object.assign(doc,{documentElement:new El("html"),getElementById:name=>name==="app"?app:layer,createElement:t=>new El(t),createElementNS:(_,t)=>new El(t),querySelectorAll:()=>[]});
 const ctx=vm.createContext({document:doc,setTimeout:()=>1, clearTimeout(){},fetch:async(path,init)=>{
   assert.ok(path.startsWith("api/"));const resp=(await runHook(origin+"/siri-llm/"+path,init)).response;
   return {status:resp.status,json:async()=>JSON.parse(resp.body)};
 }});
 const waitUI=()=>new Promise(r=>setTimeout(r,65));
 for(const m of scriptTags)vm.runInContext(m[1],ctx);
 await waitUI();
 assert.ok(app.textContent.includes("deepseek-flash"));
 app.find("模型").events.click();
 assert.ok(app.textContent.includes("DeepSeek 增强"));
 const choose=(name,opt)=>{const e=app.find(name);e.value=opt;e.events.change();};
 choose("深度思考","on");choose("联网搜索","off");app.find("自动分流").events.click();
 assert.equal(app.find("自动分流").props["aria-checked"],"true");
 await layer.find("保存").events.click();await waitUI();
 const savedUI=await state();
 assert.equal(savedUI.values.DeepSeekThinking,"on");assert.equal(savedUI.values.DeepSeekWeb,"off");assert.equal(savedUI.values.DeepSeekRoute,"1");
 assert.ok(savedUI.secrets.DeepSeekKey);assert.ok(!app.textContent.includes(key));
 pass("面板 DOM 模拟切换并保存三个选项，原密钥保留且遮蔽");
 app.find("概览").events.click();
 await talk("联网查一下最新比赛");isDS();assert.ok(!body().tools);assert.equal(body().thinking.type,"enabled");
 doc.events.visibilitychange();await waitUI();assert.ok(app.textContent.includes("深度思考 · 未联网"));
 await native(()=>talk("原生千问，请写一封信"),"指定千问");
 await app.find("刷新记录").events.click();assert.ok(app.textContent.includes("指定千问"));
 pass("面板返回前台刷新最近请求，手动刷新显示千问分流原因");
 const reset=await api("reset");
 {
   assert.equal(reset.secrets.RelayKey,null);
   assert.ok(!store.get("SiriLLMSettings").includes(key));
   pass("恢复默认后标准服务商密钥已清空");
 }
 assert.deepEqual(blocked,[]);pass("模拟过程中没有向外部服务发送 API 请求");
}
try {
  console.log("SiriLLM SR2  |  "+process.version);
  console.log("Node VM 模拟小火箭接口，HTTP 仅访问 127.0.0.1。没有真机或在线模型。");
  await run();
  console.log("\n"+n+" 组检查通过。");
  console.log("仅验证脚本和配置的模拟行为。小火箭的配置解析、证书、系统分流、Siri 显示、外部模型均须另行实测。");
} finally {server.close();server.closeAllConnections();}
