import { useState, type FormEvent } from 'react';
import { useMarketplace } from '../context/MarketplaceContext';
import { EXTERNAL_DELIVERY_APP_URL } from '../services/deliveryService';
import type { AppRoute } from '../types';
import { BrandLogo } from './BrandLogo';

interface FooterProps {
  navigate: (next: AppRoute) => void;
}

export function Footer({ navigate }: FooterProps) {
  const { settings, pushToast } = useMarketplace();
  const [email, setEmail] = useState('');

  const handleSubscribe = (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim().includes('@')) {
      pushToast('Please enter a valid email address.', 'error');
      return;
    }
    pushToast('Subscribed to weekly harvest alerts.', 'success');
    setEmail('');
  };

  return (
    <footer className="bg-forest-950 text-white mt-16">
      <div className="max-w-[1400px] mx-auto px-4 lg:px-6 py-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
        <div className="space-y-4">
          <BrandLogo light onClick={() => navigate({ page: 'home' })} />
          <p className="text-sm text-white/75 leading-relaxed max-w-xs">
            Connecting verified Indian farmers, FPOs, and spice collectives directly with kitchens across India.
          </p>
          <p className="text-xs text-white/60">
            {settings.supportEmail || 'support@agrimart.in'} · {settings.supportPhone || '+91 1800 120 4500'}
          </p>
        </div>

        <div>
          <h3 className="font-display text-sm font-semibold mb-4">Shop Categories</h3>
          <ul className="space-y-2.5 text-sm text-white/75">
            {[
              ['fresh-vegetables', 'Fresh Vegetables'],
              ['fresh-fruits', 'Fresh Fruits'],
              ['rice-and-grains', 'Rice and Grains'],
              ['millets', 'Millets'],
              ['spices', 'Spices'],
              ['dairy-products', 'Dairy Products'],
            ].map(([id, label]) => (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => navigate({ page: 'catalog', categoryId: id })}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  {label}
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="font-display text-sm font-semibold mb-4">Partner with AgriMart</h3>
          <ul className="space-y-2.5 text-sm text-white/75">
            <li>
              <button
                type="button"
                onClick={() => navigate({ page: 'register', roleType: 'farmer' })}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Register as a Farmer / Seller
              </button>
            </li>
            <li>
              <a
                href={EXTERNAL_DELIVERY_APP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-white transition-colors"
              >
                Delivery Agent Portal ↗
              </a>
            </li>
            <li>
              <button
                type="button"
                onClick={() => navigate({ page: 'login' })}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Common Sign In Portal
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => navigate({ page: 'customer' })}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Track Your Orders
              </button>
            </li>
          </ul>
        </div>

        <div>
          <h3 className="font-display text-sm font-semibold mb-3">Seasonal Harvest Updates</h3>
          <p className="text-sm text-white/70 mb-4">
            Receive notices when Alphonso mangoes, new-crop basmati, and forest honey arrive.
          </p>
          <form onSubmit={handleSubscribe} className="flex gap-2">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-lg bg-white/10 border border-white/15 text-sm text-white placeholder:text-white/50 focus:outline-none focus:border-harvest-400"
            />
            <button
              type="submit"
              className="px-4 py-2.5 rounded-lg bg-harvest-500 hover:bg-harvest-600 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Join
            </button>
          </form>
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="max-w-[1400px] mx-auto px-4 lg:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-white/60">
          <p>© {new Date().getFullYear()} AgriMart Marketplace. Direct-from-farm commerce across India.</p>
          <p>Transparent multi-vendor checkout · Protected payments</p>
        </div>
      </div>
    </footer>
  );
}
