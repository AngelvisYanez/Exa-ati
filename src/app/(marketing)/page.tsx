import Hero from "@/components/marketing/Hero";
import LogoStrip from "@/components/marketing/LogoStrip";
import About from "@/components/marketing/About";
import ServicesCarousel from "@/components/marketing/ServicesCarousel";
import ProcessSteps from "@/components/marketing/ProcessSteps";
import Audiences from "@/components/marketing/Audiences";
import Stats from "@/components/marketing/Stats";
import Testimonials from "@/components/marketing/Testimonials";
import PricingTeaser from "@/components/marketing/PricingTeaser";
import Faq from "@/components/marketing/Faq";
import FinalCta from "@/components/marketing/FinalCta";
import {
  HOME_DESCRIPTION,
  HOME_FAQS,
  HOME_TITLE,
  buildFaqJsonLd,
  buildOrganizationJsonLd,
  buildSoftwareJsonLd,
  getSiteUrl,
  marketingPageMetadata,
} from "@/lib/marketing";

const siteUrl = getSiteUrl();

export const metadata = marketingPageMetadata("/", HOME_TITLE, HOME_DESCRIPTION);

export default function HomePage() {
  const jsonLd = [
    buildOrganizationJsonLd(siteUrl),
    buildSoftwareJsonLd(siteUrl),
    buildFaqJsonLd(HOME_FAQS),
  ];

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />

      <main id="main-content" className="overflow-x-clip">
        <Hero />
        <LogoStrip />
        <About />
        <ServicesCarousel />
        <ProcessSteps />
        <Audiences />
        <Stats />
        <Testimonials />
        <PricingTeaser />
        <Faq items={HOME_FAQS} />
        <FinalCta />
      </main>
    </>
  );
}
