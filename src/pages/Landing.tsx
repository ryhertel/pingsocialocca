import { useAnalytics } from '@/hooks/useAnalytics';
import { LandingNav } from '@/components/landing/LandingNav';
import { HeroSection } from '@/components/landing/HeroSection';
import { ReadoutStrip } from '@/components/landing/ReadoutStrip';
import { ReactionsSection } from '@/components/landing/ReactionsSection';
import { HowItWorksSection } from '@/components/landing/HowItWorksSection';
import { FeaturesSection } from '@/components/landing/FeaturesSection';
import { IntegrationsSection } from '@/components/landing/IntegrationsSection';
import { SchemaSection } from '@/components/landing/SchemaSection';
import { DemoCtaSection, FinalCtaSection } from '@/components/landing/CtaSections';
import { ShareSection } from '@/components/landing/ShareSection';
import { LandingFooter } from '@/components/landing/LandingFooter';

export default function Landing() {
  useAnalytics();

  return (
    <div className="min-h-screen bg-background text-foreground overflow-x-hidden transition-colors [transition-duration:400ms] ease-in-out motion-reduce:transition-none">
      <LandingNav />
      <HeroSection />
      <ReadoutStrip />
      <ReactionsSection />
      <HowItWorksSection />
      <IntegrationsSection />
      <FeaturesSection />
      <SchemaSection />
      <DemoCtaSection />
      <ShareSection />
      <FinalCtaSection />
      <LandingFooter />
    </div>
  );
}
