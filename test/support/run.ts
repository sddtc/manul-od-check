// Run the command's main() in-process with a fake Open Dental and capture what it prints.
import { main } from '../../src/main.js';
import type { Deps, Io } from '../../src/main.js';
import { fakeClock } from './clock.js';
import { FAKE_CUSTOMER_KEY, FAKE_DEVELOPER_KEY, fakeOd } from './fake-od.js';
import type { FakeOd, FakeOdOptions } from './fake-od.js';

export interface RunResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly od: FakeOd;
  readonly sleeps: number[];
}

export interface RunOptions {
  readonly args?: readonly string[];
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly od?: FakeOdOptions;
  readonly tty?: boolean;
  readonly typed?: readonly string[];
  readonly prompts?: string[];
}

export async function runCommand(options: RunOptions = {}): Promise<RunResult> {
  const od = fakeOd(options.od);
  const clock = fakeClock();
  let stdout = '';
  let stderr = '';
  const typed = [...(options.typed ?? [])];
  const io: Io = {
    stdout: (t) => void (stdout += t),
    stderr: (t) => void (stderr += t),
    isTTY: options.tty ?? false,
    promptHidden: async (question) => {
      options.prompts?.push(question);
      return typed.shift() ?? '';
    },
  };
  const deps: Deps = { transport: od.transport, sleep: clock.sleep, now: clock.now };
  const env = options.env ?? { OD_DEVELOPER_KEY: FAKE_DEVELOPER_KEY, OD_CUSTOMER_KEY: FAKE_CUSTOMER_KEY };
  const code = await main(options.args ?? ['--mode', 'remote'], env, io, deps);
  return { code, stdout, stderr, od, sleeps: clock.sleeps };
}
