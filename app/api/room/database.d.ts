declare module "cloudflare:workers" {
  interface Statement {
    bind(...values: (string | number)[]): Statement;
    all(): Promise<{ results: Record<string, unknown>[] }>;
    run(): Promise<{ meta: { changes: number } }>;
  }
  export const env: { DB: { prepare(sql: string): Statement } };
}
