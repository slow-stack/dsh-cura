// 生活关怀数据面（rules-remote.js，服务名 curaCare）服务测试：stub cordis ctx，直测全方法。
// 环境里没有 @deepseek-ai/dsh-typert-protocol → 走降级基类（方法面相同）。
// node tests/test-remote.mjs
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import svcModule from '../lib/rules-remote.js';
import * as svcNamed from '../lib/rules-remote.js';
import * as TR from '../lib/travel.js';

const Service = svcModule.default ?? svcModule.CuraCareService ?? svcModule;
assert.ok(typeof Service === 'function', '默认导出服务类');
assert.strictEqual(svcNamed.NAMESPACE, 'curaCare', 'Typert 命名空间是 curaCare');
assert.deepStrictEqual(svcNamed.inject, [], '数据面不再依赖 agents/llm/configEditor');

// 临时 json 一律落在系统临时目录：测试文件本身是被 git 追踪的，不能往仓库里写
const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cura-remote-'));
// 本地自然日（与 rules-remote 的 localToday 同口径）：测试不能写死某一天，
// 否则到了第二天「今天就是月经期第 1 天」会变成第 2 天（CI 已经抓到过一次）。
const TODAY = (() => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; })();

const effects = [];
const ctx = {
  reflect: { provide() {} },
  effect(fn, name) { const out = fn(); if (typeof out === 'function') effects.push(out); },
  logger: () => ({ info() {}, warn() {}, error() {} }),
};

// ---------- 构造：不再有学习定时器 / 规则 CRUD / 语音配置方法 ----------
{
  const before = effects.length;
  const svcIdle = new Service(ctx, {});
  assert.strictEqual(effects.length, before, '构造不登记任何定时器 effect（学习引擎已移除）');
  const methods = Object.getOwnPropertyNames(Service.prototype).filter((k) => k !== 'constructor');
  assert.deepStrictEqual(methods, [
    'getHealth', 'saveHealthProfile', 'saveHealthConfig', 'saveCare', 'saveCycle', 'addHealthLog', 'deleteHealthLog',
    'getTravel', 'saveTravel', 'testTravel', 'locateTravel', 'aroundTravel', 'savePlace', 'deletePlace',
    'getLuckin', 'saveLuckin', 'testLuckin',
  ], '服务方法面只剩健康 / 出行 / 瑞幸三块');
  for (const gone of ['getRules', 'addRule', 'learnNow', 'getVoiceConfig', 'saveVoiceConfig', 'getVoiceInfo', 'ttsTest']) {
    assert.strictEqual(typeof svcIdle[gone], 'undefined', `QQ/规则时代的方法 ${gone} 应已移除`);
  }
  // 默认文件都落在包根，不能是作者机器的盘符（发版后别人装上才有意义）
  const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const hs0 = await svcIdle.getHealth();
  assert.strictEqual(hs0.file, path.join(PKG_ROOT, 'health.json'), '默认 healthFile 落在包根');
  const tr0 = await svcIdle.getTravel();
  assert.strictEqual(tr0.file, path.join(PKG_ROOT, 'travel.json'), '默认 travelFile 落在包根');
  const lk0 = await svcIdle.getLuckin();
  assert.strictEqual(lk0.file, path.join(PKG_ROOT, 'luckin.json'), '默认 luckinFile 落在包根');
}

// ---------- 面板 descriptor 与宿主方法面对齐（client 与 rules-remote 两侧各持一份，失配面板就空） ----------
{
  const clientSrc = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'lib', 'client.js'), 'utf8');
  assert.ok(clientSrc.includes('var REMOTE_NS = "' + svcNamed.NAMESPACE + '";'), 'client REMOTE_NS 必须等于宿主 NAMESPACE');
// 健康日志页与周期关怀解耦：健康页不再有经量/症状输入与「月经今天来了」按钮，经期只留在周期页
assert.ok(!clientSrc.includes('savePeriodToday'), '健康日志页不再有一键经期按钮的处理器（已挪回周期页）');
assert.ok(!clientSrc.includes('toggleFormSymptom'), '健康日志页不再有经期症状多选');
assert.ok(!/var blankForm = \{[^}]*flow:/.test(clientSrc), '健康日志表单不预设经量字段');
assert.ok(clientSrc.includes('var isCycleLog = function'), '健康日志历史按周期记录过滤');
assert.ok(clientSrc.includes('cycleLogsHint'), '健康日志页提示周期打卡去哪里看');
assert.ok(!clientSrc.includes('todayEntry.flow != null'), '今日摘要不再显示经量（属周期页）');
  const block = clientSrc.slice(clientSrc.indexOf('var CURA_DESCRIPTORS = ['), clientSrc.indexOf('];', clientSrc.indexOf('var CURA_DESCRIPTORS = [')));
  const described = [...block.matchAll(/curaMethod\("([A-Za-z0-9]+)"/g)].map((m) => m[1]);
  const actual = Object.getOwnPropertyNames(Service.prototype).filter((k) => k !== 'constructor');
  assert.deepStrictEqual(described.slice().sort(), actual.slice().sort(), '客户端描述的每个方法宿主都实现了，反之亦然');
}

// ---------- 健康数据面：日志 CRUD / 目标 / 周期 ----------
const HEALTH_FILE = path.join(TMP_DIR, 'test-health.json');
try { fs.unlinkSync(HEALTH_FILE); } catch { /* ignore */ }
const ctxH = {
  reflect: { provide() {} },
  effect(fn) { const out = fn(); if (typeof out === 'function') effects.push(out); },
  logger: () => ({ info() {}, warn() {}, error() {} }),
  configEditor: { entries: () => [] },
};
const svcH = new Service(ctxH, { healthFile: HEALTH_FILE });

let hs = await svcH.getHealth();
assert.strictEqual(hs.logs.length, 0, '初始日志空');
assert.strictEqual(hs.cycle.enabled, false, '周期默认关');
assert.strictEqual(hs.cycle.today, null, '未启用周期 → today null');
assert.deepStrictEqual(hs.care, { consent: 'unset', level: 'light' }, '每日关怀默认：还没问过、挡位轻触');

hs = await svcH.addHealthLog({ sleepHours: 6.5, sleepQuality: 3, mood: 4, exercise: '跑步30分钟', notes: '有点累' });
assert.strictEqual(hs.logs.length, 1, '日志入库');
assert.strictEqual(hs.summary.total, 1, '汇总计入');
assert.strictEqual(hs.summary.exerciseCount, 1, '运动计数');
assert.ok(fs.existsSync(HEALTH_FILE), 'health.json 落盘');

await assert.rejects(svcH.addHealthLog({ sleepHours: 99 }), /sleepHours/, '睡眠越界拒绝');
await assert.rejects(svcH.addHealthLog({}), /至少要有一个字段/, '空日志拒绝');

hs = await svcH.saveHealthConfig({ habits: { sleepTarget: 8, exerciseWeekly: 4, focusNote: '少喝咖啡' } });
assert.strictEqual(hs.habits.sleepTarget, 8, '目标写入');
assert.strictEqual(hs.habits.focusNote, '少喝咖啡', '关注备注写入');
await assert.rejects(svcH.saveHealthConfig({ habits: { sleepTarget: 99 } }), /sleepTarget/, '目标越界拒绝');

// ---- 每日关怀：同意开关 + 关注挡位 ----
// 默认 unset（没问过）→ 面板/agent 才能决定问不问；挡位只认 light/daily/attentive。
hs = await svcH.saveCare({ consent: 'on' });
assert.strictEqual(hs.care.consent, 'on', '同意后 consent=on');
assert.strictEqual(hs.care.level, 'light', '同意时挡位默认 light');
assert.strictEqual(hs.care.consent, 'on', '挡位调整不丢开关');
hs = await svcH.saveCare({ level: 'daily' });
assert.strictEqual(hs.care.level, 'daily', '挡位可调到日常');
assert.strictEqual(hs.care.consent, 'on', '改挡位不关开关');
hs = await svcH.saveCare({ level: 'attentive' });
assert.strictEqual(hs.care.level, 'attentive', '挡位可调到上心');
await assert.rejects(svcH.saveCare({ consent: 'maybe' }), /consent/, '非法 consent 拒绝');
await assert.rejects(svcH.saveCare({ level: 'extreme' }), /level/, '非法 level 拒绝');
hs = await svcH.getHealth();
assert.deepStrictEqual(hs.care, { consent: 'on', level: 'attentive' }, '被拒绝的写入不改变已保存的开关与挡位');
{
  const raw = JSON.parse(fs.readFileSync(HEALTH_FILE, 'utf8'));
  assert.deepStrictEqual(raw.care, { consent: 'on', level: 'attentive' }, 'care 落盘到 health.json');
  const again = new Service(ctxH, { healthFile: HEALTH_FILE });
  assert.deepStrictEqual((await again.getHealth()).care, { consent: 'on', level: 'attentive' }, '重新加载后 care 持久化');
}
hs = await svcH.saveCare({ consent: 'off' });
assert.deepStrictEqual(hs.care, { consent: 'off', level: 'attentive' }, '可随时关闭（挡位保留）');
hs = await svcH.saveCare({ consent: 'on' });
assert.strictEqual(hs.care.consent, 'on', '可再次开启');

hs = await svcH.saveHealthProfile({ heightCm: 168, birthYear: 1998, sex: 'female' });
assert.strictEqual(hs.profile.heightCm, 168, '基础资料写入');
assert.strictEqual(hs.profile.sex, 'female', '性别写入');
await assert.rejects(svcH.saveHealthProfile({ heightCm: 99 }), /heightCm/, '身高越界拒绝');
await assert.rejects(svcH.saveHealthProfile({ sex: 'other' }), /sex/, '性别枚举拒绝');
hs = await svcH.saveHealthProfile({ heightCm: null });
assert.strictEqual(hs.profile.heightCm, null, '身高可清除');
hs = await svcH.saveHealthProfile({ heightCm: 168 });
assert.ok(hs.tiles.find((t) => t.key === 'weight').bmi !== undefined, '瓷砖字段存在');

hs = await svcH.saveCycle({ enabled: true, lastStart: '2026-11-01', cycleLength: 28, periodLength: 5 });
assert.strictEqual(hs.cycle.enabled, true, '周期开启');
assert.ok(hs.cycle.today && hs.cycle.today.phaseName, 'today 已计算');
await assert.rejects(svcH.saveCycle({ lastStart: '2026-13-99' }), /lastStart/, '非法日期拒绝');

// ---- 记一笔：经量 flow(0-4) 与症状 symptoms 随日志入库，不再只有周期页能记 ----
hs = await svcH.addHealthLog({ date: TODAY, flow: 3, symptoms: ['痛经', '疲劳'], notes: '第一天' });
assert.strictEqual(hs.logs.length, 2, '带经量症状的日志入库');
const periodLog = hs.logs[hs.logs.length - 1];
assert.strictEqual(periodLog.flow, 3, '经量原样落库');
assert.deepStrictEqual(periodLog.symptoms, ['痛经', '疲劳'], '症状数组原样落库');
await assert.rejects(svcH.addHealthLog({ flow: 9 }), /flow/, '经量越界拒绝');
await assert.rejects(svcH.addHealthLog({ symptoms: ['x'.repeat(30)] }), /symptoms|症状|单项|长度/, '症状单项过长拒绝');

// ---- 经期第一天：recordPeriodStart 只给日期也能把末次月经推到当天并进历史 ----
hs = await svcH.saveCycle({ recordPeriodStart: TODAY });
assert.strictEqual(hs.cycle.config.lastStart, TODAY, 'recordPeriodStart 更新末次月经第一天');
assert.deepStrictEqual(hs.cycle.config.periods, [TODAY], 'recordPeriodStart 写入历史');
assert.ok(hs.cycle.today && hs.cycle.today.phase === 'menstrual' && hs.cycle.today.cycleDay === 1, '当天就是月经期第 1 天');
// 重复记录同一天不重复进 periods 也不该报错（用户手滑连点两下）
hs = await svcH.saveCycle({ recordPeriodStart: TODAY });
assert.strictEqual(hs.cycle.config.periods.filter((d) => d === TODAY).length, 1, '同一天重复记录只留一条');
// 历史只保留最近 24 条
for (let i = 0; i < 30; i++) hs = await svcH.saveCycle({ recordPeriodStart: '2025-01-' + String((i % 28) + 1).padStart(2, '0') });
assert.ok(hs.cycle.config.periods.length <= 24, 'periods 最多保留 24 条');
await assert.rejects(svcH.saveCycle({ recordPeriodStart: '2026-02-30' }), /recordPeriodStart/, '非法日期拒绝');
await assert.rejects(svcH.saveCycle({ recordPeriodStart: '2099-01-01' }), /recordPeriodStart/, '未来日期拒绝');

hs = await svcH.saveCycle({ enabled: false });
assert.strictEqual(hs.cycle.enabled, false, '周期停用');
assert.strictEqual(hs.cycle.today, null);

const beforeDelete = hs.logs.length;
assert.strictEqual(beforeDelete, 2, '两条日志（睡眠 + 经期）都在');
for (const l of hs.logs.slice()) hs = await svcH.deleteHealthLog(l.id);
assert.strictEqual(hs.logs.length, 0, '日志删除');
await assert.rejects(svcH.deleteHealthLog('nope'), /日志不存在/, '删不存在日志 404 语义');

// ---------- 回归：cordis traceable proxy 下必须可用 ----------
// 这是面板四页全空的真凶。cordis（lib/index.js createTraceable）给 Service 套
// traceable Proxy，方法调用时 this 是 proxy 而非实例；#私有 字段的 brand check
// 只认实例，proxy 上一读就抛 Receiver must be an instance of class X。
// 下面用与 cordis 同构的 proxy 复算这条链路，先证明这套装置确实能让 #私有 翻车，
// 再证明本服务在同样装置下全方法可用。

const CORDIS_ORIGINAL = Symbol.for('cordis.original');
const CORDIS_SHADOW = Symbol.for('cordis.shadow');

/** 与 cordis createShadow 等价：把 ctx 覆盖成 shadow 站点，挂在 receiver 外层。 */
function shadowOf(receiver, useSite) {
  return new Proxy(receiver, {
    get(target, prop, r) {
      if (prop === 'ctx') return useSite;
      return Reflect.get(target, prop, r);
    },
    set(target, prop, value, r) {
      if (prop === 'ctx') return false;
      return Reflect.set(target, prop, value, r);
    },
  });
}

/** 与 cordis createTraceable 的 get 分支等价（只取本用例走到的路径）。 */
function traceable(value, useSite) {
  const proxy = new Proxy(value, {
    get(target, prop, receiver) {
      if (prop === CORDIS_ORIGINAL) return target;
      if (typeof prop === 'symbol') return Reflect.get(target, prop, receiver);
      const desc = Reflect.getOwnPropertyDescriptor(target, prop)
        ?? Reflect.getOwnPropertyDescriptor(Object.getPrototypeOf(target), prop);
      if (desc && 'value' in desc && typeof desc.value !== 'function') return desc.value;
      const inner = Reflect.get(target, prop, receiver);
      if (typeof inner === 'function') {
        return new Proxy(inner, {
          apply(fn, thisArg, args) {
            const arg = thisArg === receiver ? shadowOf(receiver, useSite) : thisArg;
            return Reflect.apply(fn, arg, args);
          },
        });
      }
      return inner;
    },
  });
  return proxy;
}

// 装置自检：同一装置必须让 #私有 翻车，否则这个回归测试是假的
class BrandProbe {
  #secret = 42;
  read() { return this.#secret; }
}
const probeSite = { extend: () => probeSite };
const probeReal = new BrandProbe();
assert.strictEqual(probeReal.read(), 42, '对照：直接实例上 #私有 读得通');
const probe = traceable(probeReal, probeSite);
assert.throws(
  () => probe.read(),
  /Receiver must be an instance of class BrandProbe|private/i,
  '自检：同一装置确实能复现 brand check 崩溃',
);

// 真身：同一 proxy 装置下调本服务的每个对外方法
const SITE = { extend: () => SITE };
const svcProxy = traceable(svcH, SITE);

let ph = await svcProxy.getHealth();
assert.ok(Array.isArray(ph.logs) && ph.logs.length === 0, 'proxy 下 getHealth 有数据（上一步已删空）');
assert.strictEqual(typeof ph.file, 'string', 'proxy 下快照字段完整');
ph = await svcProxy.addHealthLog({ sleepHours: 7, mood: 4 });
const proxyLogId = ph.logs[ph.logs.length - 1].id;
assert.strictEqual(ph.logs[ph.logs.length - 1].sleepHours, 7, 'proxy 下 addHealthLog 生效');
ph = await svcProxy.saveCycle({ enabled: true, lastStart: '2026-11-01' });
assert.strictEqual(ph.cycle.enabled, true, 'proxy 下 saveCycle 生效');
ph = await svcProxy.deleteHealthLog(proxyLogId);
assert.ok(!ph.logs.some((l) => l.id === proxyLogId), 'proxy 下 deleteHealthLog 生效');
await assert.rejects(svcProxy.deleteHealthLog('nope'), /日志不存在/, 'proxy 下错误语义照旧');

// 状态必须落在实例本身：原实例与 proxy 读到同一份配置
assert.strictEqual((await svcH.getHealth()).file, (await svcProxy.getHealth()).file, 'proxy 与原实例共用同一份状态');

// ---------- 出行（高德 MCP）：配置落盘 + 真连一次 ----------
const TRAVEL_FILE = path.join(TMP_DIR, 'test-travel-remote.json');
try { fs.unlinkSync(TRAVEL_FILE); } catch { /* ignore */ }
const AMAP_KEY = 'b'.repeat(32);
const svcT = new Service(ctx, { travelFile: TRAVEL_FILE });

let tv = await svcT.getTravel();
assert.strictEqual(tv.enabled, false, '未配置时 enabled=false');
assert.strictEqual(tv.url, '', '未配置时无 url');
assert.strictEqual(tv.serverName, 'amap', 'server 名固定 amap');

tv = await svcT.saveTravel({ input: AMAP_KEY });
assert.strictEqual(tv.enabled, true, '保存后 enabled');
assert.ok(!tv.url.includes(AMAP_KEY), '面板只拿打码地址');
assert.strictEqual(tv.keyTail, 'bbbb', '回末四位');
assert.strictEqual(tv.file, TRAVEL_FILE, '回配置文件路径');
const onDisk = JSON.parse(fs.readFileSync(TRAVEL_FILE, 'utf8'));
assert.ok(onDisk.amap.url.includes(AMAP_KEY), '完整 key 只落本机文件（挂载要用）');
await assert.rejects(svcT.saveTravel({ input: '这不是key' }), /key 应为/, '乱输入拒绝');

// 真连一次：本地假 MCP server（走 service 层，验 argsText 映射与 session 传递）
const { createServer } = await import('node:http');
const fakeMcp = createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    const body = raw ? JSON.parse(raw) : null;
    const reply = (obj) => { res.writeHead(200, { 'content-type': 'application/json', 'mcp-session-id': 's1' }); res.end(JSON.stringify(obj)); };
    if (!body || body.method === undefined) { res.writeHead(202); res.end(); return; }
    if (body.method === 'initialize') return reply({ jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-06-18' } });
    if (body.method === 'notifications/initialized') { res.writeHead(202); res.end(); return; }
    if (body.method === 'tools/list') return reply({ jsonrpc: '2.0', id: body.id, result: { tools: [{ name: 'maps_weather' }, { name: 'maps_geo' }, { name: 'maps_around_search' }] } });
    if (body.method === 'tools/call') {
      const nm = body.params && body.params.name;
      const ag = (body.params && body.params.arguments) || {};
      if (nm === 'maps_geo') {
        return reply({ jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text: JSON.stringify({ results: [{ location: '120.024682,30.293915', province: '浙江省', city: '杭州市', district: '余杭区', level: '兴趣点' }], echoCity: ag.city || '' }) }] } });
      }
      if (nm === 'maps_around_search') {
        return reply({ jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text: JSON.stringify({ pois: [{ id: 'B1', name: '瑞幸咖啡(假店)', address: '某路 1 号', typecode: '050500' }] }) }] } });
      }
      return reply({ jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text: 'ok-from-fake' }] } });
    }
    res.writeHead(400); res.end('{}');
  });
});
await new Promise((resolve) => fakeMcp.listen(0, '127.0.0.1', resolve));
const fakePort = fakeMcp.address().port;
tv = await svcT.saveTravel({ input: 'http://127.0.0.1:' + fakePort + '/mcp?key=' + AMAP_KEY });
assert.strictEqual(tv.enabled, true, '完整 MCP 地址也能存');
const tested = await svcT.testTravel({});
assert.strictEqual(tested.ok, true, 'testTravel 真连成功');
assert.ok(!JSON.stringify(tested).includes(AMAP_KEY), '探针结果里也没有完整 key');
assert.deepStrictEqual(tested.tools, ['maps_weather', 'maps_geo', 'maps_around_search'], '工具列表透传');
assert.strictEqual(typeof tested.sample.argsText, 'string', 'sample 参数线上是字符串');
assert.ok(tested.sample.text.includes('ok-from-fake'), '试调正文透传');
await assert.rejects(svcT.testTravel({ input: 'bad key' }), /key 应为/, '测试时乱输入直接拒绝');

// ---- 常用坐标（服务层）：地名 → 坐标 → 落盘 ----
let ts = await svcT.getTravel();
assert.deepStrictEqual(ts.places, [], '初始没有常用坐标');

const located = await svcT.locateTravel({ input: '杭州师范大学仓前校区', city: '杭州' });
assert.strictEqual(located.ok, true, 'locateTravel 成功');
assert.strictEqual(located.picked.location, '120.024682,30.293915', 'locateTravel 取到坐标');
assert.ok(!JSON.stringify(located).includes(AMAP_KEY), 'locateTravel 结果不带 key');
const emptyLoc = await svcT.locateTravel({ input: '  ' });
assert.strictEqual(emptyLoc.ok, false, '空地名不联网');

const nearSvc = await svcT.aroundTravel({ input: '咖啡', location: '120.024682,30.293915' });
assert.strictEqual(nearSvc.ok, true, 'aroundTravel 成功');
assert.strictEqual(nearSvc.pois[0].name, '瑞幸咖啡(假店)', 'POI 透传');
const nearBadSvc = await svcT.aroundTravel({ input: '咖啡', location: '哪里' });
assert.strictEqual(nearBadSvc.ok, false, 'aroundTravel 坐标非法');

ts = await svcT.savePlace({ name: '学校', address: '余杭塘路', location: '120.024682,30.293915', city: '杭州' });
assert.strictEqual(ts.places.length, 1, '存下一条常用坐标');
assert.strictEqual(ts.places[0].name, '学校', '名字透传');
assert.strictEqual(ts.places[0].city, '杭州', '城市透传');
const placeOnDisk = JSON.parse(fs.readFileSync(TRAVEL_FILE, 'utf8'));
assert.ok(placeOnDisk.places.length === 1, '常用坐标落盘');
assert.ok(placeOnDisk.amap.key === AMAP_KEY || String(placeOnDisk.amap.url).includes(AMAP_KEY), '存坐标不弄丢 key');

// 再存同一条（同 name+location）→ 不重复
ts = await svcT.savePlace({ name: '学校', location: '120.024682,30.293915' });
assert.strictEqual(ts.places.length, 1, '同名同坐标不重复');

await assert.rejects(svcT.savePlace({ name: '坏', location: 'nope' }), /坐标格式/, '非法坐标拒绝');
await assert.rejects(svcT.deletePlace({}), /哪一条/, '删不给 id 拒绝');

// proxy 下也能读到常用坐标
const travProxy2 = traceable(svcT, SITE);
const pv2 = await travProxy2.getTravel();
assert.strictEqual(pv2.places.length, 1, 'proxy 下 getTravel 带常用坐标');

ts = await svcT.deletePlace({ id: '学校|120.024682,30.293915' });
assert.strictEqual(ts.places.length, 0, '删掉常用坐标');
fakeMcp.close();

// proxy 路径（cordis 给服务套 layer）读到同一份状态
const travelProxy = traceable(svcT, SITE);
const pv = await travelProxy.getTravel();
assert.strictEqual(pv.keyTail, 'bbbb', 'proxy 下 getTravel 有数据');

tv = await svcT.saveTravel({ enabled: false });
assert.strictEqual(tv.enabled, false, 'enabled=false 停用');

// ---------- 瑞幸：token 落盘 + 探针不试调 ----------
const LUCKIN_FILE = path.join(TMP_DIR, 'test-luckin-remote.json');
try { fs.unlinkSync(LUCKIN_FILE); } catch { /* ignore */ }
const LK_TOKEN = 'eyJhbGciOiJIUzI1NiJ9.' + 'y'.repeat(40) + '.LUCKIN_MCP_AI';
const svcL = new Service(ctx, { luckinFile: LUCKIN_FILE });

let lv = await svcL.getLuckin();
assert.strictEqual(lv.enabled, false, '未配置时 enabled=false');
assert.strictEqual(lv.tokenTail, '', '未配置时无 token 尾巴');
assert.strictEqual(lv.serverName, 'my-coffee', 'server 名 my-coffee');
assert.strictEqual(lv.url, 'https://gwmcp.lkcoffee.com/order/user/mcp', '端点固定');

lv = await svcL.saveLuckin({ input: LK_TOKEN });
assert.strictEqual(lv.enabled, true, '保存后 enabled');
assert.ok(!JSON.stringify(lv).includes(LK_TOKEN), '面板/返回值里没有完整 token');
assert.strictEqual(lv.tokenTail, LK_TOKEN.slice(-4), '回末四位');
assert.strictEqual(lv.file, LUCKIN_FILE, '回配置文件路径');
assert.ok(typeof lv.daysLeft === 'number' && lv.daysLeft > 25, '给出剩余天数估算');
const lkOnDisk = JSON.parse(fs.readFileSync(LUCKIN_FILE, 'utf8'));
assert.strictEqual(lkOnDisk['my-coffee'].token, LK_TOKEN, '完整 token 只落本机文件');
await assert.rejects(svcL.saveLuckin({ input: 'abc' }), /太短/, '短 token 拒绝');

// 探针：真连一次（假 server），必须带 Authorization 且不能试调工具
const seenLk = [];
const fakeLk = createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    const body = raw ? JSON.parse(raw) : null;
    seenLk.push({ method: body && body.method, auth: req.headers.authorization });
    const reply = (obj) => { res.writeHead(200, { 'content-type': 'application/json', 'mcp-session-id': 's1' }); res.end(JSON.stringify(obj)); };
    if (body && body.method === 'initialize') return reply({ jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-06-18' } });
    if (body && body.method === 'notifications/initialized') { res.writeHead(202); res.end(); return; }
    if (body && body.method === 'tools/list') return reply({ jsonrpc: '2.0', id: body.id, result: { tools: [{ name: 'findShop' }, { name: 'createOrder' }] } });
    res.writeHead(400); res.end('{}');
  });
});
await new Promise((resolve) => fakeLk.listen(0, '127.0.0.1', resolve));
// 真端点写死在 luckin.js，service 的 testLuckin 走固定端点；这里用底层探针确认行为
const lkProbe = await TR.probeMcp('http://127.0.0.1:' + fakeLk.address().port + '/mcp', {
  sample: false,
  headers: { Authorization: 'Bearer ' + LK_TOKEN },
});
assert.strictEqual(lkProbe.ok, true, '瑞幸探针握手成功');
assert.deepStrictEqual(lkProbe.tools, ['findShop', 'createOrder'], '瑞幸工具列表透传');
assert.strictEqual(lkProbe.sample, null, '瑞幸探针不做样调（有会真实下单的）');
assert.ok(seenLk.every((s) => s.auth === 'Bearer ' + LK_TOKEN), '每条请求都带 Authorization');
assert.ok(!seenLk.some((s) => s.method === 'tools/call'), '没有发出 tools/call');
fakeLk.close();
await assert.rejects(svcL.testLuckin({ input: 'abc' }), /太短/, '测试时短 token 直接拒绝');

// 停用：server 消失，token 保留
lv = await svcL.saveLuckin({ enabled: false });
assert.strictEqual(lv.enabled, false, 'enabled=false 停用');
assert.ok(lv.hasToken, '停用后 token 仍在（再启用不用重填）');
const lkProxy = traceable(svcL, SITE);
const plv = await lkProxy.getLuckin();
assert.strictEqual(plv.tokenTail, LK_TOKEN.slice(-4), 'proxy 下 getLuckin 有数据');

// ---------- 清理 ----------
for (const d of effects) d?.();
fs.rmSync(TMP_DIR, { recursive: true, force: true });
console.log('all curaCare remote tests passed ✓');
// 不硬 exit：getVoiceInfo 的探活 socket 可能还在关闭，Windows 上 process.exit()
// 撞上 uv 的 closing 断言会直接 abort（测试全绿却退出码 3221226505）。
process.exitCode = 0;
