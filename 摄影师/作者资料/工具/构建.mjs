/**
 * 在工程外的构建目录拼装世界树。只读取本机已安装的 Yggdrasill。
 * node 作者资料/工具/构建.mjs [Yggdrasill 根目录]
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {crc32} from 'node:zlib';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const here = path.dirname(fileURLToPath(import.meta.url));
const projectDir = path.resolve(here,'../..');
const engine = path.resolve(process.argv[2] || path.resolve(projectDir,'../../Yggdrasill'));
const tool = f => import(pathToFileURL(path.resolve(engine,f)).href);
const {collectProgram} = await tool('adapter/manifest.mjs');
const {packCard} = await tool('adapter/pack.mjs');
const {parseYaml} = await tool('core/yaml.mjs');
const read = p => fs.readFile(p,'utf8');
const faceFile = path.join(projectDir,'卡面.yaml');
const face = parseYaml(await read(faceFile));
const original = await collectProgram(engine);
const work = path.resolve(projectDir,'../.patch-history/摄影师-世界树本地构建');
const repo = path.join(work,'引擎'), adapterDir = path.join(repo,'adapter');
const release = path.join(projectDir,'成品');
const write = async (file,body) => {await fs.mkdir(path.dirname(file),{recursive:true}); await fs.writeFile(file,body);};
for (const src of original) await write(path.join(repo,src.路径),src.text);
await fs.copyFile(path.join(engine,'package.json'),path.join(repo,'package.json'));
for (const n of ['esbuild','@esbuild','yaml']) {
  const rel = path.join('node_modules',n);
  await fs.cp(path.join(engine,rel),path.join(repo,rel),{recursive:true,force:true});
}
async function patch(file,prepend,replacements) {
  const dst=path.join(repo,file);
  let code=await read(dst);
  for (const [find,insert] of replacements) {
    assert.equal(code.split(find).length,2,'引擎版本与适配点不符 '+file+' '+find);
    code=code.replace(find,()=>insert);
  }
  await write(dst,prepend+'\n'+code);
}
await fs.copyFile(path.join(here,'拍摄状态.mjs'),path.join(repo,'core/photo-state.mjs'));
await fs.copyFile(path.join(here,'人物面板.mjs'),path.join(adapterDir,'photo-panel.mjs'));
// 从作者的原版正则读取同一套界面，不复制 MVU 的初始化、取数和全局事件。
const srcdir = Object.values(JSON.parse(await read(path.join(projectDir,'.cardrc.json'))).projects)[0].state_file;
const sourceDir=path.join(projectDir,path.dirname(srcdir));
const template=(await read(path.join(sourceDir,'正则/状态栏界面.html'))).replaceAll('\r','');
const between=(left,right)=>{
  const a=template.indexOf(left), b=template.indexOf(right,a+left.length);
  assert.ok(a>=0 && b>a,'原状态栏模板缺少 '+left+' 或 '+right);
  return template.slice(a+left.length,b).trim();
};
const noInline=src=>src.replace(/\s+on(?:click|change)="[^"]*"/g,'');
const css=between('<style>','</style>').replace(':root {',':host {').replace('body {','.photo-app {')
  +'\n'+await read(path.join(here,'楼层显示.css'));
const shell=noInline(between('<body>','<script>'));
// 保留原版人物卡的标签、排版、配色、统计与空值规则。动态文字只作纯文本插入。
const render='function renderCard'+noInline(between('function renderCard','// ===== 面板渲染'))
  .replace(/^\s*const safe(?:Name|Tag) = escapeAttr\(.*?\);/gm,'')
  .replace('window.coserImageCache[name]','null')
  .replace(/\$\{(name|role|stage|mode|thought|impression|depth|lv|desc|total|climax|n|sexStats\.(?:first_time|last_time))\}/g,
    (_,v)=>'${escapeText('+v+')}');
assert.ok(shell.includes('hypno-list-items') && render.includes('npc-card') && render.includes('escapeText(thought)'));
assert.doesNotMatch(shell+render,/\son\w+=|<script|\bwindow\.|\bdocument\.|escapeAttr|\bMvu\b|stat_data/i);
await write(path.join(adapterDir,'photo-floor.mjs'),[
  'const studioCss='+JSON.stringify(css)+';', 'const studioShell='+JSON.stringify(shell)+';',
  render,await read(path.join(here,'楼层显示.mjs')),
].join('\n'));
await patch('core/commands.mjs',"import {photoFrame} from './photo-state.mjs';",[
  ['let current = state;', 'const stepPhoto = photoFrame(state);\n  let current = state;'],
  ['current = result.state;', 'current = stepPhoto(current, result.state, name, command[name]);'],
]);
await patch('adapter/bookkeeper.mjs',"import {photoFacts,photoRules} from '../core/photo-state.mjs';",[
  ['const facts = {','const facts = {\n      拍摄现场: photoFacts(state),'],
  ['const rulesText = hasTimeLoop ? `${RULES}${TIME_LOOP_RULE}` : RULES;',
   "const rulesText = RULES + (hasTimeLoop ? TIME_LOOP_RULE : '') + '\\n\\n' + photoRules;"],
]);
const cardAnchor = 'return {标题: nameOf(state, id), 标记: [age !== null';
await patch('adapter/view.mjs','',[
  ["...(ended.length ? [['已经结束', ended]] : [])", "['场合', current.世界.场合 ?? '公开'], ['焦点', current.世界.焦点 ?? '无'], ['曾经触发', current.世界.历史名单 ?? []], ...(ended.length ? [['已经结束', ended]] : [])"],
  [cardAnchor,[
    "const shot = id === '玩家' ? null : {name:id,key: id+' · '+(run.当前造型 ?? '便装'),prompt: run.外貌提示, depth:run.催眠深度};",
    "    if (shot) {",
    "      const stats = ['部位程度','部位记录','累计次数','分项次数','高潮次数','首次记录','最近记录'];",
    "      const main = ['心声','印象','约定','待办要求'];",
    "      const all = items.splice(0), counts=all.filter(([k])=>stats.includes(k));",
    "      for (const k of main) items.push(...all.filter(([field])=>field===k));",
    "      items.push(...all.filter(([k])=>!main.includes(k) && !stats.includes(k) && k!=='外貌提示'));",
    "      if (counts.length) children.push({标题:'个人记录',项:counts});",
    "      if (shot.prompt) children.push({标题:'外貌提示',行:[shot.prompt]});",
    "    }",
    "    return {标题: nameOf(state, id), 拍摄档案: shot, 标记: [run.当前造型,run.催眠阶段,Number.isInteger(run.催眠深度) && (run.催眠深度 + '/100'), run.行为模式,age !== null"
  ].join('\n')],
]);
await patch('adapter/ui.mjs',"import {attachStudioPanel} from './photo-panel.mjs';\nimport {studioFloor,studioStart} from './photo-floor.mjs';",[
  ['for (const line of item.行 ?? []) body.append(', 'attachStudioPanel(item,body);\n  for (const line of item.行 ?? []) body.append('],
  ['openOpening, rekeepFor, repairFor, runUpgrade, getAppearance =', 'openOpening, previewOpening, rekeepFor, repairFor, runUpgrade, getAppearance ='],
  ['const node = openingStatusNode({open: openOpening, reason, submitting, failed});',
   'const node = submitting || failed || !previewOpening ? openingStatusNode({open: openOpening, reason, submitting, failed}) : studioStart(previewOpening,openOpening);'],
  ['const total = session.integrity.差异总数 ||', [
    "if (previewOpening && session.integrity.code === '记录.缺失' && id === 0 && !recordOf(messages()[0])) {",
    '        attachFloor(id, studioStart(previewOpening,openOpening,true));',
    '        applyProseAppearance(getAppearance?.() ?? activeAppearance);',
    '        return;',
    '      }',
    '      const total = session.integrity.差异总数 ||',
  ].join('\n')],
  [['if (!keeperSettings().每楼记录) {','      applyProseAppearance(resolved);','      return;','    }'].join('\n'),
   "const showLog = keeperSettings().每楼记录;\n    const floors = messages();\n    const latest = floors.findLast(m => m.role === 'assistant')?.message_id;"],
  ['let before = null;\n    for (const message of messages()) {','let before = null;\n    for (const message of floors) {'],
  ['const line = floorOf(before, record.本局, record, verbose);',[
    'const previous = before;',
    '        before = record.本局;',
    '        if (!retrieveDisplayedMessage(id)?.length) continue;',
    '        const shot = studioFloor(before,{latest:id===latest,',
    "          failed:Boolean(record.失败?.length || (record.记账?.状态 && record.记账.状态!=='成功'))});",
    '        if (!showLog) {if (shot) attachFloor(id,shot);continue;}',
    '        const line = floorOf(previous, record.本局, record, verbose);',
  ].join('\n')],
  ['}));\n        before = record.本局;', '}));\n        if (shot) attachFloor(id,shot);'],
]);
await patch('adapter/runtime.mjs',"import {photoPlan,photoRecord} from './photo-floor.mjs';",[
  ['const status = createStatusView({session,',[
    'function studioPreview(message) {',
    '  const pid = photoPlan(message,bundle.planOpenings);',
    '  if (!pid) return null;',
    '  try {',
    '    const initial=seal(protocol,{...bundle.opening,方案:pid});',
    '    const result=applyCommands(protocol,initial,bundle.planOpenings[pid].开场命令);',
    '    return result.失败.length ? null : result.state;',
    "  } catch {return null;}",
    '}',
    'const status = createStatusView({session,previewOpening:()=>studioPreview(messages()[0]),',
  ].join('\n')],
  ['    panelNode, checkpointDialogNode, rollbackDialogNode,','    createStatusView, installStyle, studioPreview, photoPlan, photoRecord, panelNode, checkpointDialogNode, rollbackDialogNode,'],
]);
await patch('adapter/opening.mjs',"import {photoPlan} from './photo-floor.mjs';",[
  ["let initialNotice = '';","let initialNotice = '';\n    const matchedPlan=photoPlan(first,openingSpec?.planOpenings);\n    if (matchedPlan) draft.setPlan(matchedPlan);"],
]);
// 界面更新保持存档格式和状态计算不变，允许同一世界书的旧程序记录重放。
const compatible=['a22ce8b43352139381d0e1ae08878343ff34d5ce9583f9c0010b036cb2888c0d','a7381a6f35a8cc0e28549acb87fab496d02c9f13407145d22ca7cc090f3da04a','dc451b4dcec05f6dd945b11b2e1b96ab7efe94bd2eaf00687af36f841460c5a3'];
const result = await packCard({projectDir,faceFile,repo,adapterDir,outputDir:work,compatible});
const card = JSON.parse(await read(result.cardFile));
assert.equal(card.data.extensions.world,'');
assert.equal(card.data.alternate_greetings.length,11);
assert.equal(card.data.extensions.tavern_helper.scripts.length,1);
assert.equal(card.data.character_book,undefined);
assert.ok(!JSON.stringify(card).includes('TavernDB-'));
const bundle = JSON.parse(await read(result.bundleFile));
assert.equal(Object.keys(bundle.planOpenings).length,12);
assert.ok(JSON.stringify(bundle.themes).includes('studio-silver'));
const cover = await fs.readFile(path.join(sourceDir,'avatar.png'));
function uint(n) {const a=Buffer.alloc(4);a.writeUInt32BE(n);return a;}
function entry(key,value) {
  const buf=Buffer.from('tEXt'+key+'\0'+Buffer.from(JSON.stringify(value)).toString('base64'));
  return Buffer.concat([uint(buf.length-4),buf,uint(crc32(buf))]);
}
function blocks(buf) {
  assert.equal(buf.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  const out=[];
  for (let p=8;p<buf.length;) {
    const len=buf.readUInt32BE(p),end=p+8+len;
    assert.equal(crc32(buf.subarray(p+4,end)),buf.readUInt32BE(end));
    const type=buf.toString('ascii',p+4,p+8);
    const data=buf.subarray(p+8,end);
    const key=['tEXt','iTXt','zTXt'].includes(type) ? data.toString('latin1',0,data.indexOf(0)) : null;
    out.push({type,key,raw:buf.subarray(p,end+4),data});
    p=end+4;
  }
  assert.equal(out.at(-1).type,'IEND');
  return out;
}
const originalBlocks=blocks(cover).filter(b=>!['chara','ccv3'].includes(b.key));
const png=Buffer.concat([cover.subarray(0,8),...originalBlocks.slice(0,-1).map(b=>b.raw),entry('chara',card),entry('ccv3',{...card,spec:'chara_card_v3',spec_version:'3.0'}),originalBlocks.at(-1).raw]);
const checked=blocks(png);
for (const key of ['chara','ccv3']) {
  const tags=checked.filter(b=>b.key===key);
  assert.equal(tags.length,1);
  const raw=tags[0].data;
  const data=JSON.parse(Buffer.from(raw.toString('ascii',raw.indexOf(0)+1),'base64'));
  assert.deepEqual(data.data,card.data);
}
assert.ok(Buffer.concat(checked.filter(b=>b.type==='IDAT').map(b=>b.raw)).equals(Buffer.concat(originalBlocks.filter(b=>b.type==='IDAT').map(b=>b.raw))));
const basename = path.join(release,face.名称);
await write(basename+'.json',await fs.readFile(result.cardFile));
await write(basename+'.png',png);
console.log('成品',basename,'PNG',png.length,'SHA256',createHash('sha256').update(png).digest('hex'));
