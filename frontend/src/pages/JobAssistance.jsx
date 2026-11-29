import React, { useState, useEffect } from 'react';
import { 
  Target, 
  FileCheck2, 
  Compass, 
  CheckCircle, 
  ShieldCheck, 
  Sparkles,
  ArrowRight
} from 'lucide-react';

import Navbar from '../components/layout/Navbar';
import AnnouncementBar from '../components/layout/AnnouncementBar';
import Footer from '../components/layout/Footer';
import WhatsAppFloat from '../components/ui/WhatsAppFloat';
import JobAssistanceForm from '../components/jobAssistance/JobAssistanceForm';
import JobAssistanceSuccess from '../components/jobAssistance/JobAssistanceSuccess';
import { trackJobAssistanceEvent } from '../utils/metaPixel';

export default function JobAssistance() {
  const [isSuccess, setIsSuccess] = useState(false);
  const [registrationData, setRegistrationData] = useState(null);

  useEffect(() => {
    // Track JobAssistancePageView on initial page mount
    trackJobAssistanceEvent('JobAssistancePageView', {
      page: '/job-assistance',
      title: 'SMVEN Job Assistance',
    });
    // Scroll to top
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  const handleRegistrationSuccess = (leadData) => {
    setRegistrationData(leadData);
    setIsSuccess(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-black text-white flex flex-col font-sans selection:bg-pink-500 selection:text-white">
      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-[100] flex flex-col w-full">
        <Navbar />
        <AnnouncementBar />
      </header>

      {/* Main Content Area */}
      <main className="flex-grow pt-[100px] md:pt-[124px]">
        {isSuccess ? (
          <section className="py-12 md:py-20 px-4">
            <JobAssistanceSuccess registrationData={registrationData} />
          </section>
        ) : (
          <>
            {/* Hero Section */}
            <section className="relative overflow-hidden pt-8 pb-12 md:pt-16 md:pb-20 border-b border-white/5">
              {/* Background Glows */}
              <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[300px] md:w-[700px] md:h-[400px] bg-gradient-to-tr from-pink-600/15 via-rose-500/10 to-orange-500/15 blur-[120px] pointer-events-none rounded-full" />

              <div className="max-w-[1200px] mx-auto px-4 sm:px-6 md:px-12 relative z-10 text-center">
                {/* Service Tag */}
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-pink-500/15 to-orange-500/15 border border-pink-500/30 text-pink-400 text-xs font-bold uppercase tracking-wider mb-6 shadow-sm">
                  <Sparkles className="w-3.5 h-3.5 text-orange-400 animate-pulse" />
                  <span>SMVEN Career Acceleration Service</span>
                </div>

                {/* Hero Title */}
                <h1 className="text-3xl sm:text-5xl md:text-6xl font-black tracking-tight leading-[1.1] mb-5">
                  <span className="block text-white">Your Next Job Search,</span>
                  <span className="text-transparent bg-clip-text bg-gradient-to-r from-pink-500 via-rose-400 to-orange-400">
                    Made Easier!
                  </span>
                </h1>

                {/* Subtitle */}
                <p className="text-base sm:text-lg md:text-xl text-gray-300 max-w-2xl mx-auto leading-relaxed mb-8">
                  Get tailored job opportunities and application assistance based on your skills, experience and career goals.
                </p>

                {/* Pricing Highlight Pill */}
                <div className="inline-flex flex-col sm:flex-row items-center gap-3 px-6 py-3 rounded-2xl bg-white/[0.04] border border-white/10 mb-12 shadow-lg shadow-black/40">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-2xl sm:text-3xl font-black text-transparent bg-clip-text bg-gradient-to-r from-pink-400 to-orange-400">
                      ₹299
                    </span>
                    <span className="text-xs sm:text-sm text-gray-400 font-medium">/ month</span>
                  </div>
                  <span className="hidden sm:inline text-gray-600">•</span>
                  <span className="text-xs text-gray-300 font-medium">
                    Covers your first month of dedicated job matching & profile assistance
                  </span>
                </div>

                {/* 3 Core Benefit Cards */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5 max-w-4xl mx-auto text-left">
                  {/* Card 1 */}
                  <div className="p-5 sm:p-6 rounded-2xl bg-[#0c1017] border border-white/10 hover:border-pink-500/30 transition-all duration-300 group shadow-lg shadow-black/50">
                    <div className="w-10 h-10 rounded-xl bg-pink-500/10 border border-pink-500/20 text-pink-400 flex items-center justify-center mb-4 group-hover:scale-105 transition-transform">
                      <Target className="w-5 h-5" />
                    </div>
                    <h3 className="text-base font-bold text-white mb-2">Relevant Job Opportunities</h3>
                    <p className="text-xs sm:text-sm text-gray-400 leading-relaxed">
                      Handpicked technical openings matched directly to your expertise in Cloud, DevOps, Virtualization, and Systems Administration.
                    </p>
                  </div>

                  {/* Card 2 */}
                  <div className="p-5 sm:p-6 rounded-2xl bg-[#0c1017] border border-white/10 hover:border-orange-500/30 transition-all duration-300 group shadow-lg shadow-black/50">
                    <div className="w-10 h-10 rounded-xl bg-orange-500/10 border border-orange-500/20 text-orange-400 flex items-center justify-center mb-4 group-hover:scale-105 transition-transform">
                      <FileCheck2 className="w-5 h-5" />
                    </div>
                    <h3 className="text-base font-bold text-white mb-2">Application Assistance</h3>
                    <p className="text-xs sm:text-sm text-gray-400 leading-relaxed">
                      Direct resume presentation to hiring partners, application tracking, and profile optimization to ensure your credentials get seen.
                    </p>
                  </div>

                  {/* Card 3 */}
                  <div className="p-5 sm:p-6 rounded-2xl bg-[#0c1017] border border-white/10 hover:border-pink-500/30 transition-all duration-300 group shadow-lg shadow-black/50">
                    <div className="w-10 h-10 rounded-xl bg-pink-500/10 border border-pink-500/20 text-pink-400 flex items-center justify-center mb-4 group-hover:scale-105 transition-transform">
                      <Compass className="w-5 h-5" />
                    </div>
                    <h3 className="text-base font-bold text-white mb-2">Career Guidance & Support</h3>
                    <p className="text-xs sm:text-sm text-gray-400 leading-relaxed">
                      Practical guidance on technical interview preparation, enterprise scenario questions, and positioning home-lab project experience.
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Registration Form Section */}
            <section id="register-form" className="py-12 md:py-20 px-4 sm:px-6 relative">
              <div className="max-w-[720px] mx-auto">
                <div className="bg-[#0c1017] border border-white/10 rounded-3xl p-6 sm:p-8 md:p-10 shadow-2xl shadow-black/80 relative">
                  {/* Subtle Top Gradient Line */}
                  <div className="absolute top-0 left-8 right-8 h-[2px] bg-gradient-to-r from-transparent via-pink-500/50 to-transparent" />

                  <div className="text-center mb-8">
                    <span className="text-[11px] uppercase tracking-wider font-bold text-pink-400">Step Into Your Next Role</span>
                    <h2 className="text-2xl sm:text-3xl font-extrabold text-white mt-1 mb-2">
                      Register for SMVEN Job Assistance
                    </h2>
                    <p className="text-xs sm:text-sm text-gray-400 max-w-md mx-auto">
                      Fill in your profile details and upload your PDF resume. Pay ₹299 to begin your 1st month of personalized job assistance.
                    </p>
                  </div>

                  <JobAssistanceForm onSuccess={handleRegistrationSuccess} />
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Footer & Floating WhatsApp */}
      <Footer />
      <WhatsAppFloat />
    </div>
  );
}
