// 只供本卡构建时导入。每次重放命令都从同一楼层底本计算，不读取聊天文本。
const stageAt = d => d <= 0 ? '已解除' : d < 16 ? '诱导态' : d < 41 ? '内化态' : d < 71 ? '深化态' : '依赖态';
const levels = ['未开发','初探','半开发','已开发','完全开发'];
const slots = ['口腔','胸部','手部','足部','大腿','私处'];
const counterKeys = [...slots, '后庭'];
const present = state => Object.keys(state.角色 ?? {}).filter(id => id !== '玩家' && state.角色[id]?.在场 === true);
const single = (s,id) => present(s).length === 1 && present(s)[0] === id;
const removeEmpty = (o,k) => { if (o[k] && !Object.keys(o[k]).length) delete o[k]; };
function fillProfile(run, old) {
  run.部位程度 = Object.fromEntries(slots.map(k => {
    const now = levels.indexOf(run.部位程度?.[k]);
    const past = levels.indexOf(old.部位程度?.[k]);
    return [k, levels[Math.max(0, now, past)]];
  }));
  run.部位记录 = {...old.部位记录,...run.部位记录};
  for (const k of Object.keys(run.部位记录)) if (!slots.includes(k)) delete run.部位记录[k];
  removeEmpty(run, '部位记录');
  for (const key of ['累计次数','高潮次数']) run[key] = Math.max(old[key] ?? 0, run[key] ?? 0);
  run.分项次数 = Object.fromEntries(counterKeys.filter(k => run.分项次数?.[k] || old.分项次数?.[k])
    .map(k => [k, Math.max(old.分项次数?.[k] ?? 0, run.分项次数?.[k] ?? 0)]));
  removeEmpty(run, '分项次数');
  if (old.首次记录 && old.首次记录 !== '未发生') run.首次记录 = old.首次记录;
  run.首次记录 ??= '未发生';
  run.最近记录 ??= '未发生';
  run.待办要求 ??= '无';
}

// 每个 applyCommands 批次代表一个楼层，给每位演员各自计数。命令须已通过协议校验。
export function photoFrame(base) {
  const used = new Map(), active = new Set(present(base));
  return (before,next,name,params) => {
    if (name !== '动态事件' && name !== '确认事件' && name !== '写场景') return next;
    if (name !== '写场景' && before.事件?.[params.事件ID]?.状态 === 1) return next;
    const world = next.世界, here = present(next);
    for (const id of here) active.add(id);
    const dyn = name === '动态事件';
    const changes = dyn ? params.变化 : [];
    const isOpening = name === '确认事件' && params.事件ID.startsWith('开场_');
    if (!isOpening) {
      if (before.世界.剧情标记?.开场进度) world.剧情标记.开场进度 = before.世界.剧情标记.开场进度;
      if (before.世界.历史名单) world.历史名单 = [...before.世界.历史名单];
      else delete world.历史名单;
    }
    const moved = before.世界.当前地点?.地标 !== world.当前地点?.地标;
    if (here.length !== 1 || moved || !single(before, here[0])) world.场合 = '公开';
    if (!here.includes(world.焦点)) world.焦点 = here[0] ?? '无';
    for (const [id,run] of Object.entries(next.角色 ?? {})) {
      if (id === '玩家') continue;
      const old = before.角色[id] ?? {};
      const own = changes.filter(v => v.路径.startsWith('角色.'+id+'.'));
      const wrote = key => own.some(v => v.路径 === '角色.' + id + '.' + key);
      const inScene = here.includes(id);
      if (wrote('当前造型')) run.着装 = '出镜';
      if (run.着装 === '便装') delete run.当前造型;
      if (old.当前造型 !== run.当前造型 && !wrote('外貌提示') && !isOpening) delete run.外貌提示;
      if (dyn && !inScene && !active.has(id)) {
        for (const key of ['心声','待办要求']) {
          if (old[key] !== undefined) run[key] = old[key]; else delete run[key];
        }
      }
      let d = isOpening ? run.催眠深度 ?? 0 : old.催眠深度 ?? 0;
      let released = old.催眠阶段 === '已解除';
      const actions = active.has(id) ? own.filter(v => v.路径.endsWith('.触发动作')).map(v => v.值) : [];
      delete run.触发动作; // 只消费当轮明示的动作，避免下一轮重复。
      if (actions.includes('明确解除') && d > 0) {
        d = 0;
        released = true;
        run.待办要求 = '无';
        if (!wrote('印象')) run.印象 = '我记得当时的事。现在想想，为什么我会那样选？';
        if (!wrote('心声')) run.心声 = '我想先理一理刚才发生的事。';
      } else {
        for (const signal of actions) {
          if ((signal === '实际对视' || signal === '先对视再响指') && !d) {
            d = 5;
            released = false;
          }
          if ((signal === '响指' || signal === '先对视再响指') && d) d = Math.max(d,25);
        }
        if (d && !actions.length && active.has(id)) {
          const requested = own.filter(v => v.路径.endsWith('.催眠深度') && v.操作 === '增加')
            .reduce((sum,v) => sum + v.值,0);
          const increment = Math.min(15-(used.get(id) ?? 0),5*Math.floor(requested/5),100-d);
          used.set(id,(used.get(id) ?? 0)+increment);
          d += increment;
        }
      }
      if (!d && !released) {
        for (const key of ['催眠阶段','催眠深度','行为模式','待办要求']) delete run[key];
        continue;
      }
      run.催眠深度 = d;
      run.催眠阶段 = stageAt(d);
      fillProfile(run,old);
      if (!d) run.待办要求 = '无';
      if (d && !world.历史名单?.includes(id)) world.历史名单 = [...(world.历史名单 ?? []),id];
      run.行为模式 = d && inScene && world.场合 === '私下' && run.待办要求 !== '无' ? '服从态' : '日常态';
    }
    return next;
  };
}

export const photoRules = [
 '本卡记录补充。读本轮输入和正文中真正发生的事项，忽略引用、打算、假设与示例。把有持续影响的个人状态变动合并在新情况里，每人独立，按角色组全名写路径，勿使用造型名作为人名。已有开场事实禁止重复计算。',
 '动态变化只写叶子。角色.<姓名>.触发动作 用设定写 实际对视、响指、先对视再响指、明确解除 之一。只有本人和摄影师四目相接才是实际对视。镜头、快门、照片、录像、普通响声均无效。响指须是摄影师对该人打响指。解除须由摄影师亲口明确解除。触发动作由程序结算，不能用减少深度代替解除。当前轮没有触发就省略此项。',
 '只有已生效者的日常互动、主动靠近、为摄影师改动决定才增加催眠深度，每项5，最多15，不为同一行为或触发瞬间重复记分。阶段、模式、开场进度、历史名单由程序维护。即使同时确认一个预设事件，也在新情况里补本轮另外发生的状态变化。',
 '有人介入或没有确认独处时世界.场合记公开，明确无人打扰才记私下。世界.焦点为当前在场对象的完整姓名。待办要求只记摄影师对本人明确提出且未完成的指示，单纯的邀约和独处不算。打断暂存，完成或撤销写无。用第一人称短句维护在场者心声和重要转折后的印象。离场仅更新在场，保留既有记录。',
 '换装同步设定当前造型为造型库ID，着装为出镜，卸装设为便装。外貌提示用逗号分隔的英文外貌与妆造短语。未发生的私人记录不填，各项计数只按本轮实际情况递增，已有首次记录不改。只在正文明确达成时写约定，跟预设的邀请和交付分支不可重复。'
].join('\n');
export function photoFacts(state) {
  const cast = Object.fromEntries(Object.entries(state.角色 ?? {}).filter(([id,r]) => id !== '玩家' && (r.在场 || r.催眠阶段 || r.当前造型)).map(([id,r]) =>
    [id,Object.fromEntries(['在场','当前造型','着装','催眠阶段','催眠深度','行为模式','待办要求','约定','印象','累计次数','首次记录']
      .filter(k => r[k] != null).map(k => [k,r[k]]))]));
  return {焦点:state.世界.焦点 ?? '无',场合:state.世界.场合 ?? '公开',个人记录:cast};
}
