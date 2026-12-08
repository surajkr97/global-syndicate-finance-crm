import Link from 'next/link';
import brand from '../../lib/brand.cjs';
import { PublicPage, Sheet } from '../../components/public/PublicParts';

export const metadata = {
  title: `Privacy policy - ${brand.productName}`,
  description:
    `How the ${brand.productName} web and mobile apps handle your data.`,
};

export default function PrivacyPolicyPage() {
  return (
    <PublicPage width="max-w-3xl" label="Privacy policy">
      <Sheet className="p-6 sm:p-10 text-secondary">
      <h1 className="text-2xl font-semibold text-primary">Privacy policy</h1>
      <p className="mt-2 text-sm text-muted">Last updated 26 August 2026</p>

      <section className="mt-8 space-y-3 max-w-prose">
        <h2 className="text-lg font-semibold text-primary">Who we are</h2>
        <p>
          {brand.productName} is a business tool sold to companies. Your company creates
          the account; you and your colleagues sign in to work leads, follow-ups,
          and invoices. This policy covers both the web app and the {brand.productName}{' '}
          mobile app.
        </p>
      </section>

      <section className="mt-8 space-y-3 max-w-prose">
        <h2 className="text-lg font-semibold text-primary">What data we handle</h2>
        <ul className="list-disc space-y-1 pl-6">
          <li>
            <strong>Your account email</strong>, used to sign you in and identify
            you within your company.
          </li>
          <li>
            <strong>The CRM records your company already gives you access to</strong>
            {' '}— leads, follow-ups, invoices, and related notes.
          </li>
          <li>
            <strong>Your sign-in token</strong>, held on your device in the
            operating system&rsquo;s secure storage (Keychain / Keystore) so you
            stay signed in.
          </li>
        </ul>
      </section>

      <section className="mt-8 space-y-3 max-w-prose">
        <h2 className="text-lg font-semibold text-primary">What we do not do</h2>
        <ul className="list-disc space-y-1 pl-6">
          <li>No advertising SDK and no ad identifiers.</li>
          <li>No third-party analytics SDK.</li>
          <li>No location tracking.</li>
          <li>We do not sell your data.</li>
        </ul>
      </section>

      <section className="mt-8 space-y-3 max-w-prose">
        <h2 className="text-lg font-semibold text-primary">Services we use</h2>
        <p>
          We use these services only for features your company chooses to enable,
          and only on the backend — the mobile app talks only to the {brand.productName} API
          over HTTPS:
        </p>
        <ul className="list-disc space-y-1 pl-6">
          <li>Razorpay — payments.</li>
          <li>Gupshup — WhatsApp messaging.</li>
          <li>Google and Microsoft — optional mailbox and calendar connections you authorise.</li>
        </ul>
      </section>

      <section className="mt-8 space-y-3 max-w-prose">
        <h2 className="text-lg font-semibold text-primary">Your rights</h2>
        <p>
          Data is encrypted in transit. Your company can enable two-factor
          authentication. To review data retention, export, or deletion, signed-in
          administrators can use{' '}
          <Link href="/settings/privacy" className="text-accent underline underline-offset-2">
            account privacy settings
          </Link>
          , in line with India&rsquo;s DPDP Act.
        </p>
      </section>

      <section className="mt-8 space-y-3 max-w-prose">
        <h2 className="text-lg font-semibold text-primary">Contact</h2>
        <p>
          Questions about this policy: <a href={`mailto:${brand.contactEmail}`} className="text-accent underline underline-offset-2">{brand.contactEmail}</a>.
        </p>
      </section>
    </Sheet>
    </PublicPage>
  );
}
