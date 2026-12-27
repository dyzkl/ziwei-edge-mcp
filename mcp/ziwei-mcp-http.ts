/**
 * 端侧命理 MCP Server — Streamable HTTP 入口（兼容旧 HTTP/SSE）
 *
 * 供不支持本地 stdio 的云端 Agent 平台（Dify / Coze / 自建服务）接入。
 * 业务逻辑复用 mcp/core.ts，与 stdio 入口完全一致。
 *
 * 路由：
 *   GET  /health           健康检查（返回服务信息与隐私可用性）
 *   POST /mcp              Streamable HTTP JSON-RPC（Accept: application/json 或 text/event-stream）
 *   GET  /mcp              SSE 流（兼容旧客户端的 endpoint 事件）
 *   DELETE /mcp            会话终止（Streamable HTTP）
 *   OPTIONS *              CORS 预检
 *
 * 环境变量：
 *   MCP_HTTP_HOST   监听地址，默认 127.0.0.1（仅本机，不对外暴露）
 *   MCP_HTTP_PORT   监听端口，默认 12790
 *   MCP_API_KEY     若设置，则要求 Authorization: Bearer <key> 或 x-api-key 头
 *   MCP_CORS_ORIGIN 允许的源，默认 *（本地工具场景可放宽）
 *
 * 安全提示：默认只绑 127.0.0.1。若要对外提供服务，请务必设置 MCP_API_KEY，
 * 并注意此时 privacy=true 的「数据不出本机」语义仍然成立（推理仍在本机 Ollama）。
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { dispatch, SERVER_INFO, SUPPORTED_PROTOCOL_VERSIONS } from './core';
import { makePrivacyReport } from '../lib/ziwei/kernel/index';

const PORT = Number(process.env.MCP_HTTP_PORT ?? 12790);
const HOST = process.env.MCP_HTTP_HOST ?? '127.0.0.1';
const API_KEY = process.env.MCP_API_KEY ?? '';
const CORS_ORIGIN = process.env.MCP_CORS_ORIGIN ?? '*';
const MAX_BODY_BYTES = 2 * 1024 * 1024;

function setCors(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', CORS_ORIGIN);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers',
    'Content-Type, Authorization, x-api-key, Accept, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID');
  res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id');
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  setCors(res);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

function sendSseMessage(res: ServerResponse, body: unknown): void {
  setCors(res);
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.write(`event: message\ndata: ${JSON.stringify(body)}\n\n`);
  res.end();
}

function accepts(req: IncomingMessage, mime: string): boolean {
  const accept = String(req.headers.accept ?? '');
  return accept.includes(mime);
}

function authorized(req: IncomingMessage): boolean {
  if (!API_KEY) return true;
  const auth = req.headers['authorization'];
  if (typeof auth === 'string' && auth.startsWith('Bearer ') && auth.slice(7) === API_KEY) return true;
  const key = req.headers['x-api-key'];
  if (typeof key === 'string' && key === API_KEY) return true;
  return false;
}

async function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('请求体过大（上限 2MB）'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** 处理单条或批量 JSON-RPC 请求 */
async function handleRpc(raw: string): Promise<unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON 解析失败' } };
  }

  if (Array.isArray(parsed)) {
    const results: unknown[] = [];
    for (const item of parsed) {
      const res = await dispatch(item as Record<string, unknown>);
      if (res) results.push(res);
    }
    return results;
  }

  return dispatch(parsed as Record<string, unknown>);
}

const server = createServer(async (req, res) => {
  const url = req.url ?? '/';
  const method = req.method ?? 'GET';

  if (method === 'OPTIONS') {
    setCors(res);
    res.statusCode = 204;
    res.end();
    return;
  }

  if (url === '/health' && method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      server: SERVER_INFO.name,
      version: SERVER_INFO.version,
      transport: 'streamable-http',
      protocolVersions: SUPPORTED_PROTOCOL_VERSIONS,
      authRequired: Boolean(API_KEY),
      privacy: makePrivacyReport(),
    });
    return;
  }

  if (url === '/mcp') {
    if (!authorized(req)) {
      sendJson(res, 401, { error: '未授权：请提供 Authorization: Bearer <key> 或 x-api-key' });
      return;
    }

    if (method === 'GET') {
      // 兼容旧 SSE 客户端：告知可用 POST /mcp 提交请求
      if (req.headers.accept && !accepts(req, 'text/event-stream')) {
        sendJson(res, 405, { error: 'GET /mcp 需要 Accept: text/event-stream' });
        return;
      }
      setCors(res);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.write('event: endpoint\ndata: /mcp\n\n');
      const timer = setTimeout(() => res.end(), 30000);
      const keepAlive = setInterval(() => res.write(': keepalive\n\n'), 15000);
      req.on('close', () => { clearTimeout(timer); clearInterval(keepAlive); });
      return;
    }

    if (method === 'DELETE') {
      // Streamable HTTP 会话终止（无状态实现，直接确认）
      setCors(res);
      res.statusCode = 204;
      res.end();
      return;
    }

    if (method === 'POST') {
      const accept = String(req.headers.accept ?? '');
      if (accept && !accepts(req, 'application/json') && !accepts(req, 'text/event-stream')) {
        sendJson(res, 406, { error: '不支持的 Accept：需 application/json 或 text/event-stream' });
        return;
      }
      const proto = req.headers['mcp-protocol-version'];
      if (typeof proto === 'string' && !(SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(proto)) {
        sendJson(res, 400, { error: `不支持的 MCP-Protocol-Version：${proto}` });
        return;
      }
      try {
        const raw = await readBody(req);
        if (!raw.trim()) {
          sendJson(res, 400, { error: '请求体为空' });
          return;
        }
        const result = await handleRpc(raw);
        if (result === null) {
          res.statusCode = 202;
          setCors(res);
          res.end();
          return;
        }
        // initialize 时下发会话 ID（无状态也接受后续请求携带）
        const single = Array.isArray(result) ? null : result as Record<string, unknown> | null;
        const rpcResult = single && typeof single.result === 'object' && single.result !== null
          ? single.result as Record<string, unknown>
          : null;
        const isInit = Boolean(rpcResult && 'protocolVersion' in rpcResult);
        if (isInit) res.setHeader('Mcp-Session-Id', randomUUID());
        if (!accepts(req, 'application/json') && accepts(req, 'text/event-stream')) {
          sendSseMessage(res, result);
          return;
        }
        sendJson(res, 200, result);
      } catch (err) {
        sendJson(res, 400, {
          error: '请求处理失败',
          detail: err instanceof Error ? err.message : String(err),
        });
      }
      return;
    }

    sendJson(res, 405, { error: '仅支持 GET / POST / DELETE' });
    return;
  }

  sendJson(res, 404, { error: `未知路由: ${method} ${url}` });
});

server.listen(PORT, HOST, () => {
  // 启动提示写到 stderr，避免污染 stdout 上的协议流
  process.stderr.write(
    `[ziwei-mcp-http] listening on http://${HOST}:${PORT}\n` +
    `  健康检查: GET /health\n` +
    `  Streamable HTTP: POST /mcp\n` +
    `  兼容 SSE: GET /mcp\n` +
    `  鉴权:     ${API_KEY ? '已启用（MCP_API_KEY）' : '未启用（仅本机可用）'}\n`,
  );
});
