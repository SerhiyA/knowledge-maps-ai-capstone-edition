export class Logger {
  constructor(private opts: { prefix?: string } | string = {}) {}

  private get prefix() {
    return typeof this.opts === 'string' ? this.opts : this.opts.prefix || 'app';
  }

  child(prefix: string) {
    return new Logger(`${this.prefix}:${prefix}`);
  }

  debug(...args: unknown[]) { console.debug(`[${this.prefix}]`, ...args); }
  info(...args: unknown[]) { console.info(`[${this.prefix}]`, ...args); }
  warn(...args: unknown[]) { console.warn(`[${this.prefix}]`, ...args); }
  error(...args: unknown[]) { console.error(`[${this.prefix}]`, ...args); }
}

export default new Logger('app');
