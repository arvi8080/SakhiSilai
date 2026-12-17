import React from 'react';

const notice = 'यह मसौदा कानूनी सलाह नहीं है। लाइव होने से पहले वकील से इसकी समीक्षा करवाएं। / This draft is not legal advice. Have it reviewed by a lawyer before launch.';

const Policy: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="max-w-4xl mx-auto px-5 py-10">
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 mb-6">{notice}</div>
    <h1 className="text-3xl font-bold mb-6">{title}</h1>
    <div className="space-y-4 leading-7 text-slate-700 dark:text-slate-200">{children}</div>
  </section>
);

export const PrivacyPolicyPage: React.FC = () => (
  <Policy title="Privacy Policy / गोपनीयता नीति">
    <p>SakhiSilai collects account, order, address and payment-reference information needed to provide tailoring services.</p>
    <p>We limit access to authorized users, use reasonable safeguards, and retain accounting records where required.</p>
    <p>Users may request deletion or anonymization. Some accounting history may be retained where legally necessary.</p>
  </Policy>
);

export const TermsPage: React.FC = () => (
  <Policy title="Terms / नियम और शर्तें">
    <p>Users must provide accurate account and order information and may not misuse the platform.</p>
    <p>Assignments, deadlines and service quality depend on customer and Sakhi obligations described in each order.</p>
  </Policy>
);

export const RefundPolicyPage: React.FC = () => (
  <Policy title="Refund & Alteration Policy / रिफंड और अल्टरशन नीति">
    <p>Refund and alteration eligibility must be assessed against order status, customization, fabric and the recorded work state.</p>
    <p>Advance and refund status is not final until confirmed in the platform and by the support team.</p>
  </Policy>
);
