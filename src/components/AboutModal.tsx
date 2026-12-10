import React from 'react';
import { X, ShieldCheck, Leaf, Award, Sparkles, CheckCircle2 } from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';

interface AboutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onShopClick: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({ isOpen, onClose, onShopClick }) => {
  const { settings } = useStore();

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-neutral-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-neutral-200 overflow-hidden my-8 p-6 sm:p-8 animate-in fade-in zoom-in-95 duration-200 text-neutral-900 space-y-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-start">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-800">
              Our Formulation Story
            </span>
            <h2 className="text-2xl font-extrabold text-neutral-900 mt-1">
              About {settings.businessName}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg text-neutral-400 hover:text-neutral-900 hover:bg-neutral-100 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="prose-xs text-xs sm:text-sm text-neutral-600 space-y-4 leading-relaxed">
          <p>
            Established to revolutionize home and food service hygiene, <strong>{settings.businessName}</strong> bridges commercial-grade degreasing power with 100% plant-based, biodegradable active agents.
          </p>

          <p>
            Traditional dishwashing liquids rely heavily on petroleum-derived detergents and synthetic perfumes that irritate sensitive skin and pollute local waterways. Our proprietary cold-pressed citrus and tea tree formulas break down thick cooking oils, charred sauces, and stubborn grease within seconds—without leaving toxic film or harsh chemical smells.
          </p>

          <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-100 space-y-2 text-emerald-950">
            <h4 className="font-bold text-xs uppercase tracking-wide text-emerald-900">
              Our Core Commitments:
            </h4>
            <ul className="space-y-1.5 text-xs text-emerald-800">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Zero petroleum surfactants, zero synthetic dyes, and zero animal testing.</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Eco-refill pouches saving up to 75% plastic weight compared to rigid jugs.</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Direct-to-consumer & commercial bulk pricing for catering and restaurants.</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-4 border-t border-neutral-100 flex justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 border border-neutral-300 rounded-xl text-xs font-semibold hover:bg-neutral-50"
          >
            Close
          </button>
          <button
            onClick={() => {
              onClose();
              onShopClick();
            }}
            className="px-5 py-2 bg-emerald-800 text-white rounded-xl text-xs font-bold hover:bg-emerald-900 transition-colors shadow-sm"
          >
            Browse Our Collection
          </button>
        </div>
      </div>
    </div>
  );
};
