import type { E2EConfig } from 'e2e';
import { web } from '@e2e-dev/web';
export default {
 tests: 'tests/**/*.e2e.ts',
 targets: [{name:'local-chromium',engine:web(),app:{url:'http://127.0.0.1:0/api/health',command:{executable:'../.venv-tester-army/bin/python',args:['scripts/tester-server.py'],env:{PORT:'{port}',PYTHONDONTWRITEBYTECODE:'1'},log:'.e2e/logs/app.log'}}}],
 cleanupTimeout:60000,workers:1,retries:0,cache:'off',trace:'retain-on-failure',
} satisfies E2EConfig;
