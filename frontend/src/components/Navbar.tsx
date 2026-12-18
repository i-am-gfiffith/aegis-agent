import { NAV_TABS } from '../lib/aegisEngine';
import { shortAddress } from '../lib/stellar';
import type { NavTab } from '../types/aegis';
import { BTN_OUTLINE_CLASS, TabBar, badgeClass } from './ui';

interface NavbarProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  wallet: string;
  onFundTestnet: () => void;
  onConnectWallet: () => void;
}

export function Navbar({
  activeTab,
  onTabChange,
  wallet,
  onFundTestnet,
  onConnectWallet,
}: NavbarProps) {
  return (
    <header className="border-b border-line h-14">
      <div className="max-w-[1120px] mx-auto px-6 h-full flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <span className="font-medium">AegisAgent</span>
          <span className={badgeClass('bg-hover text-muted border border-line')}>Testnet</span>
        </div>

        <TabBar
          items={NAV_TABS}
          value={activeTab}
          onChange={onTabChange}
          className="h-14 gap-6"
          btnClass="h-14"
        />

        <div className="flex items-center gap-2">
          <button className={BTN_OUTLINE_CLASS} onClick={onFundTestnet}>
            Fund Testnet
          </button>
          <button className={`${BTN_OUTLINE_CLASS} num`} onClick={onConnectWallet}>
            {wallet ? shortAddress(wallet) : 'Connect wallet'}
          </button>
        </div>
      </div>
    </header>
  );
}
