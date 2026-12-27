#!/usr/bin/env node
/**
 * 端侧隐私 Agent MCP Server — 最小可运行演示脚本
 *
 * 自动以 stdio 子进程启动 mcp/ziwei-mcp-server.bundle.cjs，逐条发送 JSON-RPC 2.0，
 * 验证协议握手与三工具「即调即验」。
 *
 * 用法：
 *   node mcp\demo.mjs                   # 握手 + privacy_report + list_providers（无需本地模型）
 *   node mcp\demo.mjs --with-interpret  # 追加 interpret（需本地 Ollama 已提供 qwen3.8:27b / Bonsai-27B）
 *
 * 退出码：全部通过为 0，任一 FAIL 为 1；interpret 未启用时显示 SKIP，不计入失败。
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BUNDLE = path.join(__dirname, 'ziwei-mcp-server.bundle.cjs');
const withInterpret = process.argv.includes('--with-interpret');

const child = spawn(process.execPath, [BUNDLE], {
  cwd: path.dirname(__dirname),
  env: process.env,
  stdio: ['pipe', 'pipe', 'pipe'],
});

let buffer = '';
const pending = new Map();
child.stdout.setEncoding('utf8');
child.stdout.on('data', (chunk) => {
  buffer += chunk;
  let idx;
  while ((idx = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch { continue; }
    if (msg.id !== undefined && pending.has(msg.id)) {
      const entry = pending.get(msg.id);
      clearTimeout(entry.timer);
      pending.delete(msg.id);
      entry.resolve(msg);
    }
  }
});
let stderr = '';
child.stderr.setEncoding('utf8');
child.stderr.on('data', (d) => { stderr += d; });

let nextId = 1;
function rpc(method, params) {
  const id = nextId++;
  const isInterpret = method === 'tools/call' && params?.name === 'interpret';
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      resolve({ id, error: { code: -1, message: '响应超时' } });
    }, isInterpret ? 120000 : 15000);
    pending.set(id, { resolve, timer });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
}

/**
 * 测试用出生信息（2000-01-01 午时 男命）。
 * 命盘由 MCP 的 cast_chart 工具真实排出，不再使用手工构造的假数据。
 */
const SAMPLE_BIRTH = { year: 2000, month: 1, day: 1, hour: 6, gender: 'male' };

const results = [];
function report(label, resp) {
  const ok = Boolean(resp && !resp.error);
  results.push({ label, ok });
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${label}`);
  if (ok) {
    console.log('  ' + JSON.stringify(resp.result).slice(0, 700));
  } else {
    console.log('  ERROR ' + JSON.stringify(resp.error));
  }
}

async function main() {
  await new Promise((r) => setTimeout(r, 300));

  report('initialize 协议握手', await rpc('initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'ziwei-demo', version: '1.0.0' },
  }));
  report('ping 存活探测', await rpc('ping'));

  const list = await rpc('tools/list');
  report('tools/list 工具枚举', list);
  if (list?.result?.tools) {
    console.log('  工具名：' + list.result.tools.map((t) => t.name).join(', '));
  }

  // ── 提示模板（prompts）──
  const promptsList = await rpc('prompts/list');
  report('prompts/list 提示模板枚举', promptsList);
  if (promptsList?.result?.prompts) {
    console.log('  模板名：' + promptsList.result.prompts.map((p) => p.name).join(', '));
    results.push({ label: 'prompts/list 至少 3 个模板', ok: promptsList.result.prompts.length >= 3 });
    console.log(`[${promptsList.result.prompts.length >= 3 ? 'PASS' : 'FAIL'}] prompts/list 至少 3 个模板`);
  }
  const promptGet = await rpc('prompts/get', {
    name: 'ziwei_reading',
    arguments: { birth: '1990-05-12 辰时 女', question: '看看 2026 运势' },
  });
  report('prompts/get ziwei_reading', promptGet);
  if (promptGet?.result?.messages) {
    const txt = promptGet.result.messages[0]?.content?.text ?? '';
    const ok = txt.includes('cast_chart') && txt.includes('四化分层') && txt.includes('传统文化参考');
    results.push({ label: 'prompts/get 含工作流与硬约束', ok });
    console.log(`[${ok ? 'PASS' : 'FAIL'}] prompts/get 含工作流与硬约束`);
    console.log(`  模板长度 ${txt.length} 字符`);
  }

  // ── 资源（resources）──
  const resList = await rpc('resources/list');
  report('resources/list 资源枚举', resList);
  if (resList?.result?.resources) {
    console.log('  资源 URI：' + resList.result.resources.map((r) => r.uri).join(', '));
    results.push({ label: 'resources/list 至少 3 个资源', ok: resList.result.resources.length >= 3 });
    console.log(`[${resList.result.resources.length >= 3 ? 'PASS' : 'FAIL'}] resources/list 至少 3 个资源`);
  }
  const resRead = await rpc('resources/read', { uri: 'ziwei://docs/liunian-rules' });
  report('resources/read 四化分层规则', resRead);
  if (resRead?.result?.contents) {
    const body = resRead.result.contents[0]?.text ?? '';
    const ok = body.includes('本命四化') && body.includes('大限四化') && body.includes('流年四化');
    results.push({ label: 'resources/read 内容含三层层级', ok });
    console.log(`[${ok ? 'PASS' : 'FAIL'}] resources/read 内容含三层层级`);
    console.log(`  资源长度 ${body.length} 字符`);
  }

  // ── 负向：未知模板 / 未知资源必须报错 ──
  for (const [label, m, p] of [
    ['prompts/get 拒绝未知模板', 'prompts/get', { name: 'not_exist' }],
    ['resources/read 拒绝未知资源', 'resources/read', { uri: 'ziwei://docs/not-exist' }],
  ]) {
    const r = await rpc(m, p);
    const rejected = Boolean(r && r.error);
    results.push({ label, ok: rejected });
    console.log(`[${rejected ? 'PASS' : 'FAIL'}] ${label}`);
  }

  // ── 起盘：真实调用 cast_chart，产出后续 interpret 所需的 ZiweiChart ──
  const castResp = await rpc('tools/call', {
    name: 'cast_chart', arguments: SAMPLE_BIRTH,
  });
  report('tools/call cast_chart（真实起盘）', castResp);
  const castedChart = castResp?.result?.chart;
  if (castedChart) {
    const majorStars = castedChart.palaces
      .flatMap((p) => p.stars.filter((s) => s.type === 'major').map((s) => s.name));
    console.log(`  命宫地支=${castedChart.mingGongBranch} 五行局=${castedChart.wuxingJuName}`
      + ` 大限=${castedChart.daXians.length}步 主星=${majorStars.length}颗`);
    if (majorStars.length === 0) {
      results.push({ label: 'cast_chart 结果合理性（主星数 > 0）', ok: false });
      console.log('[FAIL] cast_chart 结果合理性（主星数 > 0）');
    } else {
      results.push({ label: 'cast_chart 结果合理性（主星数 > 0）', ok: true });
      console.log('[PASS] cast_chart 结果合理性（主星数 > 0）');
    }
  }

  // ── 命盘速览：不调用模型，验证结构化输出 ──
  const briefResp = await rpc('tools/call', {
    name: 'chart_brief', arguments: { chart: castedChart },
  });
  report('tools/call chart_brief（命盘速览）', briefResp);
  if (briefResp?.result?.brief) {
    const b = briefResp.result.brief;
    console.log(`  命宫主星=${b.mingGong.majorStars.join('、') || '空宫'}`
      + ` 五行局=${b.wuxingJuName} 当前大限=${b.currentDaXian ? b.currentDaXian.startAge + '-' + b.currentDaXian.endAge : '未匹配'}`
      + ` 十二宫=${b.palaces.length}宫`);
    const briefOk = Array.isArray(b.palaces) && b.palaces.length === 12
      && typeof b.wuxingJuName === 'string' && b.wuxingJuName.length > 0;
    results.push({ label: 'chart_brief 结构完整性（12宫 + 五行局）', ok: briefOk });
    console.log(`[${briefOk ? 'PASS' : 'FAIL'}] chart_brief 结构完整性（12宫 + 五行局）`);
  }

  // ── 格局识别 ──
  const patResp = await rpc('tools/call', {
    name: 'detect_patterns', arguments: { chart: castedChart },
  });
  report('tools/call detect_patterns（格局识别）', patResp);
  if (patResp?.result) {
    const pr = patResp.result;
    console.log(`  识别格局 ${pr.count} 个：` + (pr.patterns || []).map(x => `${x.name}(${x.level})`).join('、'));
    const patOk = typeof pr.count === 'number' && Array.isArray(pr.patterns);
    results.push({ label: 'detect_patterns 返回结构合法', ok: patOk });
    console.log(`[${patOk ? 'PASS' : 'FAIL'}] detect_patterns 返回结构合法`);
  }

  // ── 负向：chart_brief / detect_patterns 缺 chart 应报错 ──
  for (const toolName of ['chart_brief', 'detect_patterns']) {
    const r = await rpc('tools/call', { name: toolName, arguments: {} });
    const rejected = Boolean(r && r.error);
    results.push({ label: `${toolName} 拒绝缺失 chart`, ok: rejected });
    console.log(`[${rejected ? 'PASS' : 'FAIL'}] ${toolName} 拒绝缺失 chart`);
  }

  report('tools/call privacy_report', await rpc('tools/call', {
    name: 'privacy_report', arguments: {},
  }));
  report('tools/call list_providers', await rpc('tools/call', {
    name: 'list_providers', arguments: {},
  }));

  if (withInterpret) {
    report('tools/call interpret（privacy=true）', await rpc('tools/call', {
      name: 'interpret',
      arguments: {
        chart: castedChart,
        question: '用一句话说明我的命宫主星',
        privacy: true,
        provider: 'auto',
        year: 2026,
      },
    }));
  } else {
    console.log('[SKIP] interpret（需 --with-interpret 且本地 Ollama 已提供模型）');
  }

  // ── cast_chart 输入闸门：非法日期 / 越界时辰 / 非法性别必须被拒绝 ──
  const invalidCases = [
    { label: 'cast_chart 拒绝非法日期 2/30', args: { year: 2000, month: 2, day: 30, hour: 6, gender: 'male' } },
    { label: 'cast_chart 拒绝越界时辰 12', args: { year: 2000, month: 1, day: 1, hour: 12, gender: 'male' } },
    { label: 'cast_chart 拒绝非法性别', args: { year: 2000, month: 1, day: 1, hour: 6, gender: 'unknown' } },
  ];
  for (const c of invalidCases) {
    const r = await rpc('tools/call', { name: 'cast_chart', arguments: c.args });
    const rejected = Boolean(r && r.error);
    results.push({ label: c.label, ok: rejected });
    console.log(`[${rejected ? 'PASS' : 'FAIL'}] ${c.label}`);
    if (rejected) console.log('  ' + String(r.error.message).slice(0, 160));
  }

  // ── cast_chart 新能力：真太阳时 / 早晚子 / 夏令时预警 ──
  const solarResp = await rpc('tools/call', {
    name: 'cast_chart',
    arguments: { year: 2000, month: 11, day: 3, clockHour: 23, clockMinute: 0, city: '北京', gender: 'male' },
  });
  const tm = solarResp?.result?.timeMeta;
  const solarOk = Boolean(tm && tm.mode === 'clock-time' && tm.longitudeSource === 'city'
    && tm.earlyLateZi === '晚子时' && tm.warnings?.some(w => w.code === 'LATE_ZISHI')
    && solarResp.result.chart.birthInfo.day === 4);
  results.push({ label: 'cast_chart 真太阳时 + 城市 + 晚子归次日', ok: solarOk });
  console.log(`[${solarOk ? 'PASS' : 'FAIL'}] cast_chart 真太阳时 + 城市 + 晚子归次日`);
  if (tm) console.log('  ' + JSON.stringify(tm).slice(0, 400));

  const dstResp = await rpc('tools/call', {
    name: 'cast_chart',
    arguments: { year: 1990, month: 5, day: 15, clockHour: 8, city: '上海', gender: 'female' },
  });
  const dstOk = Boolean(dstResp?.result?.timeMeta?.dstApplied
    && dstResp.result.timeMeta.warnings?.some(w => w.code === 'CHINA_DST_1986_1991'));
  results.push({ label: 'cast_chart 1986–1991 夏令时回拨预警', ok: dstOk });
  console.log(`[${dstOk ? 'PASS' : 'FAIL'}] cast_chart 1986–1991 夏令时回拨预警`);

  child.stdin.end();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n汇总：${results.length - failed}/${results.length} 项通过`);
  if (stderr) console.log('stderr（前 500 字）：' + stderr.slice(0, 500));
  process.exitCode = failed ? 1 : 0;
}

main().catch((e) => {
  console.error(e);
  child.kill();
  process.exitCode = 1;
});
child.on('exit', (code) => {
  if (code && code !== 0) console.error(`server 退出码：${code}`);
});
