import crypto from 'node:crypto';
import {
  Address,
  BASE_FEE,
  Contract,
  Keypair,
  Networks,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import { fnv32 } from '../state.js';

export interface LockEscrowParams {
  escrowIdHint: number;
  owner: string;
  agent: string;
  merchant: string;
  amountUsdc: number;
  maxCapUsdc: number;
  proofHashHex: string;
  durationSecs?: number;
  signerKeypair?: Keypair;
}

export interface SorobanTxResult {
  escrowId: number;
  txHash: string;
  explorerUrl: string;
  mode: 'testnet' | 'simulation';
}

const DEFAULT_RPC_URL = 'https://soroban-testnet.stellar.org';
const DEFAULT_USDC_SAC = 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA';

function toStroops(amountUsdc: number): bigint {
  return BigInt(Math.round(amountUsdc * 10_000_000));
}

function normalizeProofBytes32(proofHashHex: string): Buffer {
  const clean = proofHashHex.replace(/^0x/i, '');
  if (/^[0-9a-fA-F]{64}$/.test(clean)) {
    return Buffer.from(clean, 'hex');
  }
  return crypto.createHash('sha256').update(proofHashHex).digest();
}

function deterministicTxHash(seed: string): string {
  return (
    fnv32(seed + 'tx1') +
    fnv32(seed + 'tx2') +
    fnv32(seed + 'tx3') +
    fnv32(seed + 'tx4') +
    fnv32(seed + 'tx5') +
    fnv32(seed + 'tx6') +
    fnv32(seed + 'tx7') +
    fnv32(seed + 'tx8')
  );
}

function explorerTxUrl(txHash: string): string {
  return `https://stellar.expert/explorer/testnet/tx/${txHash}`;
}

function resolveStellarAddress(candidate: string, fallback: string): Address {
  if (StrKey.isValidEd25519PublicKey(candidate) || StrKey.isValidContract(candidate)) {
    return new Address(candidate);
  }
  return new Address(fallback);
}

class SorobanService {
  private readonly rpcUrl: string;
  private readonly networkPassphrase: string;
  private readonly contractId: string;
  private readonly usdcSacAddress: string;
  private readonly server: rpc.Server | null;
  private readonly deployerKeypair: Keypair | null;

  constructor() {
    this.rpcUrl = process.env.STELLAR_RPC_URL?.trim() || DEFAULT_RPC_URL;
    this.networkPassphrase =
      process.env.STELLAR_NETWORK_PASSPHRASE?.trim() || Networks.TESTNET;
    this.contractId = process.env.SOROBAN_CONTRACT_ID?.trim() || '';
    this.usdcSacAddress = process.env.USDC_SAC_ADDRESS?.trim() || DEFAULT_USDC_SAC;

    const secret = process.env.DEPLOYER_SECRET_KEY?.trim();
    if (this.contractId && secret) {
      this.server = new rpc.Server(this.rpcUrl);
      this.deployerKeypair = Keypair.fromSecret(secret);
    } else {
      this.server = null;
      this.deployerKeypair = null;
    }
  }

  get isConfigured(): boolean {
    return this.server !== null && this.deployerKeypair !== null && this.contractId.length > 0;
  }

  private async invokeContract(
    method: string,
    buildArgs: (signer: Keypair) => xdr.ScVal[],
    fallbackSeed: string,
    fallbackEscrowId: number,
    signerKeypair?: Keypair
  ): Promise<SorobanTxResult> {
    if (!this.server || !this.deployerKeypair || !this.contractId) {
      const txHash = deterministicTxHash(fallbackSeed);
      return {
        escrowId: fallbackEscrowId,
        txHash,
        explorerUrl: explorerTxUrl(txHash),
        mode: 'simulation',
      };
    }

    const server = this.server;
    const deployerKeypair = this.deployerKeypair;
    const activeSigner = signerKeypair ?? deployerKeypair;
    const args = buildArgs(activeSigner);
    const account = await server.getAccount(deployerKeypair.publicKey());
    const contract = new Contract(this.contractId);

    const tx = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: this.networkPassphrase,
    })
      .addOperation(contract.call(method, ...args))
      .setTimeout(30)
      .build();

    let sim: rpc.Api.SimulateTransactionResponse;
    let assembled: ReturnType<TransactionBuilder['build']>;
    try {
      sim = await server.simulateTransaction(tx);
      if (rpc.Api.isSimulationError(sim)) {
        throw new Error(`Soroban simulation failed for ${method}: ${sim.error}`);
      }
      assembled = rpc.assembleTransaction(tx, sim).build();
    } catch (err) {
      let rawSimSummary: Record<string, unknown> | undefined;
      try {
        const rawSim = await server._simulateTransaction(tx);
        rawSimSummary = {
          latestLedger: rawSim.latestLedger,
          error: rawSim.error,
          resultsCount: rawSim.results?.length ?? 0,
          hasTransactionData: Boolean(rawSim.transactionData),
        };
      } catch {
        // Ignore secondary diagnostic fetch errors
      }
      console.error(`[sorobanService] simulation/assemble failed for ${method}:`, {
        rawSimSummary,
        stack: err instanceof Error ? err.stack : String(err),
      });
      throw err;
    }

    const simRetval = rpc.Api.isSimulationSuccess(sim) ? sim.result?.retval : undefined;

    assembled.sign(deployerKeypair);
    if (activeSigner.publicKey() !== deployerKeypair.publicKey()) {
      assembled.sign(activeSigner);
    }

    const sendRes = await server.sendTransaction(assembled);
    if (sendRes.status === 'ERROR') {
      throw new Error(`Soroban sendTransaction rejected for ${method}`);
    }

    const fetchTxState = async (): Promise<{ status: string; returnValue?: xdr.ScVal }> => {
      try {
        const parsed = await server.getTransaction(sendRes.hash);
        return {
          status: parsed.status,
          returnValue: parsed.status === 'SUCCESS' ? parsed.returnValue : undefined,
        };
      } catch (err) {
        const raw = await server._getTransaction(sendRes.hash);
        console.error(`[sorobanService] getTransaction XDR parse failed for ${method} (${sendRes.hash}):`, {
          status: raw.status,
          hasResultMetaXdr: Boolean(raw.resultMetaXdr),
          stack: err instanceof Error ? err.stack : String(err),
        });

        let returnValue: xdr.ScVal | undefined;
        if (raw.status === 'SUCCESS' && raw.resultMetaXdr) {
          try {
            const meta = xdr.TransactionMeta.fromXDR(raw.resultMetaXdr, 'base64');
            if (meta.type === 'v3') {
              returnValue = meta.v3.sorobanMeta?.returnValue;
            } else if (meta.type === 'v4') {
              returnValue = meta.v4.sorobanMeta?.returnValue ?? undefined;
            }
          } catch (metaErr) {
            console.warn(`[sorobanService] resultMetaXdr fallback decode skipped for ${method}:`, {
              status: raw.status,
              stack: metaErr instanceof Error ? metaErr.stack : String(metaErr),
            });
          }
        }
        return { status: raw.status, returnValue };
      }
    };

    let finalRes = await fetchTxState();
    for (let attempt = 0; attempt < 15 && finalRes.status === 'NOT_FOUND'; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      finalRes = await fetchTxState();
    }

    if (finalRes.status === 'NOT_FOUND') {
      throw new Error(`Soroban transaction ${sendRes.hash} timed out awaiting confirmation`);
    }
    if (finalRes.status === 'FAILED') {
      throw new Error(`Soroban transaction ${sendRes.hash} failed on-chain`);
    }

    let escrowId = fallbackEscrowId;
    const candidateReturnVal = finalRes.returnValue ?? simRetval;
    if (finalRes.status === 'SUCCESS' && candidateReturnVal) {
      try {
        if (candidateReturnVal.type === 'scvVoid') {
          // No return value (e.g. release_to_merchant, clawback)
        } else if (candidateReturnVal.type === 'scvU64') {
          escrowId = Number(candidateReturnVal.u64);
        } else {
          const decoded = scValToNative(candidateReturnVal);
          if (typeof decoded === 'number' || typeof decoded === 'bigint') {
            escrowId = Number(decoded);
          }
        }
      } catch (err) {
        console.error(`[sorobanService] returnValue decode failed for ${method} (${sendRes.hash}):`, {
          status: finalRes.status,
          returnValue: candidateReturnVal,
          stack: err instanceof Error ? err.stack : String(err),
        });
      }
    }

    return {
      escrowId,
      txHash: sendRes.hash,
      explorerUrl: explorerTxUrl(sendRes.hash),
      mode: 'testnet',
    };
  }

  async lockTaskEscrow(params: LockEscrowParams): Promise<SorobanTxResult> {
    return this.invokeContract(
      'lock_task_escrow',
      (signer) => {
        const proofBuf = normalizeProofBytes32(params.proofHashHex);
        const signerAddr = signer.publicKey();
        return [
          new Address(signerAddr).toScVal(),
          new Address(signerAddr).toScVal(),
          resolveStellarAddress(params.merchant, signerAddr).toScVal(),
          new Address(this.usdcSacAddress).toScVal(),
          nativeToScVal(toStroops(params.amountUsdc), { type: 'i128' }),
          nativeToScVal(toStroops(params.maxCapUsdc), { type: 'i128' }),
          nativeToScVal(proofBuf, { type: 'bytes' }),
          nativeToScVal(BigInt(params.durationSecs ?? 3600), { type: 'u64' }),
        ];
      },
      params.proofHashHex,
      params.escrowIdHint,
      params.signerKeypair
    );
  }

  async releaseToMerchant(
    escrowId: number,
    proofHashHex: string,
    signerKeypair?: Keypair
  ): Promise<SorobanTxResult> {
    return this.invokeContract(
      'release_to_merchant',
      () => [
        nativeToScVal(BigInt(escrowId), { type: 'u64' }),
        nativeToScVal(normalizeProofBytes32(proofHashHex), { type: 'bytes' }),
      ],
      `release:${escrowId}:${proofHashHex}`,
      escrowId,
      signerKeypair
    );
  }

  async clawback(escrowId: number, signerKeypair?: Keypair): Promise<SorobanTxResult> {
    return this.invokeContract(
      'clawback',
      () => [nativeToScVal(BigInt(escrowId), { type: 'u64' })],
      `clawback:${escrowId}`,
      escrowId,
      signerKeypair
    );
  }
}

export const sorobanService = new SorobanService();
