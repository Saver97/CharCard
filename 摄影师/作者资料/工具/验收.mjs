import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const engine=path.resolve(process.argv[2] || path.resolve(root,'../../Yggdrasill'));
const {mountCard,probeCard,snapshotHashes}=await import(pathToFileURL(path.join(engine,'skills/ygg-playtest/scripts/mount-card.mjs')));
const json=path.join(root,'成品','被催眠的coser都以为自己在暗恋我·世界树完整版.json');
const paths=['世界书','卡面.yaml','外观','yggdrasill.yaml','成品'].map(x=>path.join(root,x));
const before=await snapshotHashes(paths);
const mounted=await mountCard(json);
const {api,cleanup}=mounted;
const {bundle,catalog,decl,protocol,router,applyCommands,route,view,renderContext,keeper,seal,createOpeningDraft}=api;
const eq=assert.deepStrictEqual, ok=assert.ok;
const ah='蠢沫沫', other='猫村爱丽丝';
const openingSpec={openingGreeting:bundle.openingGreeting,commands:bundle.openingCommands,optionalPresent:bundle.openingOptionalPresent,requiredGroups:bundle.openingRequiredGroups,planOpenings:bundle.planOpenings};
const draft=()=>createOpeningDraft({protocol,catalog,decl,defaults:bundle.opening,openingSpec,commands:bundle.openingCommands});
const plan=name=>'初遇_'+name;
const prepare=(n)=>{
  const d=draft();d.setPlan(plan(n));
  const prepared=d.prepare();
  ok(prepared.ok,n+JSON.stringify(prepared.error));
  eq(prepared.record.失败,[]);
  return prepared;
};
function run(state,...cmds){
  const test=applyCommands(protocol,state,cmds);
  eq(test.失败,[],JSON.stringify(test.失败));
  return test.state;
}
let order=0;
const edit=(n,key,val,op='设定')=>({路径:(n ? '角色.'+n : '世界')+'.'+key,操作:op,值:val});
const signal=(n,what)=>edit(n,'触发动作',what);
const inc=(num,n=ah)=>edit(n,'催眠深度',num,'增加');
const dyn=(...changes)=>({动态事件:{事件ID:'现场试拍'+(++order),摘要:'本轮试拍完成。',变化:changes}});
const confirm=(id,branch)=>({确认事件:{事件ID:id,分支ID:branch}});
const scene=(people,where)=>({写场景:{在场:people,...(where?{当前地点:{地标:where,场景:'合照机位'}}:{})}});
const routeOf=s=>route(router,s,[]).context;
const ids=s=>(routeOf(s).事件.候选??[]).map(x=>x.事件ID);
const validate=async()=>{
  const card=JSON.parse(await fs.readFile(json,'utf8'));
  const body=JSON.stringify(card);
  eq(card.data.extensions.world,'');
  eq(card.data.character_book,undefined);
  eq(card.data.extensions.tavern_helper.scripts.map(i=>i.name),['世界树']);
  eq(card.data.alternate_greetings.length,11);
  eq(bundle.themes.map(x=>x.id),['studio-silver']);
  ok(bundle.themes[0].default);
  const {collectWorldbook,collectProgram,createManifest}=await import(pathToFileURL(path.join(engine,'adapter/manifest.mjs')));
  const work=path.resolve(root,'../.patch-history/摄影师-世界树本地构建');
  const sources=await collectWorldbook(root);
  eq(bundle.files,Object.fromEntries(sources.map(f=>[f.路径,f.text])));
  const expected=createManifest({cardId:'yggdrasill.photographer',cardVersion:'1.1.2',programVersion:bundle.manifest.程序版本,
    compatible:['a22ce8b43352139381d0e1ae08878343ff34d5ce9583f9c0010b036cb2888c0d','a7381a6f35a8cc0e28549acb87fab496d02c9f13407145d22ca7cc090f3da04a','dc451b4dcec05f6dd945b11b2e1b96ab7efe94bd2eaf00687af36f841460c5a3'],
    program:await collectProgram(path.join(work,'引擎')),worldbook:sources});
  eq(expected,bundle.manifest);
  console.log('成品内嵌世界书、程序与本次构建清单一致');
  const lore=Object.values(bundle.files).join('\n');
  for (const bad of ['TavernDB-','人偶态','知情者','知情合作者','<UpdateVariable>','[mvu_update]','Zod','<StatusPlaceHolderImpl/>']) ok(!lore.includes(bad),bad);
  ok(!body.includes('TavernDB-'));
  ok(!body.includes('原卡拆包/'));
  const probe=probeCard(api);
  eq(probe.counts,{groups:12,profiles:12,events:54,chains:12,worldlines:0,openingPlans:12,entriesByLibrary:{地点:13,造型:65}});
  const cast='蠢沫沫 猫村爱丽丝 Yasal_170 腥味猫罐 走路摇 害羞7 橘kikuko 蛋黄mayo_ 丝言不吃包子 柠好不好 矮乐多'.split(' ');
  const roles='红豆 荧 仪玄 Saber 雷电将军 银狼 黄泉 优菈 流萤 卡芙卡 爱酱'.split(' ');
  const locs='红豆茶棚 外景公园 草坪基地 签售区 神社摄影棚 展台区 签售区 签售区 展台区 录影棚 排练室'.split(' ');
  const titles = new Set([card.data.first_mes,...card.data.alternate_greetings]);
  const branches = new Set();
  function walk(s,id,b) {
    const t=run(s,confirm(id,b));eq(t.事件[id].分支,b);branches.add(id+'|'+b);return t;
  }
  for (const [i,n] of cast.entries()){
    const d=prepare(n), s=d.record.本局;
    const raw=(await fs.readFile(path.join(root,'cards','被催眠的coser都以为自己在暗恋我','开场白',i+'.txt'),'utf8')).replaceAll('\r','').trim();
    eq(d.greeting,raw);
    eq(api.photoPlan({role:'assistant',message:raw},bundle.planOpenings),plan(n));
    eq(api.studioPreview({role:'assistant',message:raw}).世界.焦点,n);
    eq(api.studioPreview({role:'assistant',message:raw+'改写'}),null);
    ok(titles.has(raw));
    const st=s.角色[n];
    eq([s.世界.当前地点.地标,s.世界.焦点,s.世界.历史名单],[locs[i],n,[n]]);
    eq([st.催眠深度,st.催眠阶段,st.行为模式,st.当前造型],[25,'内化态','日常态',roles[i]]);
    ok(st.外貌提示 && st.在场 && st.已初始化);
    eq(Object.values(st.部位程度),Array(6).fill('未开发'));
    eq(Object.entries(s.角色).filter(([,v])=>v.催眠深度).map(([k])=>k),[n]);
    eq(Object.keys(s.事件).filter(v=>v.startsWith('开场_')),['开场_'+n]);
    branches.add('开场_'+n+'|定格');
    const r=routeOf(s);
    eq(r.条目.造型.map(x=>x.造型ID),[roles[i]]);
    eq(ids(s),['约片_'+n]);
    const text=renderContext(r);
    ok(text.includes('世界') && text.includes('实际对视') && text.includes('内化态'));
    const actor=view.player(s).find(x=>x.标题===n);
    eq(actor.拍摄档案.prompt,st.外貌提示);
    eq(actor.拍摄档案.depth,25);
    eq(actor.项.slice(0,2).map(row=>row[0]),['心声','印象']);
    ok(actor.子段.some(s=>s.标题==='外貌提示') && actor.子段.some(s=>s.标题==='个人记录'));
    const snap=api.photoRecord(s);
    eq([snap.focus,snap.mesmerized,Object.keys(snap.controlled)],[n,[n],[n]]);
    const record=snap.controlled[n];
    eq([record.depth,record.stage,record.mode,record.role],[25,'内化态','日常态',roles[i]]);
    eq([record.thought,record.impression,record.appearance_tag],[st.心声,st.印象,st.外貌提示]);
    eq(Object.keys(record.development),['口腔','胸部','手部','足部','大腿','私处']);
    eq(record.sex_stats,{total:0,climax_count:0,by_part:{},first_time:'未发生',last_time:'未发生'});
    const panel=api.panelNode('本局',view.player(s));
    const elements=mounted.host.findAllNodes;
    eq(elements(panel,x=>x.tag?.includes('progress')).map(x=>x.attrs.value),[25]);
    ok(elements(panel,x=>x.value==='复制外貌提示').length===1);
    ok(elements(panel,x=>x.value==='本机照片').length===1);
    const accepted=walk(s,'约片_'+n,'赴约');
    const deferred=walk(s,'约片_'+n,'暂缓');
    ok(ids(accepted).includes('交片_'+n));
    ok(!ids(deferred).includes('交片_'+n));
    ok(applyCommands(protocol,deferred,[confirm('交片_'+n,'各留一份')]).失败.length>0);
    for (const b of ['各留一份','先不交付']){
      const t=walk(accepted,'交片_'+n,b);
      ok(!(routeOf(t).世界状态.进行中事件串??[]).length);
    }
    const released=run(s,dyn(signal(n,'明确解除')));
    eq([released.角色[n].催眠深度,released.角色[n].行为模式,released.角色[n].催眠阶段],[0,'日常态','已解除']);
    ok(ids(released).includes('重逢_'+n));
    ok(!ids(released).includes('约片_'+n));
    for(const b of ['谈清楚','停一停']) eq(walk(released,'重逢_'+n,b).角色[n].催眠阶段,'已解除');
    const paused=walk(run(accepted,dyn(signal(n,'明确解除'))),'重逢_'+n,'停一停');
    eq(routeOf(paused).世界状态.进行中事件串??[],[]);
    ok(!ids(paused).includes('交片_'+n));
    ok(applyCommands(protocol,paused,[confirm('交片_'+n,'各留一份')]).失败.length>0);
    const afterPhoto=run(walk(accepted,'交片_'+n,'各留一份'),dyn(signal(n,'明确解除')));
    ok(ids(afterPhoto).includes('重逢_'+n));
    const disabled=draft();
    disabled.setPlan(plan(n));disabled.setGroup(n,{启用:false});
    ok(!disabled.prepare().ok);
    const clash=applyCommands(protocol,s,bundle.planOpenings[plan(cast[(i+1)%11])].开场命令);
    ok(clash.失败.length>=1);
    eq(clash.state.世界.历史名单,[n]);
  }
  console.log('12 个预设含开局面板、开场原文、造型注入、接受与暂缓、交片、解除与重逢、禁用与串场检查通过');
  const start=prepare(ah).record.本局;
  for(const event of catalog.events.filter(e=>e.内容.主类型==='合拍')){
    const [a,b]=event.内容.核心参与者;
    const state=run(start,scene({[ah]:false,[a]:true,[b]:true},event.内容.地点[0]));
    ok(ids(state).includes(event.id),event.id+' '+ids(state));
    for(const key of ['同框','分拍']){
      const t=walk(state,event.id,key);
      for (const n of [a,b]){
        eq(t.角色[n].合拍记录.length,1);
        eq(t.角色[n].催眠深度,state.角色[n].催眠深度);
      }
    }
  }
  eq(branches.size,catalog.events.reduce((sum,e)=>sum+e.内容.分支.length,0));
  console.log('实际通过的预设分支数',branches.size);
  const library=catalog.entries.造型;
  for(const name of ['光','焰','光焰'])ok(!library.some(t=>t.id===name));
  for (const g of ['MyGO!!!!!','Ave Mujica'])eq(library.filter(t=>t.内容.作品===g).length,5);
  for(const item of library){
    const s=run(start,dyn(edit(ah,'当前造型',item.id)));
    eq(s.角色[ah].催眠深度,25);
    eq(routeOf(s).条目.造型.map(x=>x.造型ID),[item.id],item.id);
  }
  const plain=run(start,dyn(edit(ah,'着装','便装')));
  eq(plain.角色[ah].当前造型,undefined);
  eq(api.photoRecord(plain).controlled[ah].role,'');
  eq(plain.角色[ah].外貌提示,undefined);
  console.log('65 套造型切换和便装检查通过');
  let multi=run(start,scene({[other]:true}),dyn(edit(other,'当前造型','红豆')));
  eq(multi.角色[other].催眠阶段,undefined);
  eq(Object.keys(api.photoRecord(multi).controlled),[ah]);
  multi=run(multi,dyn(signal(other,'响指')));
  eq(multi.角色[other].催眠深度,undefined);
  multi=run(multi,dyn(signal(other,'实际对视')));
  eq(multi.角色[other].催眠深度,5);
  const more=run(multi,dyn(signal(other,'响指'),inc(5)));
  eq([more.角色[other].催眠深度,more.角色[ah].催眠深度],[25,30]);
  eq(api.photoRecord(more).mesmerized,[ah,other]);
  eq(Object.values(api.photoRecord(more).controlled).map(item=>item.depth),[30,25]);
  const turn=[dyn(inc(10)),dyn(inc(15))], a=run(start,...turn);
  eq(a.角色[ah].催眠深度,40);
  eq(run(start,...turn),a);
  eq(run(a,...turn),a);
  const deepen=run(a,dyn(inc(5)));
  eq(deepen.角色[ah].催眠阶段,'深化态');
  let end=deepen;
  for (let i=0;i<5;i++) end=run(end,dyn(inc(15)));
  eq([end.角色[ah].催眠深度,end.角色[ah].催眠阶段],[100,'依赖态']);
  eq(run(end,dyn(signal(ah,'响指'))).角色[ah].催眠深度,100);
  const alone=run(end,dyn(edit(null,'场合','私下')));
  eq(alone.角色[ah].行为模式,'日常态');
  eq([api.photoRecord(alone).scene_mode,api.photoRecord(alone).controlled[ah].mode],['服从态','日常态']);
  const task=run(alone,dyn(edit(ah,'待办要求','把那只茶杯递过来')));
  eq(task.角色[ah].行为模式,'服从态');
  const broken=run(task,scene({[other]:true}));
  eq(broken.角色[ah].行为模式,'日常态');
  const resumed=run(broken,scene({[other]:false}),dyn(edit(null,'场合','私下')));
  eq(resumed.角色[ah].行为模式,'服从态');
  const done=run(resumed,dyn(edit(ah,'待办要求','无')));
  eq(done.角色[ah].行为模式,'日常态');
  const free=run(task,dyn(signal(ah,'明确解除')));
  eq(api.photoRecord(free).controlled[ah].stage,'已解除');
  eq(api.photoRecord(free).mesmerized,[ah]);
  eq(free.角色[ah].待办要求,'无');eq(free.角色[ah].催眠深度,0);
  eq(run(free,dyn(inc(5))).角色[ah].催眠深度,0);
  eq(run(free,dyn(signal(ah,'实际对视'))).角色[ah].催眠深度,5);
  const back=run(free,dyn(signal(ah,'先对视再响指')));
  eq(back.角色[ah].催眠深度,25);
  eq(back.世界.历史名单,[ah]);
  const leave=run(back,scene({[ah]:false}));
  eq(leave.世界.焦点,'无');
  eq(api.photoRecord(leave).controlled[ah].depth,25);
  eq(api.photoRecord(leave).focus,'无');
  eq(run(leave,scene({[ah]:true})).角色[ah].催眠深度,25);
  console.log('多人同装、按人触发、单轮上限、重放、进度、打断续接和解除再次触发通过');
  const req=keeper.request(start,{input:'再拍一张',narration:'拍完她过来看样片。'});
  ok(req.prompts[0].content.includes('本卡记录补充'));
  ok(req.prompts[0].content.includes('催眠深度: 25'));
  const posted={时间:{方式:'不变',日期:'',事件ID:''},地点:{地标:'',场景:''},在场:[ah],发生的事件:[],新情况:[{事件ID:'一起看试片',摘要:'拍完她过来看样片。',实际参与者:[ah],结束事件串:'',关键词:['试拍'],变化:[edit(ah,'催眠深度','5','增加')]}],动态伏笔:[]};
  const booked=keeper.run(start,posted);eq(booked.失败,[]);eq(booked.state.角色[ah].催眠深度,30);
  eq(run(start,...booked.commands),booked.state);
  console.log('记账提示、结构化结果、数值转换和重放通过');
  const far=run(start,{写场景:{当前时间:'公元2030年11月19日'}});
  eq(far.角色[ah].催眠深度,25);
  eq(Object.keys(far.事件).filter(id=>id.startsWith('开场_')).length,1);
  let long=far;
  for(let j=0;j<18;j++) long=run(long,dyn(edit(ah,'心声','还在看第'+j+'张底片。')));
  eq(long.角色[ah].当前造型,'红豆');
  ok(renderContext(routeOf(long)).includes('第17张底片'));
  console.log('跨年转场与长线记忆检查通过');
};
try { await validate(); }
catch(err) { console.error(String(err).slice(0,680));console.error(err.stack?.split('\n').filter(l=>l.includes('file:///')).slice(0,4).join('\n'));process.exitCode=1; }
finally {cleanup();eq(await snapshotHashes(paths),before);console.log('只读验收前后文件一致');}
