import { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';

const DISMISSAL_STORAGE_KEY = 'smven_job_assistance_banner_dismissed';
const APPEAR_DELAY_MS = 1000;

function readDismissedState() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(DISMISSAL_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeDismissedState() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(DISMISSAL_STORAGE_KEY, 'true');
    }
  } catch {
    // Fail gracefully when localStorage is unavailable or blocked
  }
}

export default function JobAssistancePromoBanner() {
  const location = useLocation();
  const navigate = useNavigate();
  const [isDelayElapsed, setIsDelayElapsed] = useState(false);
  const [isDismissed, setIsDismissed] = useState(() => readDismissedState());

  const dialogRef = useRef(null);
  const bannerBtnRef = useRef(null);
  const closeBtnRef = useRef(null);
  const previousFocusRef = useRef(null);

  const isHomepage = location.pathname === '/' || location.pathname === '';
  const isVisible = isHomepage && !isDismissed && isDelayElapsed;

  // Show popup after configured delay on eligible homepage visits
  useEffect(() => {
    if (!isHomepage || isDismissed) {
      return;
    }

    const timer = window.setTimeout(() => {
      if (!readDismissedState()) {
        setIsDelayElapsed(true);
      } else {
        setIsDismissed(true);
      }
    }, APPEAR_DELAY_MS);

    return () => window.clearTimeout(timer);
  }, [isHomepage, isDismissed]);

  const dismissBanner = useCallback(() => {
    writeDismissedState();
    setIsDismissed(true);
  }, []);

  // Manage background scroll lock, Escape dismissal, and keyboard focus trapping
  useEffect(() => {
    if (!isVisible) return;

    previousFocusRef.current = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Focus the dialog container for clean accessibility without forcing an initial focus ring
    const focusTimer = window.setTimeout(() => {
      dialogRef.current?.focus({ preventScroll: true });
    }, 10);

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        dismissBanner();
        return;
      }

      if (e.key === 'Tab') {
        const focusables = [bannerBtnRef.current, closeBtnRef.current].filter(Boolean);
        if (focusables.length === 0) return;

        const firstEl = focusables[0];
        const lastEl = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (e.shiftKey) {
          if (active === firstEl || !dialogRef.current?.contains(active)) {
            e.preventDefault();
            lastEl.focus();
          }
        } else {
          if (active === lastEl || !dialogRef.current?.contains(active)) {
            e.preventDefault();
            firstEl.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;

      const prevEl = previousFocusRef.current;
      if (prevEl && typeof prevEl.focus === 'function' && document.contains(prevEl)) {
        prevEl.focus({ preventScroll: true });
      }
    };
  }, [isVisible, dismissBanner]);

  const handleCloseClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dismissBanner();
  };

  const handleBannerClick = () => {
    navigate('/job-assistance');
  };

  if (!isHomepage) {
    return null;
  }

  return (
    <AnimatePresence>
      {isVisible && (
        <div
          className="fixed inset-0 z-[10000] pt-[114px] md:pt-[122px] pb-6 px-3 sm:px-6 flex items-center justify-center overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="SMVEN Job Assistance Promotion"
        >
          {/* Semi-transparent blurred backdrop blocking background interaction */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            onClick={dismissBanner}
            aria-hidden="true"
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />

          {/* Centered Promotional Banner Container (desktop width ~6-7% narrower: 820px) */}
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-fit max-w-full sm:max-w-[620px] md:max-w-[720px] lg:max-w-[820px] p-[1.5px] rounded-xl sm:rounded-2xl bg-gradient-to-r from-pink-500/80 via-rose-500/65 to-orange-500/80 shadow-[0_24px_70px_rgba(0,0,0,0.9),0_0_36px_rgba(236,72,153,0.24)] focus:outline-none my-auto"
          >
            <div className="relative rounded-[10.5px] sm:rounded-[14.5px] bg-[#07070b] overflow-hidden">
              {/* Clickable Promotional Banner Image */}
              <button
                ref={bannerBtnRef}
                type="button"
                onClick={handleBannerClick}
                aria-label="Explore SMVEN Job Assistance – ₹299/month (GST included)"
                className="block cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-pink-500 rounded-[10.5px] sm:rounded-[14.5px] overflow-hidden group"
              >
                <img
                  src="/banner.png"
                  alt="SMVEN Job Assistance – Your Next Job Search, Made Easier!"
                  className="block w-auto max-w-full h-auto max-h-[calc(100vh-150px)] object-contain select-none transition-transform duration-300 group-hover:scale-[1.01]"
                />
              </button>

              {/* Independent Top-Right Close Button */}
              <button
                ref={closeBtnRef}
                type="button"
                onClick={handleCloseClick}
                aria-label="Close Job Assistance promotion"
                title="Close promotion"
                className="absolute top-2 right-2 sm:top-3 sm:right-3 z-20 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-black/80 hover:bg-black border border-white/25 hover:border-pink-400/70 text-white flex items-center justify-center backdrop-blur-md shadow-lg transition-all duration-200 hover:scale-105 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
