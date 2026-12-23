export type ToolApi = {
  couple(data: { id: string }, version: number): Promise<{ ok: true; version: number } | { ok: false; reason: string }>;
  config(data: unknown): Promise<{ ok: boolean }>;
  lesson(id: string, data: unknown): Promise<{ ok: boolean }>;
  course(no: string): Promise<unknown[] | null>;
  setCourse(no: string, side: string, open: boolean, person: string | null): Promise<boolean>;
  document(id: string): Promise<boolean>;
  saving(on: boolean): void;
  reload(): void;
};
export function mountTool(root: HTMLElement, init: Record<string, unknown>, api: ToolApi): () => void;
