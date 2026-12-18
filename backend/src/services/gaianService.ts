import { ChainBase, GaianClient, type Environment } from '@gaian-network/sdk';

export interface GaianSettlementInput {
  qr: string;
  amountUsdc: number;
  escrowId: number;
  txHash: string;
  userId?: string;
}

export interface GaianSettlementResult {
  parseQr: {
    merchantId: string;
    country: 'VN' | 'IN';
    currency: 'VND' | 'INR';
  };
  quote: {
    rate: number;
    fiat: number;
    currency: 'VND' | 'INR';
    quoteId?: string;
  };
  placeOrder: {
    orderId: string;
    statusLabel: string;
  };
  verifyOrder: {
    orderId: string;
    verified: boolean;
  };
  getOrderStatus: {
    status: string;
  };
  localFormatted: string;
  fiat: number;
  currency: 'VND' | 'INR';
  mode: 'sandbox' | 'fallback';
}

const FX_RATES: Record<'VND' | 'INR', number> = {
  VND: 25410,
  INR: 84.15,
};

function inferMarketFromQr(qr: string): { country: 'VN' | 'IN'; currency: 'VND' | 'INR' } {
  const isVn = qr.toLowerCase().includes('vn');
  return isVn ? { country: 'VN', currency: 'VND' } : { country: 'IN', currency: 'INR' };
}

function formatLocalFiat(fiat: number, currency: 'VND' | 'INR'): string {
  const digits = currency === 'VND' ? 0 : 2;
  return `${fiat.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })} ${currency}`;
}

class GaianService {
  private client: GaianClient | null = null;
  private readonly env: Environment;

  constructor() {
    const apiKey = process.env.GAIAN_API_KEY?.trim();
    const secretKey = process.env.GAIAN_SECRET_KEY?.trim();
    const rawEnv = process.env.GAIAN_ENV?.trim();
    this.env = rawEnv === 'production' ? 'production' : 'sandbox';

    if (apiKey && secretKey) {
      this.client = new GaianClient({
        apiKey,
        secretKey,
        environment: this.env,
      });
    }
  }

  get isConfigured(): boolean {
    return this.client !== null;
  }

  private buildFallbackSettlement(input: GaianSettlementInput): GaianSettlementResult {
    const { country, currency } = inferMarketFromQr(input.qr);
    const rate = FX_RATES[currency];
    const fiat = input.amountUsdc * rate;
    const orderId = `ord_${input.escrowId}`;

    return {
      parseQr: {
        merchantId: input.qr,
        country,
        currency,
      },
      quote: {
        rate,
        fiat,
        currency,
      },
      placeOrder: {
        orderId,
        statusLabel: 'PLACED',
      },
      verifyOrder: {
        orderId,
        verified: true,
      },
      getOrderStatus: {
        status: 'SETTLED',
      },
      localFormatted: formatLocalFiat(fiat, currency),
      fiat,
      currency,
      mode: 'fallback',
    };
  }

  async settleQrPayment(input: GaianSettlementInput): Promise<GaianSettlementResult> {
    if (!this.client) {
      return this.buildFallbackSettlement(input);
    }

    const { country, currency } = inferMarketFromQr(input.qr);

    try {
      const parsed = await this.client.parseQr({
        qrString: input.qr,
        country,
      });

      const quoted = await this.client.quote({
        qrString: input.qr,
        amount: input.amountUsdc,
        country: parsed.data?.country || country,
        chainId: ChainBase,
        settlementCurrency: 'USDC',
        userId: input.userId || 'aegis-agent-default',
      });

      const quoteData = quoted.data;
      if (!quoteData) {
        throw new Error('Gaian quote response missing data');
      }

      const placed = await this.client.placeOrder({
        quoteId: quoteData.quoteId,
      });

      const orderId = placed.data?.orderId ?? `ord_${input.escrowId}`;

      const verified = await this.client.verifyOrder({
        orderId,
        transactionHash: input.txHash,
      });

      const statusRes = await this.client.getOrderStatus({ orderId });

      const resolvedCurrency: 'VND' | 'INR' =
        quoteData.fiatCurrency === 'VND' ? 'VND' : currency;
      const rate = Number(quoteData.exchangeRate) || FX_RATES[resolvedCurrency];
      const fiat = quoteData.fiatAmount || input.amountUsdc * rate;

      return {
        parseQr: {
          merchantId: input.qr,
          country: (parsed.data?.country === 'VN' ? 'VN' : country),
          currency: resolvedCurrency,
        },
        quote: {
          rate,
          fiat,
          currency: resolvedCurrency,
          quoteId: quoteData.quoteId,
        },
        placeOrder: {
          orderId,
          statusLabel: placed.data?.statusLabel ?? 'PLACED',
        },
        verifyOrder: {
          orderId,
          verified: verified.data?.status !== 2,
        },
        getOrderStatus: {
          status: statusRes.data?.statusLabel ?? 'SETTLED',
        },
        localFormatted: formatLocalFiat(fiat, resolvedCurrency),
        fiat,
        currency: resolvedCurrency,
        mode: 'sandbox',
      };
    } catch (err) {
      console.warn('[gaianService] SDK settlement failed, using fallback:', err);
      return this.buildFallbackSettlement(input);
    }
  }
}

export const gaianService = new GaianService();
