import os from 'node:os';
import path from 'node:path';

export const DEBUG_PID_FILE = path.join(os.tmpdir(), 'bpt-scm-debug.pid');
