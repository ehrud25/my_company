import { existsSync } from 'node:fs';
import express from 'express';
import { createApp } from './index';
import { loadConfig } from './config';
import { loadEmployees } from './employees';
import { clientsFromConfig, createRouter } from './llm/router';
import { collectNews, loadFeeds } from './news';
import { runMeeting } from './meeting';

// 키 파일은 서버 프로세스만 읽는다 (에이전트는 읽지 않음)
if (existsSync('.env')) process.loadEnvFile('.env');
const cfg = loadConfig();
if (!cfg.anthropicKey && !cfg.geminiKey) console.warn('API 키가 없습니다. .env에 ANTHROPIC_API_KEY 또는 GEMINI_API_KEY를 입력하세요. 회의 시작 시 오류가 표시됩니다.');

let totalCalls = 0;
const app = createApp({
  inboxDir: 'be/data/inbox',
  employees: loadEmployees(),
  usage: () => totalCalls,
  meeting: async (emit) => {
    const router = createRouter(cfg, clientsFromConfig(cfg)); // 회의마다 호출 상한 초기화
    try {
      return await runMeeting({ employees: loadEmployees(), router, collect: () => collectNews(loadFeeds()) }, emit);
    } finally {
      totalCalls += router.calls();
    }
  },
});
if (existsSync('dist')) app.use(express.static('dist'));

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => console.log(`my_company server: http://localhost:${port}`));
