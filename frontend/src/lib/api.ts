import type {
  Agent,
  EscrowRecord,
  ExecutionStep,
  Policy,
  TaskDispatchInput,
  TaskDispatchResult,
} from '../types/aegis';
import { runSimulatedTask } from './aegisEngine';

const TASK_TIMEOUT_MS = 30_000;
const DEFAULT_TIMEOUT_MS = 6_000;

function getApiBaseUrl(): string {
  const raw = import.meta.env.VITE_API_URL;
  return typeof raw === 'string' ? raw.trim().replace(/\/+$/, '') : '';
}

function isNetworkFailure(err: unknown): boolean {
  return err instanceof TypeError;
}

async function extractErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: unknown } | null;
    if (body && typeof body.error === 'string' && body.error.trim()) {
      return body.error;
    }
  } catch {
    // Ignore non-JSON error body
  }
  return `Backend returned ${response.status}`;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  timeoutMessage: string
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(timeoutMessage);
    }
    throw err;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export async function fetchAgents(): Promise<{
  agents: Agent[];
  spentToday: Record<string, number>;
} | null> {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) return null;

  try {
    const response = await fetchWithTimeout(
      `${baseUrl}/api/agents`,
      { method: 'GET' },
      DEFAULT_TIMEOUT_MS,
      'Timed out fetching agents'
    );
    if (!response.ok) return null;
    const data = (await response.json()) as {
      agents?: Agent[];
      spentToday?: Record<string, number>;
    };
    if (!Array.isArray(data.agents) || !data.spentToday) return null;
    return { agents: data.agents, spentToday: data.spentToday };
  } catch {
    return null;
  }
}

export async function fetchPolicy(): Promise<Policy | null> {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) return null;

  try {
    const response = await fetchWithTimeout(
      `${baseUrl}/api/policies`,
      { method: 'GET' },
      DEFAULT_TIMEOUT_MS,
      'Timed out fetching policy'
    );
    if (!response.ok) return null;
    const data = (await response.json()) as { policy?: Policy };
    return data.policy ?? null;
  } catch {
    return null;
  }
}

export async function fetchEscrows(): Promise<EscrowRecord[] | null> {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) return null;

  try {
    const response = await fetchWithTimeout(
      `${baseUrl}/api/escrows`,
      { method: 'GET' },
      DEFAULT_TIMEOUT_MS,
      'Timed out fetching escrows'
    );
    if (!response.ok) return null;
    const data = (await response.json()) as { escrows?: EscrowRecord[] };
    return Array.isArray(data.escrows) ? data.escrows : null;
  } catch {
    return null;
  }
}

export async function createAgent(name: string): Promise<Agent | null> {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) {
    return null;
  }

  let response: Response;
  try {
    response = await fetchWithTimeout(
      `${baseUrl}/api/agents`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      },
      DEFAULT_TIMEOUT_MS,
      'Timed out creating agent'
    );
  } catch (err) {
    if (isNetworkFailure(err)) {
      return null;
    }
    throw err;
  }

  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }

  const data = (await response.json()) as { agent?: Agent };
  if (!data.agent) {
    throw new Error('Unexpected backend response creating agent');
  }
  return data.agent;
}

export async function freezeAgent(
  agentId: string,
  frozen: boolean
): Promise<{ persistedRemote: boolean; agent?: Agent }> {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) {
    return { persistedRemote: false };
  }

  let response: Response;
  try {
    response = await fetchWithTimeout(
      `${baseUrl}/api/agents/${encodeURIComponent(agentId)}/freeze`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ frozen }),
      },
      DEFAULT_TIMEOUT_MS,
      'Timed out updating agent freeze state'
    );
  } catch (err) {
    if (isNetworkFailure(err)) {
      return { persistedRemote: false };
    }
    throw err;
  }

  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }

  const data = (await response.json()) as { agent?: Agent };
  return { persistedRemote: true, agent: data.agent };
}

export async function clawbackEscrow(
  escrowId: number
): Promise<{ persistedRemote: boolean; escrow?: EscrowRecord }> {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) {
    return { persistedRemote: false };
  }

  let response: Response;
  try {
    response = await fetchWithTimeout(
      `${baseUrl}/api/escrows/${escrowId}/clawback`,
      { method: 'POST' },
      TASK_TIMEOUT_MS,
      'Timed out executing Soroban clawback'
    );
  } catch (err) {
    if (isNetworkFailure(err)) {
      return { persistedRemote: false };
    }
    throw err;
  }

  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }

  const data = (await response.json()) as { escrow?: EscrowRecord };
  return { persistedRemote: true, escrow: data.escrow };
}

export async function dispatchAgentTask(
  input: TaskDispatchInput,
  onStep: (steps: ExecutionStep[]) => void
): Promise<TaskDispatchResult> {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) {
    return runSimulatedTask(input, onStep);
  }

  let response: Response;
  try {
    response = await fetchWithTimeout(
      `${baseUrl}/api/tasks`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      },
      TASK_TIMEOUT_MS,
      'Backend request timed out after 30s waiting for confirmation'
    );
  } catch (err) {
    if (isNetworkFailure(err)) {
      return runSimulatedTask(input, onStep);
    }
    throw err;
  }

  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }

  const data = (await response.json()) as Partial<TaskDispatchResult>;
  if (!Array.isArray(data.steps) || !data.phase) {
    throw new Error('Unexpected backend response shape');
  }

  onStep(data.steps);
  return data as TaskDispatchResult;
}

export async function savePolicy(policy: Policy): Promise<{ persistedRemote: boolean }> {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) {
    return { persistedRemote: false };
  }

  let response: Response;
  try {
    response = await fetchWithTimeout(
      `${baseUrl}/api/policies`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(policy),
      },
      DEFAULT_TIMEOUT_MS,
      'Timed out saving policy'
    );
  } catch (err) {
    if (isNetworkFailure(err)) {
      return { persistedRemote: false };
    }
    throw err;
  }

  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }

  return { persistedRemote: true };
}
