// dsh-cura — `curaCare` Typert Remote（root 平面，独立 patch 行）。
//
// 生活关怀数据面：健康日志/周期关怀、出行（高德）、瑞幸（点单）的读写与探针。
// 面板与 agent 工具（health_log / health_profile）都收敛到这一行，单一写方。
// 不再包含：情境规则 CRUD、自动学习、语音来电配置（那些只服务 QQ 伴生层，已移除）。
//
// 结构沿用已验证的 TypertRemoteService 子类 + mark() shim；
// descriptor 全 positional（宿主网关按位置序调用，拒绝解构/默认值/rest）；
// 浏览器侧 lib/client.js 各持一份，须逐字对齐。
//
// 宿主装载：bundle 层 insert 行 `- id: dsh-cura-rules-remote / name: 'dsh-cura/rules-remote'`
// （行 id 与模块路径保留历史名，方便老 profile 平滑覆盖）；机器相关配置走 profile 层同 id 行。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as C from './cycle.js';
import * as H from './health.js';
import * as TR from './travel.js';
import * as LK from './luckin.js';

// 包根：health.json / travel.json / luckin.json 默认都在包根旁边。
// 与 lib/index.js 的 PKG_ROOT 同一推导方式，两边必须一致。
const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Typert Remote 命名空间 = cordis 服务键。 */
export const NAMESPACE = 'curaCare';
/** 本服务不依赖 agent 会话/LLM：无必需注入。 */
export const inject = [];

let protocol = null;
try {
  protocol = await import('@deepseek-ai/dsh-typert-protocol');
} catch { /* 裸 dev checkout：降级为普通服务 */ }

// ---------- 实例状态：WeakMap 外置，绝不用 #私有 ----------
// cordis 给每个 Service 实例套一层 traceable Proxy（lib/index.js 的 createTraceable），
// 方法调用时 this 是 proxy 而不是 new 出来的实例。#私有字段/方法的 brand check
// 只认实例本身，proxy 上一读就抛「Receiver must be an instance of class X」——
// 这正是面板四页全空的根因（getRules 第一行读 this.#config 就炸）。
// 状态放模块级 WeakMap，键经 cordis.original 还原成实例本身；
// 既避开私有字段，也不依赖 proxy 的 set 语义。
const STATE = new WeakMap();
const CORDIS_ORIGINAL = Symbol.for('cordis.original');

/** 取本实例的状态；this 可能是 proxy，先还原成 Service 实例本身。 */
function stateOf(self) {
  const owner = self?.[CORDIS_ORIGINAL] ?? self;
  const state = STATE.get(owner);
  if (!state) throw new Error('curaCare: 服务状态缺失（实例未经构造函数初始化）');
  return state;
}

// 私有方法键（普通 Symbol 属性，proxy 按 symbol 直接透传）
const kHealth = Symbol('cura.health');
const kHealthSnapshot = Symbol('cura.healthSnapshot');
// ---------- 配置规整（Service 行不声明 schema，这里防御性收敛） ----------

function normalizeConfig(raw) {
  const c = raw && typeof raw === 'object' ? raw : {};
  const str = (v, d) => (typeof v === 'string' && v.trim() ? v.trim() : d);
  return {
    healthFile: str(c.healthFile, path.join(PKG_ROOT, 'health.json')),
    travelFile: str(c.travelFile, path.join(PKG_ROOT, 'travel.json')),
    luckinFile: str(c.luckinFile, path.join(PKG_ROOT, 'luckin.json')),
  };
}

// ---------- 输入校验 ----------

function fail(message) {
  const error = new Error(message);
  error.name = 'CuraCareError';
  throw error;
}

// 本地日期 YYYY-MM-DD（与 cycle.validatePatch 的「不能是未来」口径一致，按本地时区自然日）
function localToday() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}


// ---------- 服务基座：协议在位用 TypertRemoteService，否则手动 provide 的普通基类 ----------

const ServiceBase = protocol?.TypertRemoteService
  ?? class PlainServiceBase {
    constructor(ctx, name) {
      this.ctx = ctx;
      this.name = name;
      this.ctx.reflect?.provide?.(name, this);
    }
  };

if (!protocol?.TypertRemoteService) {
  console.warn('[dsh-cura] @deepseek-ai/dsh-typert-protocol unavailable — curaCare remote degrades to a plain cordis service');
}

class CuraCareService extends ServiceBase {
  constructor(ctx, config) {
    super(ctx, NAMESPACE);
    STATE.set(this, { config: normalizeConfig(config) });
  }

  // ---- 健康数据面：健康日志（通用）+ 周期关怀（可选子模块）----
  // 唯一写方：面板（saveHealthConfig/saveCycle/addHealthLog/deleteHealthLog）
  // 与 agent 的 health_log 工具（经 root 服务转发到 addHealthLog）都收敛到这一行。

  [kHealth]() {
    return H.loadHealth(stateOf(this).config.healthFile) ?? H.defaultHealth();
  }

  [kHealthSnapshot]() {
    const data = this[kHealth]();
    const cycleInfo = data.cycle?.enabled ? C.phaseInfo(data.cycle) : null;
    const summary = H.summarizeLogs(data.logs, 7);
    const series = H.dailySeries(data.logs, 7);
    return {
      habits: data.habits,
      care: H.normalizeCare(data.care),
      profile: data.profile ?? H.defaultHealth().profile,
      cycle: { enabled: data.cycle?.enabled === true, config: data.cycle, today: cycleInfo, stats: C.cycleStats(data.cycle?.periods ?? []) },
      logs: data.logs,
      summary,
      series,
      score: H.scoreHealth(summary, data.habits),
      tiles: H.metricTiles(series, data.habits, data.profile ?? {}),
      file: stateOf(this).config.healthFile,
    };
  }

  async getHealth() {
    return this[kHealthSnapshot]();
  }

  // 基础资料（身高/出生年/性别）：安装后为空，由面板或 agent 的 health_profile
  // 工具补全；用于 BMI 与更贴合的健康建议。字段均可清除（传 null/''）。
  async saveHealthProfile(patch) {
    const data = this[kHealth]();
    const verdict = H.validateProfile(patch && typeof patch === 'object' ? patch : {});
    if (!verdict.ok) fail(verdict.error);
    data.profile = { ...data.profile, ...verdict.patch };
    H.saveHealth(stateOf(this).config.healthFile, data);
    return this[kHealthSnapshot]();
  }

  async saveHealthConfig(patch) {
    const data = this[kHealth]();
    const p = patch && typeof patch === 'object' ? patch : {};
    if (p.habits !== undefined) {
      if (typeof p.habits !== 'object' || p.habits === null) fail('habits 必须是对象');
      const clean = {};
      if (p.habits.sleepTarget !== undefined) {
        const n = Number(p.habits.sleepTarget);
        if (!Number.isFinite(n) || n < 3 || n > 14) fail('sleepTarget 取值 3-14（小时）');
        clean.sleepTarget = Math.round(n * 10) / 10;
      }
      if (p.habits.exerciseWeekly !== undefined) {
        const n = Math.floor(Number(p.habits.exerciseWeekly));
        if (!Number.isFinite(n) || n < 0 || n > 14) fail('exerciseWeekly 取值 0-14（次/周）');
        clean.exerciseWeekly = n;
      }
      if (p.habits.focusNote !== undefined) clean.focusNote = String(p.habits.focusNote ?? '').trim().slice(0, 200);
      if (Object.keys(clean).length) data.habits = { ...data.habits, ...clean };
    }
    H.saveHealth(stateOf(this).config.healthFile, data);
    return this[kHealthSnapshot]();
  }

  // 每日关怀开关 + 关注挡位：agent 的 care_prefs 工具与面板卡片都落到这里。
  // consent: unset / on / off；level: light / daily / attentive。非法值拒绝且不落盘。
  async saveCare(patch) {
    const data = this[kHealth]();
    const p = patch && typeof patch === 'object' ? patch : {};
    const next = { ...H.normalizeCare(data.care) };
    if (p.consent !== undefined) {
      if (!H.CARE_CONSENTS.includes(p.consent)) fail('consent 只能是 unset / on / off');
      next.consent = p.consent;
    }
    if (p.level !== undefined) {
      if (!H.CARE_LEVELS.includes(p.level)) fail('level 只能是 light / daily / attentive');
      next.level = p.level;
    }
    const file = stateOf(this).config.healthFile;
    const before = JSON.stringify(H.normalizeCare(data.care));
    if (JSON.stringify(next) !== before) {
      data.care = next;
      H.saveHealth(file, data);
    }
    return this[kHealthSnapshot]();
  }

  async saveCycle(patch) {
    const data = this[kHealth]();
    const verdict = C.validatePatch(patch && typeof patch === 'object' ? patch : {});
    if (!verdict.ok) fail(verdict.error);
    data.cycle = { ...data.cycle, ...verdict.patch };
    // ovumcy 式打卡：月经今天来了 → 记入历史起始日 + 更新 lastStart
    if (patch.recordPeriodStart !== undefined) {
      const day = String(patch.recordPeriodStart ?? '').trim();
      if (!C.isValidDate(day)) fail('recordPeriodStart 必须是 YYYY-MM-DD');
      if (day > localToday()) fail('recordPeriodStart 不能是未来日期');
      // 同一天重复点（手滑连点/误触）只留一条；历史按先后顺序最多留 24 条
      const seen = new Set();
      const next = [];
      for (const d of [...(data.cycle.periods ?? []), day]) {
        if (seen.has(d)) continue;
        seen.add(d); next.push(d);
      }
      data.cycle.periods = next.slice(-24);
      data.cycle.lastStart = day;
    }
    H.saveHealth(stateOf(this).config.healthFile, data);
    return this[kHealthSnapshot]();
  }

  async addHealthLog(entry) {
    const data = this[kHealth]();
    const verdict = H.validateLog(entry);
    if (!verdict.ok) fail(verdict.error);
    data.logs = H.appendLog(data.logs, verdict.entry);
    H.saveHealth(stateOf(this).config.healthFile, data);
    return this[kHealthSnapshot]();
  }

  async deleteHealthLog(id) {
    const data = this[kHealth]();
    const before = data.logs.length;
    data.logs = H.deleteLog(data.logs, id);
    if (data.logs.length === before) fail('日志不存在（可能已被删除），请刷新');
    H.saveHealth(stateOf(this).config.healthFile, data);
    return this[kHealthSnapshot]();
  }


  // ---- 出行（高德 MCP）：本地 key + 真连一次探针 ----
  // 只回 masked URL 与末四位；完整 key 只落 travel.json，不进返回值。

  async getTravel() {
    return TR.state(stateOf(this).config.travelFile);
  }

  /** patch = { input: 'key 或完整 MCP 地址' } 保存；patch = { enabled: false } 停用。 */
  async saveTravel(patch) {
    const file = stateOf(this).config.travelFile;
    const p = patch && typeof patch === 'object' ? patch : {};
    if (p.enabled === false) {
      TR.saveTravel(file, { enabled: false });
      return TR.state(file);
    }
    const built = TR.buildUrl(p.input);
    if (built.error) fail(built.error);
    TR.saveTravel(file, built);
    return TR.state(file);
  }

  /** 真连一次（initialize → tools/list → 试调一个只读工具）。不给 input 就用已存的。 */
  async testTravel(patch) {
    const file = stateOf(this).config.travelFile;
    const input = patch && typeof patch.input === 'string' ? patch.input.trim() : '';
    let url = '';
    if (input) {
      const built = TR.buildUrl(input);
      if (built.error) fail(built.error);
      url = built.url;
    } else {
      url = TR.serverFromTravel(file)?.url || '';
      if (!url) fail('还没配置高德 MCP：先填 key 或地址再测');
    }
    const probed = await TR.probeMcp(url);
    // 线上只回字符串，不回自由形态对象（strict codec 只认声明过的键）
    if (probed.sample) {
      probed.sample = {
        tool: probed.sample.tool,
        argsText: JSON.stringify(probed.sample.args ?? {}),
        text: probed.sample.text || '',
        error: probed.sample.error || '',
      };
    }
    return probed;
  }

  // ---- 出行：常用坐标（地名 → 坐标，存进 travel.json 的 places） ----

  /** 地名 → 坐标走 maps_geo（POI 列表没有 location 字段）；city 必给，否则同名歧义。 */
  async locateTravel(patch) {
    const file = stateOf(this).config.travelFile;
    const url = TR.serverFromTravel(file)?.url || '';
    if (!url) fail('还没配置高德 MCP：先在出行页填 key');
    const p = patch && typeof patch === 'object' ? patch : {};
    return TR.locatePlace(url, p.input, { city: p.city });
  }

  /** 附近有什么：给坐标 + 关键词。坐标可以是常用坐标里的 location。 */
  async aroundTravel(patch) {
    const file = stateOf(this).config.travelFile;
    const url = TR.serverFromTravel(file)?.url || '';
    if (!url) fail('还没配置高德 MCP：先在出行页填 key');
    const p = patch && typeof patch === 'object' ? patch : {};
    return TR.aroundSearch(url, p.input, { location: p.location, radius: p.radius });
  }

  /** 存一条常用坐标；同名同坐标视为同一条（id 去重）。 */
  async savePlace(patch) {
    const file = stateOf(this).config.travelFile;
    const p = patch && typeof patch === 'object' ? patch : {};
    const place = TR.normalizePlace({ name: p.name, address: p.address, location: p.location, city: p.city });
    if (!place) fail('坐标格式应为「经度,纬度」，例如 120.024682,30.293915');
    const current = TR.loadTravel(file).places.filter((x) => x.id !== place.id);
    TR.saveTravel(file, { places: current.concat(place) });
    return TR.state(file);
  }

  async deletePlace(patch) {
    const file = stateOf(this).config.travelFile;
    const id = String(patch?.id ?? '');
    if (!id) fail('要删哪一条？给 id');
    const rest = TR.loadTravel(file).places.filter((x) => x.id !== id);
    TR.saveTravel(file, { places: rest });
    return TR.state(file);
  }

  // ---- 瑞幸咖啡（my-coffee MCP）：本地 token + 真连一次探针 ----
  // 只回末四位；完整 token 只落 luckin.json。探针不试调工具（有会真实下单的）。

  async getLuckin() {
    return LK.state(stateOf(this).config.luckinFile);
  }

  /** patch = { input: 'token' } 保存；patch = { enabled: false } 停用。 */
  async saveLuckin(patch) {
    const file = stateOf(this).config.luckinFile;
    const p = patch && typeof patch === 'object' ? patch : {};
    if (p.enabled === false) {
      LK.saveLuckin(file, { enabled: false });
      return LK.state(file);
    }
    const built = LK.buildToken(p.input);
    if (built.error) fail(built.error);
    LK.saveLuckin(file, built);
    return LK.state(file);
  }

  /** 真连一次（initialize → tools/list，不试调）。不给 input 就用已存的。 */
  async testLuckin(patch) {
    const file = stateOf(this).config.luckinFile;
    const input = patch && typeof patch.input === 'string' ? patch.input.trim() : '';
    let token = '';
    if (input) {
      const built = LK.buildToken(input);
      if (built.error) fail(built.error);
      token = built.token;
    } else {
      token = LK.serverFromLuckin(file)?.headers?.Authorization?.replace(/^Bearer\s+/i, '') || '';
      if (!token) fail('还没配置瑞幸 token：先粘贴 token 再测');
    }
    return LK.probeLuckin(token);
  }

}

// 原型标记（无装饰器语法；mark() 对同一原型幂等）
function markRemote(klass, method) {
  if (!protocol?.Remote) return;
  const initializers = [];
  protocol.Remote(method)(undefined, {
    name: method, private: false, static: false,
    addInitializer(fn) { initializers.push(fn); },
  });
  const receiver = Object.create(klass.prototype);
  for (const fn of initializers) fn.call(receiver);
}
for (const m of ['getHealth', 'saveHealthProfile', 'saveHealthConfig', 'saveCare', 'saveCycle', 'addHealthLog', 'deleteHealthLog', 'getTravel', 'saveTravel', 'testTravel', 'locateTravel', 'aroundTravel', 'savePlace', 'deletePlace', 'getLuckin', 'saveLuckin', 'testLuckin']) {
  markRemote(CuraCareService, m);
}

export default CuraCareService;
export { CuraCareService };
