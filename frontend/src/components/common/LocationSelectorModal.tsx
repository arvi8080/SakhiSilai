import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../context/LanguageContext';
import { MapPin, Navigation, X, Check } from 'lucide-react';

interface LocationSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const LocationSelectorModal: React.FC<LocationSelectorModalProps> = ({ isOpen, onClose }) => {
  const { locations, selectedState, selectedDistrict, selectedVillage, setSelectedLocation } = useData();
  const { t, lang } = useLanguage();

  const [stateVal, setStateVal] = useState(selectedState);
  const [districtVal, setDistrictVal] = useState(selectedDistrict);
  const [villageVal, setVillageVal] = useState(selectedVillage);
  const [isDetecting, setIsDetecting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setStateVal(selectedState);
    setDistrictVal(selectedDistrict);
    setVillageVal(selectedVillage);
  }, [isOpen, selectedState, selectedDistrict, selectedVillage]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const currentStateObj = locations.find(s => s.name === stateVal) || locations[0];
  const currentDistricts = currentStateObj ? currentStateObj.districts : [];
  const currentDistObj = currentDistricts.find(d => d.name === districtVal) || currentDistricts[0];
  const currentVillages = currentDistObj ? currentDistObj.villages : [];
  const totalVillages = locations.reduce(
    (sum, st) => sum + st.districts.reduce((dSum, dist) => dSum + dist.villages.length, 0),
    0
  );

  const handleStateChange = (stName: string) => {
    setStateVal(stName);
    const stObj = locations.find(s => s.name === stName);
    if (stObj && stObj.districts.length > 0) {
      const firstDist = stObj.districts[0];
      setDistrictVal(firstDist.name);
      if (firstDist.villages.length > 0) {
        setVillageVal(firstDist.villages[0]);
      }
    }
  };

  const handleDistrictChange = (distName: string) => {
    setDistrictVal(distName);
    const distObj = currentDistricts.find(d => d.name === distName);
    if (distObj && distObj.villages.length > 0) {
      setVillageVal(distObj.villages[0]);
    }
  };

  const handleSave = () => {
    setSelectedLocation(stateVal, districtVal, villageVal);
    onClose();
  };

  const handleAutoDetect = () => {
    setIsDetecting(true);
    setTimeout(() => {
      const defaultState = locations[0]?.name || 'Uttar Pradesh';
      const defaultDistrict = locations[0]?.districts[0]?.name || 'Lucknow';
      const defaultVillage = locations[0]?.districts[0]?.villages[0] || 'Mohanlalganj';
      setStateVal(defaultState);
      setDistrictVal(defaultDistrict);
      setVillageVal(defaultVillage);
      setIsDetecting(false);
      setSelectedLocation(defaultState, defaultDistrict, defaultVillage);
      onClose();
    }, 600);
  };

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="location-modal-title"
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
    >
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-stone-200 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-stone-100 pb-4 mb-4">
          <div className="flex items-center gap-2 text-[#D9534F]">
            <MapPin className="w-5 h-5" />
            <h3 id="location-modal-title" className="font-bold text-lg text-stone-900">{t('detectLocation')}</h3>
          </div>
          <button
            type="button"
            aria-label={lang === 'hi' ? 'बंद करें' : 'Close'}
            onClick={onClose}
            className="p-2 text-stone-400 hover:text-stone-600 rounded-full hover:bg-stone-100 inline-flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Auto Detect Button */}
        <button
          type="button"
          onClick={handleAutoDetect}
          disabled={isDetecting}
          className="w-full mb-5 bg-[#1B4D3E] hover:bg-[#133A2E] text-white py-3 px-4 rounded-xl font-medium flex items-center justify-center gap-2 shadow-sm transition active:scale-98 disabled:opacity-70"
        >
          <Navigation className={`w-4 h-4 ${isDetecting ? 'animate-spin' : ''}`} />
          <span>
            {isDetecting
              ? (lang === 'hi' ? 'क्षेत्र चुना जा रहा है...' : 'Selecting area...')
              : (lang === 'hi' ? 'उपलब्ध मुख्य क्षेत्र चुनें' : 'Use Primary Service Area')}
          </span>
        </button>

        <div className="relative text-center my-3">
          <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-stone-200"></div></div>
          <span className="relative bg-white px-3 text-xs text-stone-400 font-semibold uppercase">
            {lang === 'hi' ? 'या नीचे से चुनें' : 'Or Choose Manually'}
          </span>
        </div>

        {totalVillages <= 1 && (
          <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
            {lang === 'hi'
              ? 'अभी इस क्षेत्र में सेवा शुरू हुई है। जल्द ही और गाँव जोड़े जाएंगे।'
              : 'Service is currently live in this area. More villages will be added soon.'}
          </p>
        )}

        {/* Selectors */}
        <div className="space-y-4 my-4">
          <div>
            <label htmlFor="selectStateLocation" className="block text-xs font-bold text-stone-700 uppercase mb-1">{t('selectState')}</label>
            <select
              id="selectStateLocation"
              name="selectStateLocation"
              value={stateVal}
              onChange={e => handleStateChange(e.target.value)}
              className="w-full bg-stone-50 border border-stone-300 rounded-xl p-3 text-sm font-medium text-stone-900 focus:ring-2 focus:ring-[#D9534F] focus:outline-none"
            >
              {locations.map(st => (
                <option key={st.id} value={st.name}>
                  {st.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="selectDistrictLocation" className="block text-xs font-bold text-stone-700 uppercase mb-1">{t('selectDistrict')}</label>
            <select
              id="selectDistrictLocation"
              name="selectDistrictLocation"
              value={districtVal}
              onChange={e => handleDistrictChange(e.target.value)}
              className="w-full bg-stone-50 border border-stone-300 rounded-xl p-3 text-sm font-medium text-stone-900 focus:ring-2 focus:ring-[#D9534F] focus:outline-none"
            >
              {currentDistricts.map(d => (
                <option key={d.id} value={d.name}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="selectVillageLocation" className="block text-xs font-bold text-stone-700 uppercase mb-1">{t('selectVillage')}</label>
            <select
              id="selectVillageLocation"
              name="selectVillageLocation"
              value={villageVal}
              onChange={e => setVillageVal(e.target.value)}
              className="w-full bg-stone-50 border border-stone-300 rounded-xl p-3 text-sm font-medium text-stone-900 focus:ring-2 focus:ring-[#D9534F] focus:outline-none"
            >
              {currentVillages.map((v, idx) => (
                <option key={idx} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex gap-3 mt-6">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-3 border border-stone-300 rounded-xl font-semibold text-stone-700 hover:bg-stone-50"
          >
            {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="flex-1 py-3 bg-[#D9534F] hover:bg-[#C93B37] text-white rounded-xl font-semibold shadow-md flex items-center justify-center gap-1.5"
          >
            <Check className="w-4 h-4" />
            <span>{lang === 'hi' ? 'स्थान लागू करें' : 'Apply Location'}</span>
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
