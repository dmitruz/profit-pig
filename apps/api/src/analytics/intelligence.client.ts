import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { spawn } from 'node:child_process';

export interface WorkerResponse {
  ok: boolean;
  error?: string;
  formula_version?: string;
  [key: string]: unknown;
}

/**
 * Runs a calculation in the Python intelligence worker (`workers/intelligence`, module
 * `profit_analytics.cli`) over JSON stdin/stdout. Formulas live only there.
 *
 * INTELLIGENCE_PYTHON must be a Python with the package installed (`pip install -e workers/intelligence`).
 * It runs in isolated mode (-I): no PYTHON* env vars, no current directory on sys.path.
 *
 * Interim synchronous transport for the MVP; the PROFIT stack moves this to an SQS worker later.
 */
@Injectable()
export class IntelligenceClient {
  private readonly logger = new Logger(IntelligenceClient.name);
  private readonly python: string;
  private readonly timeoutMs: number;

  constructor(config: ConfigService) {
    this.python = config.getOrThrow<string>('INTELLIGENCE_PYTHON');
    this.timeoutMs = config.getOrThrow<number>('INTELLIGENCE_TIMEOUT_MS');
  }

  async run<T extends WorkerResponse>(
    request: Record<string, unknown>,
  ): Promise<T> {
    const started = performance.now();
    const { code, stdout, stderr } = await this.exec(JSON.stringify(request));
    this.logger.log('worker call', {
      command: request['command'],
      exitCode: code,
      durationMs: Math.round(performance.now() - started),
    });
    let parsed: WorkerResponse;
    try {
      parsed = JSON.parse(stdout) as WorkerResponse;
    } catch {
      this.logger.error(
        `Intelligence worker failed (exit ${code}): ${stderr.slice(0, 2000)}`,
      );
      throw new ServiceUnavailableException('Calculation service failed');
    }
    if (!parsed.ok)
      throw new UnprocessableEntityException(
        parsed.error ?? 'Calculation rejected',
      );
    return parsed as T;
  }

  /** Readiness probe: the worker starts and answers. Throws like `run` when it cannot. */
  async ping(): Promise<{ formulaVersion: string | undefined }> {
    const res = await this.run({ command: 'ping' });
    return { formulaVersion: res.formula_version };
  }

  private exec(
    input: string,
  ): Promise<{ code: number | null; stdout: string; stderr: string }> {
    return new Promise((resolve, reject) => {
      const child = spawn(this.python, ['-I', '-m', 'profit_analytics.cli'], {
        env: { PATH: process.env['PATH'] ?? '', PYTHONIOENCODING: 'utf-8' },
        stdio: ['pipe', 'pipe', 'pipe'],
        timeout: this.timeoutMs,
      });
      let stdout = '';
      let stderr = '';
      child.stdout.setEncoding('utf8').on('data', (c: string) => (stdout += c));
      child.stderr.setEncoding('utf8').on('data', (c: string) => (stderr += c));
      child.on('error', (err) => {
        this.logger.error(`Cannot start ${this.python}: ${err.message}`);
        reject(
          new ServiceUnavailableException('Calculation service unavailable'),
        );
      });
      child.on('close', (code) => resolve({ code, stdout, stderr }));
      child.stdin.end(input);
    });
  }
}
