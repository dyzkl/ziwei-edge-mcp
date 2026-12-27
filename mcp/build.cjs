/**
 * 端侧 MCP Server 构建脚本
 *
 * 用项目已安装的 esbuild 打包为两个单文件 CJS，并同步复制到 mcp/pkg/dist/ 作为 npm 发布产物：
 *   - ziwei-mcp-server.bundle.cjs   stdio 入口（本地 Agent）
 *   - ziwei-mcp-http.bundle.cjs     HTTP/SSE 入口（云端 Agent 平台）
 *
 * 两个产物共享 mcp/core.ts，业务逻辑零重复。全部 bundle 无外部依赖，
 * 仅用到 node 内置模块，可单文件分发。
 */
const { build } = require('esbuild');
const path = require('path');
const fs = require('fs');

const root = path.resolve(__dirname, '..');
const pkgDist = path.join(__dirname, 'pkg', 'dist');

const common = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  alias: { '@': root },
  logLevel: 'info',
  banner: { js: '#!/usr/bin/env node' },
};

async function main() {
  const stdioOut = path.join(__dirname, 'ziwei-mcp-server.bundle.cjs');
  const httpOut = path.join(__dirname, 'ziwei-mcp-http.bundle.cjs');

  await build({
    ...common,
    entryPoints: [path.join(__dirname, 'ziwei-mcp-server.ts')],
    outfile: stdioOut,
  });
  await build({
    ...common,
    entryPoints: [path.join(__dirname, 'ziwei-mcp-http.ts')],
    outfile: httpOut,
  });

  // 同步到 npm 发布目录
  fs.mkdirSync(pkgDist, { recursive: true });
  fs.copyFileSync(stdioOut, path.join(pkgDist, 'ziwei-mcp-server.bundle.cjs'));
  fs.copyFileSync(httpOut, path.join(pkgDist, 'ziwei-mcp-http.bundle.cjs'));

  // DSH / Cordis 原生插件入口（ESM，复用 core.ts，零子进程）
  await build({
    ...common,
    banner: undefined,
    entryPoints: [path.join(__dirname, 'dsh-plugin.ts')],
    outfile: path.join(__dirname, 'dsh', 'index.js'),
    format: 'esm',
  });
  fs.copyFileSync(
    path.join(root, 'skills', 'ziwei-doushu', 'SKILL.md'),
    path.join(__dirname, 'dsh', 'SKILL.md'),
  );

  console.log('[ziwei-mcp] 双产物构建完成:');
  console.log('  mcp/ziwei-mcp-server.bundle.cjs  (stdio)');
  console.log('  mcp/ziwei-mcp-http.bundle.cjs    (http/sse)');
  console.log('  已同步至 mcp/pkg/dist/（npm 发布用）');
  console.log('  mcp/dsh/index.js                 (DSH 原生插件)');
}

main().catch((e) => {
  console.error('[ziwei-mcp] 构建失败:', e);
  process.exit(1);
});
