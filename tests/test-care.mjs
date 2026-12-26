// 生活关怀层单测：node tests/test-care.mjs
//
// 这一层要回答的问题只有一个：同一份「照顾人」的能力（健康汇总 / 常用坐标 /
// 管家工具），能不能挂在插件根 ctx 上、让所有会话共享。
// 因此断言分三组：
//   1) 纯函数：名字表、空渲染不注册、每轮重读
//   2) 安装器：用假 systemPrompt 记录调用，验证逐个注册 + 单条失败不连坐 + 释放
//   3) 接线：index.js 真的把关怀层挂在根 ctx 上，且不再有任何 QQ 退回分支
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as CARE from '../lib/care.js';
import * as H from '../lib/health.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(HERE, '..');

// ---------- 1. 名字表 ----------
assert.strictEqual(CARE.CARE_BUTLER.name, 'cura:butler');
assert.strictEqual(CARE.CARE_BUTLER.order, 93);
assert.deepStrictEqual(CARE.CARE_CONTEXTS.map((c) => c.name), ['cura:health', 'cura:places']);
assert.deepStrictEqual(CARE.CARE_CONTEXTS.map((c) => c.order), [94, 94]);
// QQ 时代的分支（careMode / LEGACY_NAMES）已经整个移除
assert.strictEqual(CARE.careMode, undefined, '不再有 QQ 模式判定');
assert.strictEqual(CARE.LEGACY_NAMES, undefined, '不再有 qq-bot:* 旧名字表');

// ---------- 2. safeRender：渲染器抛错不能带崩整轮 ----------
assert.strictEqual(CARE.safeRender(() => 'x'), 'x');
assert.strictEqual(CARE.safeRender(() => ''), '');
assert.strictEqual(CARE.safeRender(() => null), '');
assert.strictEqual(CARE.safeRender(() => undefined), '');
assert.strictEqual(CARE.safeRender(() => 42), '42', '非字符串要转成字符串');
assert.strictEqual(CARE.safeRender(() => { throw new Error('boom'); }), '', '抛错降级为空串');
assert.strictEqual(CARE.safeRender(null), '', '非函数返回空串');
assert.strictEqual(CARE.safeRender('str'), '', '字符串不是渲染器');

// ---------- 3. careSection：空文本不注册 ----------
assert.strictEqual(CARE.careSection(''), null, '空串不注册 section');
assert.strictEqual(CARE.careSection('   '), null, '纯空白不注册 section');
assert.strictEqual(CARE.careSection(null), null);
const sec = CARE.careSection('去点咖啡吧');
assert.deepStrictEqual(sec, { kind: 'section', name: 'cura:butler', order: 93, text: '去点咖啡吧' });
// 函数版本每轮重读：配置改了下一轮就生效（不用重启会话）
let dynamic = '第一版';
const fnSec = CARE.careSection(() => dynamic);
dynamic = '第二版';
assert.strictEqual(fnSec.text(), '第二版', '函数版 section 每轮重读');
assert.strictEqual(fnSec.name, 'cura:butler');
// 函数版抛错也降级
assert.strictEqual(CARE.careSection(() => { throw new Error('x'); }).text(), '');

// ---------- 4. careContexts：没有渲染器就跳过 ----------
assert.deepStrictEqual(CARE.careContexts({}), [], '没有渲染器时什么都不注册');
assert.deepStrictEqual(CARE.careContexts({ health: () => 'h' }).map((c) => c.name), ['cura:health']);
assert.deepStrictEqual(
  CARE.careContexts({ health: () => 'h', places: () => 'p' }).map((c) => c.name),
  ['cura:health', 'cura:places'],
  '顺序稳定',
);
// context 的 text 必须是函数（每轮重读），不能是快照字符串
const ctxs = CARE.careContexts({ health: () => 'h' });
assert.strictEqual(typeof ctxs[0].text, 'function', '动态 context 必须用函数');
assert.strictEqual(ctxs[0].text(), 'h');
assert.strictEqual(ctxs[0].order, 94);

// ---------- 5. carePlan：section 在前、contexts 在后 ----------
const plan = CARE.carePlan({ butler: 'b', health: () => 'h', places: () => 'p' });
assert.deepStrictEqual(plan.map((s) => s.name), ['cura:butler', 'cura:health', 'cura:places']);
assert.deepStrictEqual(plan.map((s) => s.kind), ['section', 'context', 'context']);
// 没有 butler 文本 → 只有两个 context
assert.deepStrictEqual(CARE.carePlan({ health: () => 'h', places: () => 'p' }).map((s) => s.name), ['cura:health', 'cura:places']);
// 全空 → 空计划（不注册空条目）
assert.deepStrictEqual(CARE.carePlan({}), []);

// ---------- 6. installCareLayer：用假 systemPrompt 验接线 ----------
function fakePrompt(opts = {}) {
  const calls = [];
  return {
    calls,
    section(arg) { calls.push({ type: 'section', arg }); if (opts.failOn?.includes(arg.name)) throw new Error('dup'); return () => calls.push({ type: 'dispose', name: arg.name }); },
    context(arg) { calls.push({ type: 'context', arg }); if (opts.failOn?.includes(arg.name)) throw new Error('dup'); return () => calls.push({ type: 'dispose', name: arg.name }); },
  };
}
const fake = fakePrompt();
const result = CARE.installCareLayer(fake, { butler: '去点咖啡', health: () => '近 7 天', places: () => '常用坐标' });
assert.deepStrictEqual(result.installed, ['cura:butler', 'cura:health', 'cura:places']);
assert.strictEqual(result.failed.length, 0);
assert.strictEqual(typeof result.disposers.length, 'number');
assert.strictEqual(result.disposers.length, 3);
assert.deepStrictEqual(fake.calls.map((c) => c.type), ['section', 'context', 'context'], 'section 先注册');
assert.deepStrictEqual(fake.calls.map((c) => c.arg.name), ['cura:butler', 'cura:health', 'cura:places']);
assert.strictEqual(fake.calls[0].arg.order, 93);
assert.strictEqual(fake.calls[1].arg.order, 94);
assert.strictEqual(fake.calls[1].arg.text(), '近 7 天', '渲染器要真的被接上');
assert.strictEqual(fake.calls[2].arg.text(), '常用坐标');

// 插值必须关掉：这些文本里有用户自己写的地名/备注/规则，只要出现 {{x}} 形式，
// 宿主 renderContextSections 就会抛 unknown prompt variable，整轮 pre-step 挂掉。
assert.deepStrictEqual(
  fake.calls.map((c) => c.arg.interpolate),
  [false, false, false],
  '每条关怀注入都必须显式 interpolate:false（防用户文本里的 {{}} 打崩 pre-step）',
);

// 单条失败不连坐：健康条目重名，其余两个仍要装上
const logs = [];
const partial = fakePrompt({ failOn: ['cura:health'] });
const r2 = CARE.installCareLayer(partial, { butler: 'b', health: () => 'h', places: () => 'p', log: (m, ...a) => logs.push(m + ' ' + a.join(' ')) });
assert.deepStrictEqual(r2.installed, ['cura:butler', 'cura:places'], '一条失败其余照装');
assert.deepStrictEqual(r2.failed, ['cura:health']);
assert.strictEqual(r2.disposers.length, 2, '只收成功项的释放器');
assert.strictEqual(logs.length, 1);
assert.ok(logs[0].includes('cura:health'), '失败要有日志可查');

// 没有 systemPrompt 服务：安静返回空结果，不抛
const empty = CARE.installCareLayer(null, { butler: 'b', health: () => 'h' });
assert.deepStrictEqual(empty.installed, []);
assert.deepStrictEqual(empty.disposers, []);

// ---------- 7. disposeCare：幂等 + 单项抛错不阻断 ----------
let disposed = 0;
const order = [];
const res = { disposers: [() => { disposed++; order.push('a'); }, () => { throw new Error('bad'); }, () => { disposed++; order.push('c'); }] };
CARE.disposeCare(res);
assert.strictEqual(disposed, 2, '抛错的释放器不影响其余');
assert.deepStrictEqual(order, ['a', 'c']);
CARE.disposeCare(res);
assert.strictEqual(disposed, 4, '二次释放不报错（幂等调用）');
assert.doesNotThrow(() => CARE.disposeCare(null));
assert.doesNotThrow(() => CARE.disposeCare({ disposers: 'x' }));

// dispose 时真的把注册撤掉了（模拟宿主：disposer 从表里删名）
function livePrompt() {
  const table = new Map();
  return {
    table,
    section(arg) { if (table.has(arg.name)) throw new Error('dup'); table.set(arg.name, arg); return () => table.delete(arg.name); },
    context(arg) { if (table.has(arg.name)) throw new Error('dup'); table.set(arg.name, arg); return () => table.delete(arg.name); },
  };
}
const live = livePrompt();
const liveRes = CARE.installCareLayer(live, { butler: () => 'b', health: () => 'h', places: () => 'p' });
assert.strictEqual(live.table.size, 3);
CARE.disposeCare(liveRes);
assert.strictEqual(live.table.size, 0, '释放后条目应清空');
// 释放后能重新装（宿主热重载场景）
assert.doesNotThrow(() => CARE.installCareLayer(live, { butler: 'b', health: () => 'h', places: () => 'p' }));

// ---------- 8. 接线：index.js 真的把关怀层挂在根 ctx 上，且没有 QQ 分支 ----------
const indexSrc = fs.readFileSync(path.resolve(root, 'lib', 'index.js'), 'utf8');
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const bare = stripComments(indexSrc);
assert.ok(/CARE\.installCareLayer\(\s*systemPromptService/.test(bare), '关怀层必须挂到根 ctx 的 systemPrompt（全局）');
assert.ok(/if \(systemPromptService\)/.test(bare), '全局挂载以 systemPrompt 服务存在为条件');
assert.ok(!/careMode/.test(bare), '不再有 careMode / QQ 退回分支');
assert.ok(!/LEGACY_NAMES/.test(bare), '不再引用 qq-bot:* 旧名字');
assert.ok(!/qq-bot:|onebot|resolveOnebotAgent|targetUser|styleFiles|replyRules|corpusDir/.test(bare), 'QQ 伴生层的字段/名字/认领必须清干净');
assert.ok(!/name:\s*'cura:health'/.test(bare), '名字应由 care.js 统一给出，不在 index.js 里手写');

// 全局挂载失败要有日志，不能说"挂好了"却什么都没挂
assert.ok(/未挂上任何条目|未挂载/.test(bare), '缺服务或全部失败时要有显式警告');

// 释放要接进卸载路径，否则热禁用插件后注入还在
assert.ok(/CARE\.disposeCare\(careInstall\)/.test(bare), '卸载时要释放关怀层');

// 每个 mountButler 调用点都必须显式传目标数组：漏传会让 fiber 没人持有，卸载时放飞不掉。
// QQ 会话级挂载点已移除，只剩全局一处。
{
  const all = [...bare.matchAll(/mountButler\(([^)]*)\)/g)].map((m) => m[1]);
  const defs = all.filter((a) => /^\s*scope\s*,\s*label\s*,\s*fibers\s*$/.test(a));
  const calls = all.filter((a) => !defs.includes(a));
  assert.strictEqual(defs.length, 1, '应有一个函数定义');
  assert.strictEqual(calls.length, 1, `应只剩全局一个挂载点，实际 ${calls.length}`);
  for (const args of calls) {
    const parts = args.split(',').map((s) => s.trim()).filter(Boolean);
    assert.strictEqual(parts.length, 3, `mountButler 应传三参（scope, label, fibers），实际: ${args}`);
    assert.ok(/fibers$/i.test(parts[2]), `第三个参数必须是要收的 fiber 数组，实际: ${parts[2]}`);
  }
}

// index.js 不应该再直接注册 systemPrompt section/context（全部经 care.js）
{
  const direct = [...bare.matchAll(/\.systemPrompt\.(?:section|context)\(/g)];
  assert.strictEqual(direct.length, 0, `index.js 不应再直接注册提示词条目，实际 ${direct.length} 处`);
}

// ---------- 9. 关怀层在 DSH 工具里的接线：health_log / health_profile 走 curaCare ----------
assert.ok(/name:\s*'health_log'/.test(bare), 'health_log 工具在');
assert.ok(/name:\s*'health_profile'/.test(bare), 'health_profile 工具在');
assert.ok(/name:\s*'say_aloud'/.test(bare) && /name:\s*'voice_chat'/.test(bare), 'DSH 内语音工具在');
assert.ok(!/'curaRules'/.test(bare), '不再访问旧服务名 curaRules');
assert.ok(/get\?\.\('curaCare'\)/.test(bare), '数据写入经 curaCare 服务');
for (const field of ['flow:', 'symptoms:', 'periodStarted:']) {
  assert.ok(bare.includes(field), `health_log 工具应声明 ${field}`);
}
assert.ok(/recordPeriodStart/.test(bare), 'health_log 的 periodStarted 走 saveCycle({recordPeriodStart})');

// ---------- 10. 每日关怀：先问再做（consent）+ 关注挡位（level）----------
// health.js 是纯函数层：默认「还没问过 + 轻触」，未同意时绝不渲染任何健康/周期数据，
// 只有 on 才给数据和对应挡位的【每日关怀】指示。
assert.deepStrictEqual(H.defaultCare(), { consent: 'unset', level: 'light' }, '每日关怀默认：未询问 + 轻触');
assert.deepStrictEqual(H.defaultHealth().care, { consent: 'unset', level: 'light' }, 'defaultHealth 带 care 默认值');
assert.deepStrictEqual(H.normalizeCare(undefined), { consent: 'unset', level: 'light' }, '缺省归一');
assert.deepStrictEqual(H.normalizeCare({ consent: 'what', level: 'max' }), { consent: 'unset', level: 'light' }, '非法值回落到安全默认');
assert.deepStrictEqual(H.normalizeCare({ consent: 'on', level: 'attentive' }), { consent: 'on', level: 'attentive' }, '合法值保留');
assert.deepStrictEqual(H.CARE_CONSENTS, ['unset', 'on', 'off']);
assert.deepStrictEqual(H.CARE_LEVELS, ['light', 'daily', 'attentive']);

const unsetText = H.renderCareDirective({ consent: 'unset' });
assert.ok(unsetText.includes('还没问过') && unsetText.includes('care_prefs'), 'unset：只给「合适时问一次 + 用 care_prefs 存回答」的指示');
assert.ok(unsetText.includes('不要读取') && unsetText.includes('不要调用 health_log'), 'unset：表态前不读数据也不记');
assert.ok(!unsetText.includes('周期第') && !unsetText.includes('健康关注'), 'unset：不带任何健康/周期数据');
assert.strictEqual(H.renderCareDirective({ consent: 'off', level: 'attentive' }), '', 'off：什么都不注入（最高挡位也不越权）');
assert.strictEqual(H.renderCareDirective({ consent: 'off' }), '', 'off：空串');

const lightText = H.renderCareDirective({ consent: 'on', level: 'light' });
assert.ok(lightText.includes('轻触') && lightText.includes('不要主动发问'), 'light：仅被动接话，不主动问');
assert.ok(!lightText.includes('每天大致') && !lightText.includes('早晚各'), 'light：不含更高挡位的频率');

const dailyEmpty = H.renderCareDirective({ consent: 'on', level: 'daily' }, { todayLogged: false });
const dailyDone = H.renderCareDirective({ consent: 'on', level: 'daily' }, { todayLogged: true });
assert.ok(dailyEmpty.includes('日常') && dailyEmpty.includes('每天大致') && dailyEmpty.includes('今天还没有记录'), 'daily：每天一次，未记录时轻提一句');
assert.ok(dailyDone.includes('今天已经有记录') && !dailyDone.includes('今天还没有记录'), 'daily：今天记过了就不再催打卡');

const attText = H.renderCareDirective({ consent: 'on', level: 'attentive' }, { todayLogged: true });
assert.ok(attText.includes('上心') && attText.includes('早晚各') && attText.includes('追问'), 'attentive：早晚各一次 + 追问昨天不适');
assert.ok(attText.includes('熬夜'), 'attentive：顺带提醒吃饭休息别熬夜');

// ---- 健康日志与周期关怀分离：没开周期时不提经期/周期；开了才提 ----
const unsetNeutral = H.renderCareDirective({ consent: 'unset' });
assert.ok(!/经期|周期|痛经|经量/.test(unsetNeutral), '未询问时的问法不预设经期/性别');
const dailyNoCycle = H.renderCareDirective({ consent: 'on', level: 'daily' }, { todayLogged: false });
assert.ok(!/经期|周期|痛经|经量/.test(dailyNoCycle), '未开周期关怀：日常档不出现经期/周期字样');
assert.ok(dailyNoCycle.includes('心情') && dailyNoCycle.includes('不舒服'), '未开周期关怀：仍关心心情与身体不适');
const dailyCycle = H.renderCareDirective({ consent: 'on', level: 'daily' }, { todayLogged: false, cycleEnabled: true });
assert.ok(dailyCycle.includes('经期'), '开了周期关怀：日常档才提经期');
const attNoCycle = H.renderCareDirective({ consent: 'on', level: 'attentive' }, { todayLogged: false });
assert.ok(!/经期|周期|痛经|经量/.test(attNoCycle), '未开周期关怀：上心档不出现经期/周期字样');
assert.ok(attNoCycle.includes('失眠') && attNoCycle.includes('熬夜'), '未开周期关怀：仍有一日不适追问与熬夜提醒');
const attCycle = H.renderCareDirective({ consent: 'on', level: 'attentive' }, { todayLogged: false, cycleEnabled: true });
assert.ok(attCycle.includes('经期') && attCycle.includes('周期'), '开了周期关怀：上心档才提经期/周期');

// 接线：renderHealth 必须先看 care.consent，unset/off 走 renderCareDirective 直接返回；
// 只有 on 才继续读 logs / cycle。care_prefs 工具要注册并转发到 saveCare。
assert.ok(/name:\s*'care_prefs'/.test(bare), 'care_prefs 工具已注册');
assert.ok(/svc\.saveCare\(/.test(bare), 'care_prefs 走 curaCare.saveCare');
assert.ok(/const care = H\.normalizeCare\(data\?\.care\)/.test(bare), 'renderHealth 先取归一后的 care');
assert.ok(/if \(care\.consent !== 'on'\) return H\.renderCareDirective\(care\)/.test(bare), '未同意（unset/off）时不注入任何健康/周期数据');
assert.ok(/H\.renderCareDirective\(care, \{ todayLogged, cycleEnabled: data\.cycle\?\.enabled === true \}\)/.test(bare), '同意后按挡位附【每日关怀】指示（带 todayLogged 与周期开关）');
assert.ok(/DSH 工具已注册: say_aloud \/ voice_chat \/ health_log \/ health_profile \/ care_prefs/.test(bare), '启动日志列出 care_prefs');

console.log('all care layer tests passed ✓');
process.exitCode = 0;
