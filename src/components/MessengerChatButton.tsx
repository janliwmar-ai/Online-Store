import React from 'react';
import { useStore } from '../context/StoreContext.tsx';
import { sanitizeMessengerUrl } from '../utils/storeSettings.ts';

interface MessengerChatButtonProps {
  /** Hide completely when Admin Portal or full-screen blocking overlays are open */
  hidden?: boolean;
}

export const MessengerLogoSvg: React.FC<{ className?: string }> = ({ className = 'w-7 h-7' }) => (
  <svg
    viewBox="0 0 36 36"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className={className}
  >
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M18 3C9.546 3 3 9.193 3 17.55c0 4.374 1.794 8.155 4.716 10.766.245.219.393.526.401.855l.082 2.671a1.2 1.2 0 0 0 1.682 1.06l2.98-1.314a1.2 1.2 0 0 1 .802-.06c1.366.376 2.82.572 4.337.572 8.454 0 15-6.193 15-14.55C33 9.193 26.454 3 18 3Zm9.005 11.21-4.406 6.989a2.25 2.25 0 0 1-3.255.6l-3.505-2.629a.9.9 0 0 0-1.084.003l-4.732 3.591c-.632.48-1.458-.278-1.033-.95l4.406-6.989a2.25 2.25 0 0 1 3.255-.6l3.505 2.629a.9.9 0 0 0 1.084-.003l4.732-3.591c.632-.48 1.458.278 1.033.95Z"
      fill="currentColor"
    />
  </svg>
);

export const MessengerChatButton: React.FC<MessengerChatButtonProps> = ({ hidden = false }) => {
  const { settings } = useStore();

  if (hidden || settings.messengerEnabled === false) {
    return null;
  }

  const messengerHref = sanitizeMessengerUrl(settings.messengerUrl);
  if (!messengerHref) {
    return null;
  }

  const showDesktop = settings.messengerShowDesktop !== false;
  const showMobile = settings.messengerShowMobile !== false;

  if (!showDesktop && !showMobile) {
    return null;
  }

  const responsiveVisibilityClass =
    showDesktop && showMobile
      ? 'flex'
      : showDesktop
      ? 'hidden md:flex'
      : 'flex md:hidden';

  const isBottomLeft = settings.messengerPosition === 'bottom-left';
  const positionClass = isBottomLeft
    ? 'bottom-5 left-4 sm:bottom-6 sm:left-6'
    : 'bottom-5 right-4 sm:bottom-6 sm:right-6';

  const pageName =
    (settings.messengerPageName || settings.businessName || 'Customer Support').trim();
  const welcomeMessage =
    (settings.messengerWelcomeMessage || '').trim() || 'Chat with us on Messenger';

  return (
    <div
      className={`fixed ${positionClass} z-40 ${responsiveVisibilityClass} items-center group`}
    >
      {/* Subtle Apple-inspired hover tooltip & optional custom welcome message */}
      <div
        role="tooltip"
        className={`pointer-events-none hidden sm:flex flex-col max-w-[240px] px-3.5 py-2.5 rounded-2xl bg-white/95 backdrop-blur-md text-[#182423] border border-neutral-200/90 shadow-lg opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0 transition-all duration-200 ${
          isBottomLeft ? 'order-2 ml-3 text-left' : 'order-1 mr-3 text-right'
        }`}
      >
        <span className="text-[11px] font-bold text-[#0084FF] leading-tight">
          {pageName}
        </span>
        <span className="text-xs font-medium text-neutral-700 leading-snug mt-0.5">
          {welcomeMessage}
        </span>
      </div>

      {/* Circular Official Facebook Messenger Button */}
      <a
        href={messengerHref}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Chat with ${pageName} on Facebook Messenger`}
        title={welcomeMessage}
        className={`${
          isBottomLeft ? 'order-1' : 'order-2'
        } relative w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-gradient-to-b from-[#0099FF] to-[#006AFF] hover:from-[#1AA3FF] hover:to-[#0073FF] text-white flex items-center justify-center shadow-[0_10px_28px_rgba(0,132,255,0.38)] hover:shadow-[0_14px_32px_rgba(0,132,255,0.48)] ring-1 ring-white/25 hover:scale-105 active:scale-95 transition-all duration-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0084FF]/40`}
      >
        <MessengerLogoSvg className="w-7 h-7 sm:w-8 sm:h-8 drop-shadow-xs" />
      </a>
    </div>
  );
};
