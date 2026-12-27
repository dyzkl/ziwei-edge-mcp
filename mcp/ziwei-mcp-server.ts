/**
 * 端侧命理 MCP Server — stdio 入口（薄壳）
 *
 * 业务逻辑全部在 mcp/core.ts（协议无关），本文件只负责：
 *   - 从 stdin 逐行读取 JSON-RPC
 *   - 调用 core.dispatch 并把响应写到 stdout
 *   - 解析失败时返回 -32700
 *
 * 这样 stdio 与 HTTP 两个入口共享同一份实现，避免逻辑漂移。
 */
import { createInterface } from 'node:readline';
import { dispatch } from './core';

function send(obj: unknown): void {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

function main(): void {
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;

    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON 解析失败' } });
      return;
    }

    void dispatch(msg)
      .then((res) => { if (res) send(res); })
      .catch((err) => {
        send({
          jsonrpc: '2.0',
          id: msg.id ?? null,
          error: { code: -32000, message: err instanceof Error ? err.message : String(err) },
        });
      });
  });
}

main();
