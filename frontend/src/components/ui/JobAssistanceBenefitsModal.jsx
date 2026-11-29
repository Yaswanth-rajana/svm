import React, { useEffect } from 'react';
import { X, Briefcase, FileCheck, Target, Compass, CheckCircle2, AlertCircle } from 'lucide-react';

export default function JobAssistanceBenefitsModal({ isOpen, onClose }) {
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

  if (!isOpen) return null;

  const benefits = [
    {
      icon: <Target className="w-5 h-5 text-pink-400" />,
      title: "Targeted Role & Profile Mapping",
      desc: "Our career specialists review your technical skills and map you to relevant Cloud, DevOps, Server, Virtualization, Storage, or Backup engineering openings.",
    },
    {
      icon: <FileCheck className="w-5 h-5 text-orange-400" />,
      title: "Resume & Profile Positioning",
      desc: "Actionable feedback to optimize your resume presentation so it highlights real enterprise tools, hypervisors, cloud platforms, and practical strengths.",
    },
    {
      icon: <Briefcase className="w-5 h-5 text-pink-400" />,
      title: "Direct Application Assistance",
      desc: "Assistance in submitting applications directly to verified hiring companies and staffing partners actively looking for infrastructure talent.",
    },
    {
      icon: <Compass className="w-5 h-5 text-orange-400" />,
      title: "Interview & Role Readiness Guidance",
      desc: "Practical guidance on commonly tested technical questions, scenario-based architecture discussions, and home lab talking points.",
    },
  ];

  return (
    <div className="fixed inset-0 z-[250] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
      <div 
        className="relative w-full max-w-2xl bg-[#0d121a] border border-white/10 rounded-2xl p-6 md:p-8 shadow-2xl shadow-pink-500/10 text-white max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-5 right-5 w-8 h-8 flex items-center justify-center rounded-full bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white transition-colors"
          aria-label="Close modal"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Modal Header */}
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-pink-500/20 to-orange-500/20 border border-pink-500/30 flex items-center justify-center text-pink-400">
            <Briefcase className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xl md:text-2xl font-bold bg-gradient-to-r from-white via-gray-200 to-gray-400 bg-clip-text text-transparent">
              SMVEN Job Assistance Benefits
            </h3>
            <p className="text-xs md:text-sm text-gray-400">
              Personalized support designed to accelerate your IT job search
            </p>
          </div>
        </div>

        {/* Benefits Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          {benefits.map((b, i) => (
            <div key={i} className="p-4 rounded-xl bg-white/[0.03] border border-white/5 hover:border-pink-500/20 transition-all">
              <div className="flex items-center gap-2.5 mb-2">
                <div className="p-1.5 rounded-lg bg-white/5">
                  {b.icon}
                </div>
                <h4 className="text-sm font-semibold text-white">{b.title}</h4>
              </div>
              <p className="text-xs text-gray-400 leading-relaxed">
                {b.desc}
              </p>
            </div>
          ))}
        </div>

        {/* Transparent Service Notice */}
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 flex items-start gap-3 mb-6">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-amber-400" />
          <div className="text-xs leading-relaxed">
            <span className="font-bold text-amber-200">Our Commitment to Transparency:</span>{' '}
            SMVEN provides active application assistance, profile review, job matching, and career preparation. We connect you with hiring partners and open roles, but we do not make unsupported promises or guarantees of job placement.
          </div>
        </div>

        {/* Pricing Summary */}
        <div className="p-4 rounded-xl bg-gradient-to-r from-pink-500/10 via-purple-500/5 to-orange-500/10 border border-pink-500/20 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div>
            <span className="text-xs text-gray-400 uppercase tracking-wider font-semibold">Service Fee</span>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-extrabold text-white">₹299</span>
              <span className="text-xs text-gray-400">/ first month</span>
            </div>
            <p className="text-[11px] text-gray-400 mt-0.5">Cancel anytime. No long-term lock-in.</p>
          </div>
          <button
            onClick={onClose}
            className="w-full sm:w-auto px-6 py-2.5 rounded-full bg-gradient-to-r from-pink-500 to-orange-500 text-white font-bold text-xs uppercase tracking-wider hover:opacity-95 transition-opacity"
          >
            Got it, Continue
          </button>
        </div>
      </div>
    </div>
  );
}
