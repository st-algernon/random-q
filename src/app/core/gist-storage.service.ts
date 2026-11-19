import { Injectable, computed, effect, signal } from '@angular/core';

const TOKEN_KEY = 'randomq.gistToken';
const GIST_ID_KEY = 'randomq.gistId';
const FILE_NAME = 'randomq-data.json';
const GIST_API = 'https://api.github.com/gists';

export interface GistPayload {
  questions: unknown[];
}

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

function readLocal(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLocal(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // storage unavailable — silently ignore
  }
}

async function describeError(res: Response): Promise<string> {
  if (res.status === 401) return 'Invalid or expired token.';
  if (res.status === 404) return 'Gist not found — check the ID and that the token has "gist" scope.';
  try {
    const body = (await res.json()) as { message?: string };
    return body.message ?? `GitHub API error (${res.status}).`;
  } catch {
    return `GitHub API error (${res.status}).`;
  }
}

/** Persists app data to a private GitHub Gist, so it survives local browser data loss. */
@Injectable({ providedIn: 'root' })
export class GistStorage {
  readonly token = signal<string | null>(readLocal(TOKEN_KEY));
  readonly gistId = signal<string | null>(readLocal(GIST_ID_KEY));
  readonly connected = computed(() => !!this.token() && !!this.gistId());
  readonly status = signal<SyncStatus>('idle');
  readonly lastError = signal<string | null>(null);

  constructor() {
    effect(() => writeLocal(TOKEN_KEY, this.token()));
    effect(() => writeLocal(GIST_ID_KEY, this.gistId()));
  }

  get gistUrl(): string | null {
    const id = this.gistId();
    return id ? `https://gist.github.com/${id}` : null;
  }

  private headers(token: string): HeadersInit {
    return {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
    };
  }

  /** Creates a new private gist seeded with `payload`, and connects to it. */
  async connectNew(token: string, payload: GistPayload): Promise<{ ok: boolean; error?: string }> {
    this.status.set('syncing');
    try {
      const res = await fetch(GIST_API, {
        method: 'POST',
        headers: this.headers(token),
        body: JSON.stringify({
          description: 'random-q — interview practice question data',
          public: false,
          files: { [FILE_NAME]: { content: JSON.stringify(payload, null, 2) } },
        }),
      });
      if (!res.ok) {
        const error = await describeError(res);
        this.status.set('error');
        this.lastError.set(error);
        return { ok: false, error };
      }
      const json = (await res.json()) as { id: string };
      this.token.set(token);
      this.gistId.set(json.id);
      this.status.set('synced');
      this.lastError.set(null);
      return { ok: true };
    } catch {
      this.status.set('error');
      this.lastError.set('Network error — could not reach GitHub.');
      return { ok: false, error: 'Network error — could not reach GitHub.' };
    }
  }

  /** Connects to an existing gist and returns its stored data, if any. */
  async connectExisting(
    token: string,
    gistId: string,
  ): Promise<{ ok: boolean; error?: string; data?: GistPayload }> {
    this.status.set('syncing');
    try {
      const res = await fetch(`${GIST_API}/${gistId}`, { headers: this.headers(token) });
      if (!res.ok) {
        const error = await describeError(res);
        this.status.set('error');
        this.lastError.set(error);
        return { ok: false, error };
      }
      const json = (await res.json()) as { files?: Record<string, { content: string }> };
      const file = json.files?.[FILE_NAME];
      const data = file ? (JSON.parse(file.content) as GistPayload) : undefined;
      this.token.set(token);
      this.gistId.set(gistId);
      this.status.set('synced');
      this.lastError.set(null);
      return { ok: true, data };
    } catch {
      this.status.set('error');
      this.lastError.set('Network error — could not reach GitHub.');
      return { ok: false, error: 'Network error — could not reach GitHub.' };
    }
  }

  async load(): Promise<GistPayload | null> {
    const token = this.token();
    const id = this.gistId();
    if (!token || !id) return null;
    try {
      const res = await fetch(`${GIST_API}/${id}`, { headers: this.headers(token) });
      if (!res.ok) {
        this.status.set('error');
        this.lastError.set(await describeError(res));
        return null;
      }
      const json = (await res.json()) as { files?: Record<string, { content: string }> };
      const file = json.files?.[FILE_NAME];
      if (!file) return null;
      this.status.set('synced');
      this.lastError.set(null);
      return JSON.parse(file.content) as GistPayload;
    } catch {
      this.status.set('error');
      this.lastError.set('Network error — could not reach GitHub.');
      return null;
    }
  }

  async save(payload: GistPayload): Promise<void> {
    const token = this.token();
    const id = this.gistId();
    if (!token || !id) return;
    this.status.set('syncing');
    try {
      const res = await fetch(`${GIST_API}/${id}`, {
        method: 'PATCH',
        headers: this.headers(token),
        body: JSON.stringify({ files: { [FILE_NAME]: { content: JSON.stringify(payload, null, 2) } } }),
      });
      if (!res.ok) {
        this.status.set('error');
        this.lastError.set(await describeError(res));
        return;
      }
      this.status.set('synced');
      this.lastError.set(null);
    } catch {
      this.status.set('error');
      this.lastError.set('Network error — could not reach GitHub.');
    }
  }

  /** Forgets the local token/gist id. Does not delete the gist itself. */
  disconnect(): void {
    this.token.set(null);
    this.gistId.set(null);
    this.status.set('idle');
    this.lastError.set(null);
  }
}
