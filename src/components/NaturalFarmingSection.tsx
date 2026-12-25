import { ArrowRight, Handshake, Leaf, ShieldCheck, Sprout, Sun } from 'lucide-react';
import {
  FloatingProduceIllustration,
  GrowingSeedling,
  ScrollReveal,
} from './NaturalMotion';

interface NaturalFarmingSectionProps {
  onExploreOrganic: () => void;
}

const PILLARS = [
  {
    Icon: Sprout,
    title: 'Soil Health',
    description:
      'Living soils enriched with natural compost, crop rotation, and zero harsh synthetic runoff preserve long-term fertility.',
  },
  {
    Icon: Sun,
    title: 'Fresh Farm Produce',
    description:
      'Harvested close to peak ripeness and packed carefully at the farm gate so aroma, texture, and nutrition stay intact.',
  },
  {
    Icon: Leaf,
    title: 'Sustainable Agriculture',
    description:
      'Water-wise irrigation, intercropping, and native heirloom seeds protect local biodiversity season after season.',
  },
  {
    Icon: Handshake,
    title: 'Direct Farmer-to-Customer Connection',
    description:
      'Every order supports independent Indian farmers and FPOs directly, shortening supply chains and keeping pricing fair.',
  },
  {
    Icon: ShieldCheck,
    title: 'Responsible Farming Practices',
    description:
      'Sellers pass KYC verification and label listings transparently—organic tags appear only where product data supports them.',
  },
];

export function NaturalFarmingSection({ onExploreOrganic }: NaturalFarmingSectionProps) {
  return (
    <section
      className="relative rounded-3xl bg-earth-100 border border-earth-200 overflow-hidden px-6 py-12 sm:px-10 lg:px-14 lg:py-16"
      aria-labelledby="natural-farming-heading"
    >
      <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-10 lg:gap-14 items-center">
        {/* Left Visual Column with Growing Seedling Animation */}
        <ScrollReveal className="flex flex-col items-center text-center space-y-5">
          <div className="w-full rounded-2xl bg-white/80 border border-border-hairline p-6 shadow-sm">
            <GrowingSeedling />
            <div className="mt-4 pt-4 border-t border-border-hairline">
              <FloatingProduceIllustration />
            </div>
          </div>
          <p className="text-xs font-medium text-charcoal-700 max-w-xs">
            Nurturing soil, crops, and rural livelihoods together through transparent direct trade.
          </p>
        </ScrollReveal>

        {/* Right Content Column */}
        <div className="space-y-7">
          <ScrollReveal>
            <p className="text-xs font-semibold text-fresh-600 tracking-wide">
              Our Farming Philosophy
            </p>
            <h2
              id="natural-farming-heading"
              className="font-display text-2xl sm:text-4xl font-bold text-forest-900 mt-1.5 leading-tight"
            >
              Why Choose Natural Farming?
            </h2>
            <p className="text-sm sm:text-base text-charcoal-700 mt-2.5 max-w-2xl leading-relaxed">
              Healthy harvests begin with healthy earth. AgriMart connects households with growers committed to thoughtful cultivation and honest farm-to-kitchen delivery.
            </p>
          </ScrollReveal>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {PILLARS.map(({ Icon, title, description }, index) => (
              <ScrollReveal
                key={title}
                delay={index * 0.06}
                className={index === PILLARS.length - 1 ? 'sm:col-span-2' : ''}
              >
                <div className="h-full p-5 rounded-2xl bg-white border border-border-hairline hover:border-leaf-500 transition-colors duration-200 flex items-start gap-3.5 shadow-[0_2px_10px_rgba(23,77,50,0.04)]">
                  <div className="w-10 h-10 rounded-xl bg-mint-100 text-forest-900 flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5 text-fresh-600" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-sm sm:text-[15px] font-bold text-forest-900">
                      {title}
                    </h3>
                    <p className="text-xs sm:text-sm text-charcoal-500 mt-1 leading-relaxed">
                      {description}
                    </p>
                  </div>
                </div>
              </ScrollReveal>
            ))}
          </div>

          <ScrollReveal delay={0.25}>
            <button
              type="button"
              onClick={onExploreOrganic}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-forest-900 hover:bg-forest-800 text-white text-sm font-semibold transition-all duration-150 active:scale-[0.98] cursor-pointer"
            >
              Explore Organic Listings
              <ArrowRight className="w-4 h-4 text-harvest-400" />
            </button>
          </ScrollReveal>
        </div>
      </div>
    </section>
  );
}
