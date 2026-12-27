/**
 * DeepSeek Harness (DSH / Cordis) 原生插件适配层
 *
 * 直接复用 mcp/core.ts 的 dispatch / TOOLS 逻辑，以原生 ToolDefinition 注入 ctx.tools，
 * 无需启动额外子进程或 HTTP 服务。由 mcp/build.cjs 打包为 mcp/dsh/index.js。
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TOOLS, handleToolCall } from './core';

export const name = 'ziwei-edge-mcp';
export const inject = ['tools'] as const;

export interface DshPluginConfig {
  registerSkill?: boolean;
  compactOutput?: boolean;
}

interface ToolTextPart { type: 'text'; text: string }
interface ToolOutputDefinition {
  schema: Record<string, unknown>;
  render: (args: unknown, value: unknown) => ToolTextPart[];
}
interface DshToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  timeoutMs: number;
  isConcurrencySafe: () => boolean;
  output: ToolOutputDefinition;
  execute: (args: unknown, exec?: { signal?: AbortSignal }) => Promise<unknown>;
}
interface DshContext {
  tools?: { register: (tool: DshToolDefinition) => (() => void) | void };
  skills?: { register: (skill: Record<string, unknown>) => (() => void) | void };
  effect?: (callback: () => (() => void) | void) => (() => void) | void;
  inject?: (deps: readonly string[], callback: (scope: DshContext) => void) => (() => void) | void;
}

const TOOL_PREFIX = 'ziwei_';
const SKILL_URL = new URL('./SKILL.md', import.meta.url);

export function createDshTools(config?: DshPluginConfig): DshToolDefinition[] {
  const compact = config?.compactOutput !== false;
  return TOOLS.map((tool) => ({
    name: `${TOOL_PREFIX}${tool.name}`,
    description: String(tool.description),
    parameters: tool.inputSchema as Record<string, unknown>,
    timeoutMs: tool.name === 'interpret' ? 120000 : 15000,
    isConcurrencySafe: () => true,
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, compact ? 0 : 2) }],
    },
    async execute(args, exec) {
      if (exec?.signal?.aborted) return { error: 'cancelled' };
      try {
        return await handleToolCall(tool.name, (args && typeof args === 'object' ? args : {}) as Record<string, unknown>);
      } catch (err) {
        return { error: err instanceof Error ? err.message : String(err) };
      }
    },
  }));
}

function buildSkillRegistration(): Record<string, unknown> | null {
  try {
    const path = fileURLToPath(SKILL_URL);
    const raw = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
    const match = raw.match(/^---\n([\s\S]*?)\n---\n?/);
    const description = match?.[1]?.match(/^description:\s*(.+)$/m)?.[1]?.trim().replace(/^['"]|['"]$/g, '');
    const body = match ? raw.slice(match[0].length).trim() : raw;
    if (!description || !body) return null;
    const preamble = '## DSH 原生工具\n\n本插件已直接注册 `ziwei_cast_chart`、`ziwei_chart_brief`、`ziwei_detect_patterns`、`ziwei_interpret`、`ziwei_privacy_report`、`ziwei_list_providers` 原生工具，请优先调用而非自行排盘。';
    return {
      name: 'ziwei-doushu',
      description,
      source: 'bundled',
      content: `${preamble}\n\n${body}`,
      path,
      resourceBase: { kind: 'directory', path: fileURLToPath(new URL('./', import.meta.url)) },
    };
  } catch {
    return null;
  }
}

export function apply(ctx: DshContext, config?: DshPluginConfig): () => void {
  const disposers: Array<() => void> = [];
  const tools = createDshTools(config);
  for (const tool of tools) {
    if (!ctx.tools) break;
    const dispose = ctx.tools.register(tool);
    if (typeof dispose === 'function') disposers.push(dispose);
  }

  if (config?.registerSkill !== false) {
    const registration = buildSkillRegistration();
    if (registration) {
      const registerOn = (skills: NonNullable<DshContext['skills']>): void => {
        const dispose = skills.register(registration);
        if (typeof dispose === 'function') disposers.push(dispose);
      };
      if (ctx.inject) {
        const dispose = ctx.inject(['skills'], (scope) => {
          if (scope.skills?.register) registerOn(scope.skills);
        });
        if (typeof dispose === 'function') disposers.push(dispose);
      }
    }
  }

  const dispose = (): void => {
    while (disposers.length) {
      try { disposers.pop()?.(); } catch { /* ignore teardown */ }
    }
  };
  if (ctx.effect) ctx.effect(() => dispose);
  return dispose;
}

export default { name, inject, apply };
