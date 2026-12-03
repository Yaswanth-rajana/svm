import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, CheckCircle2, Gift, Sparkles, Target, ArrowRight } from 'lucide-react';

export default function JobAssistanceBenefitsModal({ isOpen, onClose }) {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // Close on ESC key press
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isOpen, onClose]);

  const jobSearchItems = [
    'Relevant Job Opportunities',
    'Targeted Role Matching',
    'Direct Application Assistance',
  ];

  const careerSupportItems = [
    'Resume & Profile Guidance',
    'Interview Preparation',
    'Career Guidance',
  ];

  const drawerVariants = {
    hidden: {
      opacity: isMobile ? 1 : 0,
      y: isMobile ? '100%' : 15,
      scale: isMobile ? 1 : 0.96
    },
    visible: {
      opacity: 1,
      y: 0,
      scale: 1
    },
    exit: {
      opacity: isMobile ? 1 : 0,
      y: isMobile ? '100%' : 10,
      scale: isMobile ? 1 : 0.96
    }
  };

  const drawerTransition = {
    type: isMobile ? 'spring' : 'tween',
    damping: isMobile ? 26 : 20,
    stiffness: isMobile ? 240 : 300,
    duration: isMobile ? 0.35 : 0.18,
    ease: isMobile ? undefined : 'easeOut'
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[9999] flex items-end md:items-center justify-center px-3 pb-0 pt-3 md:p-4">
          {/* Backdrop Blur Overlay */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            onClick={onClose}
            className="absolute inset-0 bg-black/75 backdrop-blur-md"
          />

          {/* Modal / Bottom Drawer Container */}
          <motion.div
            variants={drawerVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            transition={drawerTransition}
            className="relative w-full md:max-w-4xl bg-[#0b0f14] border-t border-x border-white/10 md:border rounded-t-[2rem] rounded-b-none md:rounded-[2.5rem] shadow-[0_0_60px_rgba(0,0,0,0.8)] overflow-hidden max-h-[85vh] md:max-h-[80vh] flex flex-col z-10 origin-bottom md:origin-center"
          >
            {/* Mobile Drag Indicator */}
            <div className="flex md:hidden justify-center pt-3.5 pb-1 flex-shrink-0">
              <div className="w-12 h-1 bg-white/20 rounded-full"></div>
            </div>

            {/* Ambient Background Glows */}
            <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-pink-500/10 blur-[100px] rounded-full pointer-events-none -z-10 animate-pulse-slow"></div>
            <div className="absolute bottom-[-20%] right-[-10%] w-[50%] h-[50%] bg-orange-500/10 blur-[100px] rounded-full pointer-events-none -z-10"></div>

            {/* Header: Title and Close button */}
            <div className="relative px-4 pt-4 pb-2 md:px-10 md:pt-6 md:pb-4 flex-shrink-0 flex justify-between items-start">
              <div>
                <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-pink-500/10 border border-pink-500/30 text-pink-400 font-bold text-[9px] uppercase tracking-wider mb-1.5 md:mb-2">
                  <Sparkles size={9} />
                  <span>Exclusive Benefits</span>
                </div>
                <h2 className="text-2xl md:text-3xl font-extrabold text-white leading-tight tracking-tight">
                  What You'll Get With Job Assistance
                </h2>
                <p className="text-gray-400 text-xs md:text-sm font-medium mt-0.5 md:mt-1">
                  Personalized support to help you find relevant IT job opportunities.
                </p>
              </div>

              {/* Close Button */}
              <button
                onClick={onClose}
                className="w-10 h-10 md:w-12 md:h-12 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-gray-400 hover:text-white hover:bg-white/10 hover:border-white/20 transition-all duration-200 cursor-pointer flex-shrink-0"
                aria-label="Close modal"
              >
                <X className="w-5 h-5 md:w-6 md:h-6" />
              </button>
            </div>

            {/* Faint Divider Glow */}
            <div className="w-full h-[1px] bg-gradient-to-r from-transparent via-pink-500/25 via-orange-500/20 to-transparent blur-[0.5px] flex-shrink-0"></div>

            {/* Scrollable Content Body – Exactly Two Cards */}
            <div className="overflow-y-auto px-5 py-5 md:px-10 md:py-8 flex-1">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-6 items-stretch">

                {/* Card 1: Job Search Support */}
                <div className="relative bg-[#11161d]/50 backdrop-blur-xl border border-white/10 rounded-2xl p-5 md:p-8 shadow-[inset_0_1px_1px_rgba(255,255,255,0.05)] hover:border-pink-500/30 transition-all duration-300 flex flex-col">
                  <div className="absolute inset-0 bg-gradient-to-br from-pink-500/5 to-transparent opacity-0 hover:opacity-100 transition-opacity duration-500 rounded-2xl pointer-events-none"></div>

                  <div className="flex items-center gap-2 mb-4 md:mb-5 relative z-10">
                    <div className="w-8 h-8 rounded-lg bg-pink-500/10 border border-pink-500/20 flex items-center justify-center">
                      <Target className="text-pink-400" size={16} />
                    </div>
                    <h3 className="text-base md:text-lg font-bold text-white tracking-wide">
                      Job Search Support
                    </h3>
                  </div>

                  <div className="space-y-4 md:space-y-6 relative z-10 flex-1 flex flex-col justify-center">
                    {jobSearchItems.map((item, idx) => (
                      <motion.div
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: idx * 0.04 }}
                        key={idx}
                        className="flex items-start gap-3 group/item cursor-default"
                      >
                        <div className="mt-0.5 bg-green-500/10 p-0.5 rounded-full group-hover/item:bg-green-500/20 transition-colors">
                          <CheckCircle2 size={13} className="text-green-400 flex-shrink-0" />
                        </div>
                        <p className="text-gray-300 text-xs md:text-sm leading-relaxed group-hover/item:text-white transition-colors duration-200 font-medium">
                          {item}
                        </p>
                      </motion.div>
                    ))}
                  </div>
                </div>

                {/* Card 2: Career Support */}
                <div className="relative bg-[#11161d]/50 backdrop-blur-xl border border-white/10 rounded-2xl p-5 md:p-8 shadow-[inset_0_1px_1px_rgba(255,255,255,0.05)] hover:border-orange-500/30 transition-all duration-300 flex flex-col">
                  <div className="absolute inset-0 bg-gradient-to-br from-orange-500/5 to-transparent opacity-0 hover:opacity-100 transition-opacity duration-500 rounded-2xl pointer-events-none"></div>

                  <div className="flex items-center gap-2 mb-4 md:mb-5 relative z-10">
                    <div className="w-8 h-8 rounded-lg bg-orange-500/10 border border-orange-500/20 flex items-center justify-center">
                      <Gift className="text-orange-400" size={16} />
                    </div>
                    <h3 className="text-base md:text-lg font-bold text-white tracking-wide">
                      Career Support
                    </h3>
                  </div>

                  <div className="space-y-4 md:space-y-6 relative z-10 flex-1 flex flex-col justify-center">
                    {careerSupportItems.map((item, idx) => (
                      <motion.div
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: (idx + jobSearchItems.length) * 0.04 }}
                        key={idx}
                        className="flex items-start gap-3 group/item cursor-default"
                      >
                        <div className="mt-0.5 bg-orange-500/10 p-0.5 rounded-full group-hover/item:bg-orange-500/20 transition-colors">
                          <span className="text-xs flex-shrink-0">🎁</span>
                        </div>
                        <p className="text-gray-300 text-xs md:text-sm leading-relaxed group-hover/item:text-white transition-colors duration-200 font-medium">
                          {item}
                        </p>
                      </motion.div>
                    ))}
                  </div>
                </div>

              </div>
            </div>

            {/* Footer: Exact design from Webinar Benefits modal */}
            <div className="px-4 pt-3.5 pb-5 md:px-10 md:py-6 bg-[#0b0f14]/95 backdrop-blur-xl border-t border-white/10 flex-shrink-0 flex flex-col sm:flex-row items-center justify-between gap-3.5 w-full">
              <div className="text-center sm:text-left">
                <div className="flex items-baseline justify-center sm:justify-start gap-1.5 mb-0.5 flex-wrap">
                  <span className="text-xl md:text-2xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-pink-400 to-orange-400">
                    ₹299
                  </span>
                  <span className="text-xs md:text-sm font-bold text-gray-300">/ month</span>
                  <span className="text-[11px] text-emerald-300/90 font-medium">(GST included)</span>
                </div>
                <p className="text-gray-400 text-xs md:text-sm font-medium">
                  Cancel anytime. No long-term lock-in.
                </p>
              </div>

              <button
                onClick={onClose}
                className="w-full sm:w-auto relative overflow-hidden flex items-center justify-center gap-2 bg-gradient-to-r from-pink-500 to-orange-500 hover:from-pink-600 hover:to-orange-600 text-white font-bold py-3.5 px-6 md:px-8 rounded-xl shadow-[0_0_20px_rgba(255,77,141,0.3)] hover:shadow-[0_0_30px_rgba(255,100,50,0.5)] transition-all duration-300 hover:scale-[1.02] transform active:scale-98 whitespace-nowrap text-sm md:text-base group cursor-pointer"
              >
                {/* Premium Shine Sweep Animation */}
                <div className="absolute inset-y-0 -left-[100%] w-[50%] z-10 block transform -skew-x-12 bg-gradient-to-r from-transparent via-white/20 to-transparent pointer-events-none shine-element"></div>

                <span className="relative z-20 flex items-center gap-2">
                  <span>Got It, Continue</span>
                  <ArrowRight size={16} className="group-hover:translate-x-1 transition-transform duration-200" />
                </span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
      <style>{`
        @keyframes shine-sweep {
          0% { left: -100%; }
          100% { left: 150%; }
        }
        .group:hover .shine-element {
          animation: shine-sweep 0.95s cubic-bezier(0.25, 1, 0.5, 1) forwards;
        }
      `}</style>
    </AnimatePresence>
  );
}
