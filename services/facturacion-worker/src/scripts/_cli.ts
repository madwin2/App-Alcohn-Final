import { banner, loadConfig, type ArcaConfig } from '../config.js';

export function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return undefined;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : '';
}

export function flag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

export async function run(fn: (cfg: ArcaConfig) => Promise<void>) {
  try {
    const cfg = loadConfig();
    console.log(banner(cfg));
    await fn(cfg);
  } catch (err) {
    console.error(`\n✖ ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  }
}
