import { useState, useEffect } from 'react';
import { 
  CheckCircle,
  Sparkles,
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
  const [verificationToken, setVerificationToken] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [initialManageOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    const val = params.get('manage');
    return val === '1' || val === 'true';
  });

  useEffect(() => {
    // Track JobAssistancePageView on initial page mount
    trackJobAssistanceEvent('JobAssistancePageView', {
      page: '/job-assistance',
      title: 'SMVEN Job Assistance',
    });
    // Scroll to top
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  const handleRegistrationSuccess = (leadData, otpVerificationToken = '', sessionAccessToken = '') => {
    setRegistrationData(leadData);
    setVerificationToken(otpVerificationToken);
    setAccessToken(sessionAccessToken);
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
      <main className="flex-grow pt-[86px] sm:pt-[94px] lg:pt-[104px] min-h-screen flex flex-col justify-between">
        {isSuccess ? (
          <section className="py-12 md:py-20 px-4 flex-grow flex items-center justify-center">
            <JobAssistanceSuccess
              registrationData={registrationData}
              verificationToken={verificationToken}
              accessToken={accessToken}
              onLeadUpdated={(updated) => setRegistrationData(updated)}
            />
          </section>
        ) : (
          <section className="relative flex-grow flex items-center justify-center py-10 lg:py-16 overflow-hidden">
            {/* Background Gradients matching homepage hero */}
            <div className="absolute top-0 left-0 w-full h-full pointer-events-none">
              <div className="absolute top-[-10%] left-[-10%] w-[45%] h-[45%] bg-purple-900/20 blur-[130px] rounded-full" />
              <div className="absolute bottom-[-10%] right-[-10%] w-[45%] h-[45%] bg-orange-900/20 blur-[130px] rounded-full" />
            </div>

            <div className="w-full max-w-[1400px] mx-auto px-6 sm:px-10 md:px-16 lg:px-20 xl:px-24 flex flex-col lg:flex-row gap-10 lg:gap-12 items-center justify-between relative z-10">
              {/* Left Column: Job Assistance Content */}
              <div className="flex flex-col items-center lg:items-start text-center lg:text-left w-full lg:flex-1 max-w-2xl mx-auto lg:mx-0">
                {/* Small Label */}
                <div className="inline-flex items-center gap-2 px-[14px] py-[6px] rounded-full mb-6 border border-[rgba(255,0,100,0.4)] bg-[rgba(255,0,100,0.1)] shadow-[0_0_20px_rgba(255,0,100,0.2)]">
                  <span className="text-xs sm:text-sm font-bold text-[#ff0064] tracking-wide flex items-center gap-1.5">
                    ⚡ SMVEN Career Acceleration Service
                  </span>
                </div>

                {/* Main Heading */}
                <h1 className="text-3xl sm:text-4xl md:text-5xl lg:text-[46px] xl:text-[54px] font-extrabold text-white leading-[1.12] tracking-tight mb-4">
                  <span className="block">Your Next Job Search,</span>
                  <span className="bg-gradient-to-r from-pink-500 via-rose-400 to-orange-400 bg-clip-text text-transparent block">
                    Made Easier!
                  </span>
                </h1>

                {/* Description */}
                <p className="text-base sm:text-lg lg:text-xl text-gray-300 font-medium mb-8 max-w-xl leading-relaxed">
                  Get tailored job opportunities and application assistance based on your skills, experience and career goals.
                </p>

                {/* 3 Simple Benefit Points */}
                <div className="w-full space-y-5 sm:space-y-6 mb-10 text-left">
                  <div className="flex items-start gap-3">
                    <div className="mt-1 bg-pink-500/10 p-1 rounded-full flex-shrink-0">
                      <CheckCircle className="w-[18px] h-[18px] text-pink-500 flex-shrink-0" />
                    </div>
                    <p className="text-white text-[15px] sm:text-base xl:text-[17px] xl:whitespace-nowrap font-bold leading-relaxed">
                      Relevant job opportunities matched to your skills and experience.
                    </p>
                  </div>

                  <div className="flex items-start gap-3">
                    <div className="mt-1 bg-pink-500/10 p-1 rounded-full flex-shrink-0">
                      <CheckCircle className="w-[18px] h-[18px] text-pink-500 flex-shrink-0" />
                    </div>
                    <p className="text-white text-[15px] sm:text-base xl:text-[17px] font-bold leading-relaxed">
                      Resume optimization and direct application assistance.
                    </p>
                  </div>

                  <div className="flex items-start gap-3">
                    <div className="mt-1 bg-pink-500/10 p-1 rounded-full flex-shrink-0">
                      <CheckCircle className="w-[18px] h-[18px] text-pink-500 flex-shrink-0" />
                    </div>
                    <p className="text-white text-[15px] sm:text-base xl:text-[17px] font-bold leading-relaxed">
                      Career guidance and technical interview preparation.
                    </p>
                  </div>
                </div>

                {/* Supporting Line */}
                <p className="text-xs sm:text-sm text-gray-400 font-medium flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-pink-400 shrink-0" />
                  <span>Take the next step towards your career goals with SMVEN.</span>
                </p>
              </div>

              {/* Right Column: Registration Card */}
              <div className="w-full lg:w-[460px] xl:w-[480px] flex-shrink-0 flex justify-center lg:justify-end items-center pb-12 lg:pb-0">
                <JobAssistanceForm
                  onSuccess={handleRegistrationSuccess}
                  defaultManageOpen={initialManageOpen}
                />
              </div>
            </div>
          </section>
        )}

        {/* Footer */}
        <Footer />
      </main>

      {/* Floating WhatsApp button */}
      <WhatsAppFloat />
    </div>
  );
}
