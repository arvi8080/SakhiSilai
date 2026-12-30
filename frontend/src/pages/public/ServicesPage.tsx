import React from 'react';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../context/LanguageContext';
import type { ServiceCategory } from '../../types';
import { ArrowRight, Clock3, IndianRupee, Scissors } from 'lucide-react';

interface ServicesPageProps {
  onSelectCategory: (catId: string) => void;
  onBookDesign: (tailorId: string, designId?: string) => void;
}

const getServiceDescription = (category: ServiceCategory, lang: 'en' | 'hi' | 'mr'): string => {
  const description = (lang === 'hi' ? category.descriptionHi : category.descriptionEn)?.trim();
  if (description) return description;
  if (lang === 'hi') {
    return `अपने पास ${category.nameHi} के लिए सत्यापित सखी दर्जी खोजें।`;
  }
  return `Find verified local Sakhi tailors for ${category.nameEn.toLowerCase()}.`;
};

const getPriceRangeText = (category: ServiceCategory, lang: 'en' | 'hi' | 'mr'): string | null => {
  const min = Number(category.priceMin);
  const max = Number(category.priceMax);
  if (Number.isFinite(min) && min > 0 && Number.isFinite(max) && max >= min) {
    return lang === 'hi' ? `₹${min}–₹${max} से` : `₹${min}–₹${max}`;
  }
  const starting = Number(category.startingPrice);
  if (Number.isFinite(starting) && starting > 0) {
    return lang === 'hi' ? `₹${starting} से शुरू` : `From ₹${starting}`;
  }
  return null;
};

export const ServicesPage: React.FC<ServicesPageProps> = ({ onSelectCategory, onBookDesign: _onBookDesign }) => {
  const { categories } = useData();
  const { lang } = useLanguage();

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8 pb-16">
      <header className="text-center max-w-3xl mx-auto space-y-3">
        <h1 className="text-3xl sm:text-5xl font-black text-stone-900">
          {lang === 'hi' ? 'सिलाई सेवाएं' : lang === 'mr' ? 'शिवण सेवा' : 'Stitching services'}
        </h1>
        <p className="text-sm text-stone-600">
          {lang === 'hi' ? 'अपनी पिनकोड वाली सेवा चुनें और पास की सखी देखें।' : 'Choose a service and find Sakhis near your pincode.'}
        </p>
      </header>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {categories.map(category => {
          const priceText = getPriceRangeText(category, lang);
          const estDays = Number(category.estDays) > 0 ? Number(category.estDays) : null;
          return (
            <article key={category.id} className="flex flex-col justify-between rounded-3xl border border-stone-200 bg-white p-6 shadow-md space-y-4">
              <div className="space-y-4">
                <div className="w-14 h-14 rounded-2xl bg-amber-100 text-[#D9534F] flex items-center justify-center">
                  <Scissors className="w-7 h-7" />
                </div>
                <h2 className="font-extrabold text-xl text-stone-900">
                  {lang === 'hi' ? category.nameHi : category.nameEn}
                </h2>
                <p className="text-sm leading-relaxed text-stone-600">
                  {getServiceDescription(category, lang)}
                </p>
              </div>
              <div className="space-y-3 pt-2">
                <div className="flex flex-wrap items-center gap-3 text-sm font-bold text-stone-600">
                  {estDays && (
                    <span className="inline-flex items-center gap-1.5">
                      <Clock3 className="h-4 w-4 text-[#D9534F]" />
                      {lang === 'hi' ? `लगभग ${estDays} दिन` : `Approx. ${estDays} day${estDays > 1 ? 's' : ''}`}
                    </span>
                  )}
                  {priceText && (
                    <span className="inline-flex items-center gap-1 text-[#1B4D3E]">
                      <IndianRupee className="h-3.5 w-3.5" />
                      {priceText.replace('₹', '')}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onSelectCategory(category.id)}
                  className="min-h-11 w-full rounded-xl bg-[#1B4D3E] px-4 text-sm font-extrabold text-white inline-flex items-center justify-center gap-2"
                >
                  {lang === 'hi' ? 'पास की सखी खोजें' : lang === 'mr' ? 'जवळची सखी शोधा' : 'Find Sakhis near you'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
