import React, { useState } from 'react';
import { X, Mail, Phone, MapPin, Send, CheckCircle2 } from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';

interface ContactModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ContactModal: React.FC<ContactModalProps> = ({ isOpen, onClose }) => {
  const { settings, showToast } = useStore();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    showToast('Inquiry sent! Our customer support team will get in touch shortly.', 'success');
    setTimeout(() => {
      setSubmitted(false);
      onClose();
    }, 2500);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-neutral-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        className="w-full max-w-xl bg-white rounded-3xl shadow-2xl border border-neutral-200 overflow-hidden my-8 p-6 sm:p-8 animate-in fade-in zoom-in-95 duration-200 text-neutral-900 space-y-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-start">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-800">
              Customer Support & Wholesale Inquiries
            </span>
            <h2 className="text-xl font-bold text-neutral-900 mt-1">
              Contact {settings.businessName}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg text-neutral-400 hover:text-neutral-900 hover:bg-neutral-100 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Contact Info Badges */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 bg-neutral-50 rounded-xl border border-neutral-200">
            <Phone className="w-4 h-4 text-emerald-700 mb-1" />
            <p className="font-bold text-neutral-900">Phone Support</p>
            <p className="text-[11px] text-neutral-500 mt-0.5">{settings.contactNumber}</p>
          </div>

          <div className="p-3 bg-neutral-50 rounded-xl border border-neutral-200">
            <Mail className="w-4 h-4 text-emerald-700 mb-1" />
            <p className="font-bold text-neutral-900">Email Inquiries</p>
            <p className="text-[11px] text-neutral-500 mt-0.5 truncate">{settings.customerServiceEmail}</p>
          </div>

          <div className="p-3 bg-neutral-50 rounded-xl border border-neutral-200">
            <MapPin className="w-4 h-4 text-emerald-700 mb-1" />
            <p className="font-bold text-neutral-900">Dispatch Hub</p>
            <p className="text-[11px] text-neutral-500 mt-0.5 line-clamp-1">{settings.address}</p>
          </div>
        </div>

        {/* Message Form */}
        {submitted ? (
          <div className="p-6 bg-emerald-50 rounded-2xl border border-emerald-200 text-center space-y-2">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            <h4 className="font-bold text-emerald-950 text-sm">Message Sent Successfully</h4>
            <p className="text-xs text-emerald-800">
              Thank you for reaching out. A representative will contact you at {email || phone}.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">Your Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Maria Santos"
                  className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">Phone Number</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+63 9XX XXX XXXX"
                  className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">Email Address *</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">How can we help? *</label>
              <textarea
                rows={3}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Inquire about retail delivery, commercial bulk orders, or product recommendations..."
                className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
              />
            </div>

            <div className="pt-2 flex justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border border-neutral-300 rounded-xl text-xs font-semibold hover:bg-neutral-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-6 py-2 bg-emerald-800 text-white rounded-xl text-xs font-bold hover:bg-emerald-900 flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Submit Inquiry</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
