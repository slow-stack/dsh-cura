// dsh-cura — 生活关怀层（care）：健康注入 / 常用坐标 / 管家工具
//
// 这三件事与「在哪个会话里说话」无关：健康汇总、常用坐标、管家工具（高德 / 瑞幸等
// MCP server）一律挂在插件根 ctx 上，DSH 里所有会话共享同一份关怀上下文。
//
// 挂载语义：注册到插件根 ctx 的 systemPrompt = 全局所有会话可见。因此本层只负责
// 「形状 + 安装」，不读配置文件、不连 MCP、不认识任何会话 id；也不再有 QQ 退回路径。

/** 管家提示：只在配置了 server 且有引导语时才出现。 */
export const CARE_BUTLER = { name: 'cura:butler', order: 93 };

/** 每轮重读的动态 context：健康汇总、常用坐标。 */
export const CARE_CONTEXTS = [
  { key: 'health', name: 'cura:health', order: 94 },
  { key: 'places', name: 'cura:places', order: 94 },
];

function asText(value) {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return '';
  return String(value);
}

/** 渲染器在组装管线里被调用，抛错会带崩整轮 → 这里兜住，降级为空串。 */
export function safeRender(fn) {
  if (typeof fn !== 'function') return '';
  try {
    return asText(fn());
  } catch {
    return '';
  }
}

/**
 * 管家条目描述符。
 * @param butler 字符串（安装时定稿）或函数（每轮重读，配置改了下一轮就生效）
 * @returns 描述符或 null（字符串为空时不注册空 section）
 */
export function careSection(butler) {
  if (typeof butler === 'function') {
    return { kind: 'section', name: CARE_BUTLER.name, order: CARE_BUTLER.order, text: () => safeRender(butler) };
  }
  const text = asText(butler).trim();
  if (!text) return null;
  return { kind: 'section', name: CARE_BUTLER.name, order: CARE_BUTLER.order, text };
}

/**
 * 动态 context 描述符列表；没有对应渲染器的项跳过。
 * @param renderers {health?, places?} → 函数
 */
export function careContexts(renderers = {}) {
  const out = [];
  for (const item of CARE_CONTEXTS) {
    const fn = renderers?.[item.key];
    if (typeof fn !== 'function') continue;
    out.push({
      kind: 'context',
      name: item.name,
      order: item.order,
      text: () => safeRender(fn),
    });
  }
  return out;
}

/** 完整挂载计划（纯数据，可断言）：section 在前、contexts 在后。 */
export function carePlan(options = {}) {
  const specs = [];
  const section = careSection(options.butler);
  if (section) specs.push(section);
  specs.push(...careContexts({ health: options.health, places: options.places }));
  return specs;
}

/**
 * 把关怀层装到宿主根 ctx 的 systemPrompt 上（全局所有会话可见）。
 * @param systemPrompt 宿主服务
 * @param options.butler 文本或渲染函数；options.health/places 渲染函数；options.log 诊断
 * @returns {{installed: string[], disposers: Array<() => void>, failed: string[]}}
 */
export function installCareLayer(systemPrompt, options = {}) {
  const log = typeof options.log === 'function' ? options.log : () => {};
  const installed = [];
  const disposers = [];
  const failed = [];
  if (!systemPrompt || typeof systemPrompt !== 'object') return { installed, disposers, failed };
  for (const spec of carePlan(options)) {
    try {
      // interpolate: false 是必需项，不是优化项：这些文本里带用户自己写的地名、
      // 备注、规则，一旦含有 {{name}} 形式，宿主会把整轮 pre-step 打崩
      // （unknown prompt variable … 直接抛出，不降级）。关掉插值就是关掉这个入口。
      const body = { name: spec.name, order: spec.order, text: spec.text, interpolate: false };
      const disposer = spec.kind === 'section'
        ? systemPrompt.section(body)
        : systemPrompt.context(body);
      if (typeof disposer === 'function') disposers.push(disposer);
      installed.push(spec.name);
    } catch (error) {
      // 单条失败不影响其它条：一个条目重名不该让健康注入整块消失
      failed.push(spec.name);
      log('关怀层 %s 注册失败: %s', spec.name, error?.message || error);
    }
  }
  return { installed, disposers, failed };
}

/** 释放安装结果（幂等，单项失败不阻断其余项）。 */
export function disposeCare(result) {
  const list = Array.isArray(result?.disposers) ? result.disposers : [];
  for (const dispose of list) {
    try {
      if (typeof dispose === 'function') dispose();
    } catch { /* ignore */ }
  }
}
