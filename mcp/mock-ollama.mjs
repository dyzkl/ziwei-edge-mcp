#!/usr/bin/env node
/**
 * 离线验证用：本地 Ollama /api/chat 桩服务（不加载任何真实模型、不联网）。
 * 仅用于在没有真实 Ollama 的环境验证 interpret 的纯本地链路与防幻觉守门。
 *
 * 用法：
 *   node mcp\mock-ollama.mjs                 # 默认监听 127.0.0.1:18341
 *   node mcp\demo.mjs --with-interpret       # 另开一终端，配合 OLLAMA_BASE_URL 指向本桩
 */
import http from 'node:http';

const PORT = Number(process.env.MOCK_PORT || 18341);
const REPLY = '【结论定性】命宫紫微坐守，得左辅相扶，主星清朗。'
  + '【核心分析】紫微为帝星，左辅为助，格局以稳重著称。';

const server = http.createServer((req, res) => {
  if (req.url === '/api/ps') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ models: [] }));
    return;
  }
  if (req.url === '/api/chat' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      let payload = {};
      try { payload = JSON.parse(body); } catch { /* ignore */ }
      console.log(`[mock-ollama] /api/chat model=${payload.model} think=${payload.think} keep_alive=${payload.keep_alive} stream=${payload.stream}`);
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
      res.write(JSON.stringify({
        model: payload.model,
        created_at: new Date().toISOString(),
        message: { role: 'assistant', content: REPLY },
        done: false,
      }) + '\n');
      res.end(JSON.stringify({
        model: payload.model,
        created_at: new Date().toISOString(),
        message: { role: 'assistant', content: '' },
        done: true,
      }) + '\n');
    });
    return;
  }
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[mock-ollama] listening http://127.0.0.1:${PORT} （OFFLINE 验证桩，无真实模型）`);
});
