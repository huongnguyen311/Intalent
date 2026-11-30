import type { DemoActions, Env, Get, Set } from './types';
import { logAudit } from './audit';

/** Prompts and email templates are stored and edited only; nothing in the demo executes them. */
export function promptActions(set: Set, get: Get, env: Env): Pick<DemoActions, 'updatePrompt'> {
  return {
    updatePrompt(id, patch) {
      const prompt = get().prompts.find((p) => p.id === id);
      if (!prompt) return false;
      const updatedAt = env.now();
      set((s) => ({ prompts: s.prompts.map((p) => (p.id === id ? { ...p, ...patch, updatedAt } : p)) }));
      logAudit(set, get, updatedAt, { type: 'config_updated', detail: `System config: ${prompt.name} (${Object.keys(patch).join(', ')})` });
      return true;
    },
  };
}
