import { existsSync } from 'node:fs';
import { createApp } from './index';

// 키 파일은 서버 프로세스만 읽는다 (에이전트는 읽지 않음)
if (existsSync('.env')) process.loadEnvFile('.env');
const port = Number(process.env.PORT ?? 3000);
createApp().listen(port, () => console.log(`my_company server: http://localhost:${port}`));
