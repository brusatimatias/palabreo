import { Footer } from '../features/landing/Footer';
import { Hero } from '../features/landing/Hero';
import { HowToPlay } from '../features/landing/HowToPlay';
import { RegionSection } from '../features/landing/RegionSection';
import { GettingStarted } from '../features/landing/GettingStarted';

/** The public landing (§7.10); the same page is the landing-only static build (§12). */
export function Landing() {
  return (
    <>
      <main>
        <Hero />
        <HowToPlay />
        <RegionSection />
        <GettingStarted />
      </main>
      <Footer />
    </>
  );
}
