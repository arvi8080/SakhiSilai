import React, { useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { Phone, Mail, MapPin, HelpCircle } from 'lucide-react';

interface ContactPageProps {
  setActiveTab?: (tab: string) => void;
}

export const ContactPage: React.FC<ContactPageProps> = () => {
  const { lang } = useLanguage();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [topic, setTopic] = useState('general');
  const [message, setMessage] = useState('');
  const [draftPrepared, setDraftPrepared] = useState(false);

  const topicLabels: Record<string, string> = {
    general: lang === 'hi' ? 'सामान्य सवाल' : 'General Inquiry',
    order: lang === 'hi' ? 'सिलाई ऑर्डर संबंधी' : 'Order Issue',
    tailor_reg: lang === 'hi' ? 'दर्जी पंजीकरण सहायता' : 'Tailor Registration',
    feedback: lang === 'hi' ? 'सुझाव / प्रतिक्रिया' : 'Feedback',
  };

  const mailtoHref = `mailto:help@sakhisilai.org?subject=${encodeURIComponent(
    `SakhiSilai - ${topicLabels[topic] || 'Inquiry'}`
  )}&body=${encodeURIComponent(
    `Name: ${name}\nPhone: ${phone}\nTopic: ${topicLabels[topic] || topic}\n\n${message}`
  )}`;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setDraftPrepared(true);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 pb-16 pt-4 animate-fade-in sm:px-6">
      {/* PAGE HEADER */}
      <div className="rounded-[28px] border border-[#F2D6E1] bg-[#FFF5F8] px-6 py-7 sm:px-8 sm:py-9">
        <span className="inline-flex items-center gap-2 rounded-full border border-[#F7C0D8] bg-white px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#D43A72]">
          <Mail className="h-3.5 w-3.5" />
          {lang === 'hi' ? 'सखी सहायता केंद्र' : 'Sakhi Support & Contact'}
        </span>
        <h1 className="mt-4 text-3xl font-black text-[#2A1B3D] sm:text-4xl">
          {lang === 'hi' ? 'हमसे संपर्क करें (Contact Us)' : 'Get in Touch with SakhiSilai'}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-600">
          {lang === 'hi'
            ? 'सिलाई बुकिंग, दर्जी पंजीकरण या किसी भी सवाल के लिए हमसे बेझिझक संपर्क करें'
            : 'Need assistance with stitching orders, tailor registration, or general inquiries?'}
        </p>
      </div>

      {/* HELPLINE CARDS & FORM */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        {/* LEFT COLUMN: DIRECT CONTACT DETAILS */}
        <div className="space-y-5">
          <div className="space-y-4">
            <h3 className="px-1 text-lg font-extrabold text-[#2A1B3D]">
              {lang === 'hi' ? 'डायरेक्ट हेल्पलाइन व केंद्र' : 'Direct Helpline & Centers'}
            </h3>

            <div className="space-y-3">
              <div className="flex items-center gap-4 rounded-2xl border border-stone-200 bg-white p-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FFF1F6] text-[#D43A72]">
                  <Phone className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <span className="block text-[10px] font-extrabold uppercase tracking-wider text-stone-500">
                    {lang === 'hi' ? 'टोल-फ्री हेल्पलाइन' : 'Toll-Free Helpline'}
                  </span>
                  <span className="break-words text-base font-extrabold text-[#2A1B3D] sm:text-lg">1800-SAKHI-SILAI</span>
                  <p className="mt-0.5 text-xs text-stone-500">
                    {lang === 'hi' ? 'सोमवार से रविवार, सुबह 8 बजे से रात 8 बजे तक' : 'Mon - Sun, 8:00 AM to 8:00 PM IST'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-4 rounded-2xl border border-stone-200 bg-white p-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F2F8F6] text-[#1B4D3E]">
                  <Mail className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <span className="block text-[10px] font-extrabold uppercase tracking-wider text-stone-500">
                    {lang === 'hi' ? 'सहायता ईमेल' : 'Support Email'}
                  </span>
                  <a href="mailto:help@sakhisilai.org" className="break-words text-sm font-extrabold text-[#2A1B3D] hover:text-[#D43A72]">
                    help@sakhisilai.org
                  </a>
                  <p className="mt-0.5 text-xs text-stone-500">
                    {lang === 'hi' ? '24 घंटे में उत्तर मिलेगा' : 'Replies within 24 hours'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-4 rounded-2xl border border-stone-200 bg-white p-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FFF7E4] text-[#9A6A00]">
                  <MapPin className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <span className="block text-[10px] font-extrabold uppercase tracking-wider text-stone-500">
                    {lang === 'hi' ? 'मुख्य केंद्र' : 'Regional Tech Hub'}
                  </span>
                  <span className="text-sm font-extrabold text-[#2A1B3D]">
                    {lang === 'hi' ? 'लखनऊ व जयपुर ग्रामीण विकास केंद्र' : 'Lucknow & Jaipur Rural Tech Hub, India'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* QUICK FAQ ACCORDIONS */}
          <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-3">
            <h4 className="flex items-center gap-2 text-sm font-extrabold text-[#2A1B3D]">
              <HelpCircle className="w-4 h-4 text-[#E91E63]" />
              <span>{lang === 'hi' ? 'अक्सर पूछे जाने वाले सवाल (FAQs)' : 'Frequently Asked Questions'}</span>
            </h4>

              <div className="space-y-2 text-xs">
                <div className="rounded-xl bg-stone-50 p-3 space-y-1">
                <h5 className="font-bold text-stone-900">
                  {lang === 'hi' ? 'प्र. कपड़ा दर्जी को कैसे दिया जाता है?' : 'Q. How do I give fabric to the tailor?'}
                </h5>
                <p className="text-[11px] text-stone-600">
                  {lang === 'hi'
                    ? 'आप अपने ही गाँव में दर्जी के घर सीधे कपड़ा व नाप दे सकते हैं।'
                    : 'You can directly drop your fabric & measurements at the tailor’s home in your village.'}
                </p>
              </div>

              <div className="rounded-xl bg-stone-50 p-3 space-y-1">
                <h5 className="font-bold text-stone-900">
                  {lang === 'hi' ? 'प्र. मैं अपने क्षेत्र की सखी कैसे खोजूं?' : 'Q. How do I find a Sakhi in my area?'}
                </h5>
                <p className="text-[11px] text-stone-600">
                  {lang === 'hi'
                    ? 'अपना गाँव और सेवा चुनें, फिर उपलब्ध सखियों की प्रोफ़ाइल देखें।'
                    : 'Choose your village and service to view available Sakhi profiles.'}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: CONTACT FORM */}
        <div className="space-y-6 rounded-[28px] border border-stone-200 bg-white p-6 sm:p-8">
          <div className="space-y-1">
            <h3 className="text-xl font-extrabold text-[#2A1B3D]">
              {lang === 'hi' ? 'ईमेल संदेश तैयार करें' : 'Prepare an Email Inquiry'}
            </h3>
            <p className="text-sm leading-6 text-stone-500">
              {lang === 'hi'
                ? 'सीधी ऑनलाइन चैट अभी उपलब्ध नहीं है। नीचे विवरण भरकर आप अपनी ईमेल ऐप से हमें संदेश भेज सकते हैं या सीधे 1800-SAKHI-SILAI पर कॉल कर सकते हैं।'
                : 'Direct form submission is not connected yet. Fill in your details below to open a pre-filled email draft, or call 1800-SAKHI-SILAI directly.'}
            </p>
          </div>

          {draftPrepared && (
            <div role="status" className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-bold text-amber-900">
              <p>
                {lang === 'hi'
                  ? 'यह संदेश अभी सर्वर पर नहीं भेजा गया है। कृपया नीचे दिए बटन से ईमेल ऐप में भेजें या हमारी हेल्पलाइन 1800-SAKHI-SILAI पर कॉल करें।'
                  : 'This message has not been sent automatically yet. Please send it via your email app below or call 1800-SAKHI-SILAI.'}
              </p>
              <a
                href={mailtoHref}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#1B4D3E] px-4 py-2.5 text-xs font-extrabold text-white"
              >
                <Mail className="w-4 h-4" />
                <span>{lang === 'hi' ? 'ईमेल ऐप में खोलें (help@sakhisilai.org)' : 'Open in Email App (help@sakhisilai.org)'}</span>
              </a>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 text-xs font-bold">
            <div>
              <label htmlFor="publicContactName" className="block text-stone-700 mb-1">
                {lang === 'hi' ? 'आपका नाम (Your Name)' : 'Your Name'}
              </label>
              <input
                id="publicContactName"
                name="publicContactName"
                type="text"
                placeholder={lang === 'hi' ? 'पूरा नाम' : 'Full Name'}
                value={name}
                onChange={e => setName(e.target.value)}
                className="w-full rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-sm text-[#2A1B3D] focus:border-[#D43A72] focus:outline-none focus:ring-2 focus:ring-[#D43A72]/20"
                required
              />
            </div>

            <div>
              <label htmlFor="publicContactPhone" className="block text-stone-700 mb-1">
                {lang === 'hi' ? 'मोबाइल नंबर (Mobile Phone)' : 'Mobile Phone Number'}
              </label>
              <input
                id="publicContactPhone"
                name="publicContactPhone"
                type="tel"
                placeholder={lang === 'hi' ? '10 अंकों का मोबाइल नंबर' : '10-digit mobile number'}
                value={phone}
                onChange={e => setPhone(e.target.value)}
                className="w-full rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-sm text-[#2A1B3D] focus:border-[#D43A72] focus:outline-none focus:ring-2 focus:ring-[#D43A72]/20"
                required
              />
            </div>

            <div>
              <label htmlFor="publicContactTopic" className="block text-stone-700 mb-1">
                {lang === 'hi' ? 'विषय (Topic)' : 'Topic / Inquiry Type'}
              </label>
              <select
                id="publicContactTopic"
                name="publicContactTopic"
                value={topic}
                onChange={e => setTopic(e.target.value)}
                className="w-full rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-sm font-bold text-[#2A1B3D] focus:border-[#D43A72] focus:outline-none focus:ring-2 focus:ring-[#D43A72]/20"
              >
                <option value="general">{lang === 'hi' ? 'सामान्य सवाल (General Inquiry)' : 'General Inquiry'}</option>
                <option value="order">{lang === 'hi' ? 'सिलाई ऑर्डर संबंधी (Order Issue)' : 'Order Issue'}</option>
                <option value="tailor_reg">{lang === 'hi' ? 'दर्जी पंजीकरण सहायता (Tailor Registration)' : 'Tailor Registration'}</option>
                <option value="feedback">{lang === 'hi' ? 'सुझाव / प्रतिक्रिया (Feedback)' : 'Feedback'}</option>
              </select>
            </div>

            <div>
              <label htmlFor="publicContactMessage" className="block text-stone-700 mb-1">
                {lang === 'hi' ? 'संदेश / विवरण (Message)' : 'Message / Details'}
              </label>
              <textarea
                id="publicContactMessage"
                name="publicContactMessage"
                rows={4}
                placeholder={lang === 'hi' ? 'अपना सवाल या संदेश यहाँ लिखें...' : 'Write your question or feedback...'}
                value={message}
                onChange={e => setMessage(e.target.value)}
                className="w-full rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-sm font-medium text-[#2A1B3D] focus:border-[#D43A72] focus:outline-none focus:ring-2 focus:ring-[#D43A72]/20"
                required
              ></textarea>
            </div>

            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#E91E63] py-3.5 text-sm font-extrabold text-white shadow-[0_14px_28px_rgba(233,30,99,0.2)] transition hover:bg-[#D81B60] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D43A72]"
            >
              <Mail className="w-4 h-4" />
              <span>{lang === 'hi' ? 'ईमेल ड्राफ्ट तैयार करें' : 'Prepare Email Draft'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
