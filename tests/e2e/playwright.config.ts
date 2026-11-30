import { fileURLToPath } from 'node:url'
import { defineConfig } from '@playwright/test'

// 端到端：mock 构建 + 本机 Chrome。几个 worktree 同时跑时用 E2E_PORT 错开端口，用 E2E_WORKERS 调低进程数
const PORT = process.env.E2E_PORT ?? '4173'
// 配置里只认数字或百分比，环境变量给的“3”要转成数字
const WORKERS = process.env.E2E_WORKERS ?? '50%'

export default defineConfig({
  testDir: '.',
  timeout: 60_000,
  expect: { timeout: 5_000 },
  // 模拟接口在各个页面自己的 Service Worker 里，用例之间不共享数据，同一个文件里的也拆开并行跑。
  // 默认用一半的 CPU 核（16 核 8 个进程，92 项约 2 分钟，一个进程要 7 分钟）
  fullyParallel: true,
  workers: /^\d+$/.test(WORKERS) ? Number.parseInt(WORKERS, 10) : WORKERS,
  retries: 0,
  reporter: [['list']],
  outputDir: '../../test-results/e2e',
  use: {
    channel: 'chrome',
    headless: true,
    actionTimeout: 8_000,
    viewport: { width: 1366, height: 768 },
    baseURL: `http://127.0.0.1:${PORT}`,
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: `pnpm exec vite build --mode mock && pnpm exec vite preview --mode mock --port ${PORT} --strictPort`,
    cwd: fileURLToPath(new URL('../..', import.meta.url)),
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
