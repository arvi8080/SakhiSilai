import React from 'react';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../context/LanguageContext';
import { ArrowRight, Clock3, Scissors } from 'lucide-react';

interface ServicesPageProps {
  setActiveTab: (tab: string) => void;
  onSelectCategory: (catId: string) => void;
  onBookDesign: (tailorId: string, designId?: string) => void;
}

export const ServicesPage: React.FC<ServicesPageProps> = ({ setActiveTab, onSelectCategory, onBookDesign: _onBookDesign }) => {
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
        {categories.map(category => (
          <article key={category.id} className="rounded-3xl border border-stone-200 bg-white p-6 shadow-md space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-amber-100 text-[#D9534F] flex items-center justify-center">
              <Scissors className="w-7 h-7" />
            </div>
            <h2 className="font-extrabold text-xl text-stone-900">
              {lang === 'hi' ? category.nameHi : category.nameEn}
            </h2>
            <p className="text-sm leading-relaxed text-stone-600">
              {lang === 'hi' ? category.descriptionHi : category.descriptionEn}
            </p>
            <div className="inline-flex items-center gap-1.5 text-sm font-bold text-stone-600">
              <Clock3 className="h-4 w-4" /> {lang === 'hi' ? 'अनुमानित समय सेवा से मिलता है' : 'Estimated timing shown with service'}
            </div>
            <button
              type="button"
              onClick={() => { onSelectCategory(category.id); setActiveTab('find_tailors'); }}
              className="min-h-11 w-full rounded-xl bg-[#1B4D3E] px-4 text-sm font-extrabold text-white inline-flex items-center justify-center gap-2"
            >
              {lang === 'hi' ? 'पास की सखी खोजें' : lang === 'mr' ? 'जवळची सखी शोधा' : 'Find Sakhis near you'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </article>
        ))}
      </div>
    </div>
  );
};
