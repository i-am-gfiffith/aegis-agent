import { isConnected, requestAccess } from '@stellar/freighter-api';
import { StrKey } from '@stellar/stellar-sdk';

export function shortAddress(address: string): string {
  return address.length > 10 ? `${address.slice(0, 1)}...${address.slice(-4)}` : address;
}

function formatFreighterError(err: unknown): string {
  if (typeof err === 'string') return err;
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.length > 0) return msg;
  }
  return String(err);
}

export async function connectWallet(): Promise<string> {
  const status = await isConnected();
  if (!status.isConnected) {
    throw new Error('Freighter not detected. Install the extension and retry.');
  }

  const access = await requestAccess();
  if (access.error) {
    throw new Error(formatFreighterError(access.error));
  }

  if (!StrKey.isValidEd25519PublicKey(access.address)) {
    throw new Error('Invalid address returned by wallet');
  }

  return access.address;
}

export async function fundTestnetAccount(address: string): Promise<void> {
  if (!StrKey.isValidEd25519PublicKey(address)) {
    throw new Error('Connect a wallet first');
  }

  const response = await fetch(
    `https://friendbot.stellar.org?addr=${encodeURIComponent(address)}`
  );
  if (!response.ok) {
    throw new Error('Friendbot declined (account may already be funded)');
  }
}
