import React from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, FileText, ArrowRight, ShieldCheck, Mail, Phone, Calendar, User, Briefcase, MapPin } from 'lucide-react';

export default function JobAssistanceSuccess({ registrationData }) {
  const data = registrationData || {};
  const paymentDate = data.paymentDate ? new Date(data.paymentDate).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }) : new Date().toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="w-full max-w-3xl mx-auto p-4 sm:p-6 md:p-8 animate-fadeIn">
      {/* Success Banner */}
      <div className="text-center mb-8">
        <div className="inline-flex items-center justify-center w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-emerald-500/10 border-2 border-emerald-500/30 text-emerald-400 mb-4 shadow-lg shadow-emerald-500/20">
          <CheckCircle2 className="w-8 h-8 sm:w-10 sm:h-10" />
        </div>
        <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-white mb-3">
          Your Job Assistance Registration is Successful!
        </h1>
        <p className="text-sm sm:text-base text-gray-300 max-w-xl mx-auto leading-relaxed">
          Thank you for registering with SMVEN. We have received your details and payment. Our team will review your profile and follow the appropriate onboarding process.
        </p>
      </div>

      {/* Payment & Registration Details Card */}
      <div className="bg-[#0d121a] border border-white/10 rounded-2xl p-5 sm:p-7 shadow-2xl shadow-black/60 mb-8">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between pb-5 border-b border-white/10 gap-2">
          <div>
            <span className="text-[11px] uppercase tracking-wider font-bold text-pink-400">Payment Confirmed</span>
            <h2 className="text-lg sm:text-xl font-bold text-white">SMVEN Job Assistance – 1st Month</h2>
          </div>
          <div className="text-left sm:text-right">
            <span className="text-2xl sm:text-3xl font-black text-emerald-400">₹{data.amount || 299}</span>
            <span className="block text-[11px] text-gray-400">Paid in full (INR)</span>
          </div>
        </div>

        {/* Key-Value Details Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-5 border-b border-white/10 text-xs sm:text-sm">
          <div className="flex items-center gap-2.5 text-gray-300">
            <User className="w-4 h-4 text-pink-400 shrink-0" />
            <div>
              <span className="text-gray-500 block text-[11px]">Candidate Name</span>
              <span className="font-semibold text-white">{data.name || 'Candidate'}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-gray-300">
            <Mail className="w-4 h-4 text-pink-400 shrink-0" />
            <div>
              <span className="text-gray-500 block text-[11px]">Registered Email</span>
              <span className="font-semibold text-white">{data.email}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-gray-300">
            <Phone className="w-4 h-4 text-pink-400 shrink-0" />
            <div>
              <span className="text-gray-500 block text-[11px]">Contact Phone</span>
              <span className="font-semibold text-white">{data.phone}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-gray-300">
            <Calendar className="w-4 h-4 text-pink-400 shrink-0" />
            <div>
              <span className="text-gray-500 block text-[11px]">Payment Date</span>
              <span className="font-semibold text-white">{paymentDate}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-gray-300">
            <Briefcase className="w-4 h-4 text-orange-400 shrink-0" />
            <div>
              <span className="text-gray-500 block text-[11px]">Target Role</span>
              <span className="font-semibold text-white">{data.preferredRole || 'Not specified'}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-gray-300">
            <MapPin className="w-4 h-4 text-orange-400 shrink-0" />
            <div>
              <span className="text-gray-500 block text-[11px]">Target Location</span>
              <span className="font-semibold text-white">{data.preferredLocation || 'Any'}</span>
            </div>
          </div>
        </div>

        {/* Transaction Identifiers */}
        <div className="pt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-[11px] text-gray-400 font-mono">
          <div>
            <span className="text-gray-500 block">Receipt:</span>
            <span className="text-gray-300">{data.receiptNumber || 'N/A'}</span>
          </div>
          <div>
            <span className="text-gray-500 block">Payment ID:</span>
            <span className="text-gray-300">{data.razorpayPaymentId || 'N/A'}</span>
          </div>
          <div>
            <span className="text-gray-500 block">Order ID:</span>
            <span className="text-gray-300">{data.razorpayOrderId || 'N/A'}</span>
          </div>
        </div>
      </div>

      {/* Next Steps Card */}
      <div className="bg-white/[0.03] border border-white/10 rounded-2xl p-5 sm:p-6 mb-8 text-left">
        <h3 className="text-base sm:text-lg font-bold text-white mb-4 flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-emerald-400" />
          What Happens Next?
        </h3>
        <ol className="space-y-3 text-xs sm:text-sm text-gray-300">
          <li className="flex items-start gap-3">
            <span className="w-6 h-6 rounded-full bg-pink-500/20 text-pink-400 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
              1
            </span>
            <span>
              <strong>Resume Review (24–48 Hours):</strong> Our technical career team reviews your uploaded resume against open partner positions.
            </span>
          </li>
          <li className="flex items-start gap-3">
            <span className="w-6 h-6 rounded-full bg-pink-500/20 text-pink-400 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
              2
            </span>
            <span>
              <strong>Onboarding Communication:</strong> You will receive a WhatsApp message and email confirming your active Job Assistance window.
            </span>
          </li>
          <li className="flex items-start gap-3">
            <span className="w-6 h-6 rounded-full bg-pink-500/20 text-pink-400 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
              3
            </span>
            <span>
              <strong>Curated Opportunities:</strong> We start sharing verified openings aligned with your target role ({data.preferredRole}) and location.
            </span>
          </li>
        </ol>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
        <Link
          to="/"
          className="w-full sm:w-auto px-8 py-3 rounded-full bg-white/10 hover:bg-white/20 text-white font-semibold text-sm transition-all text-center"
        >
          Return to Homepage
        </Link>
        <a
          href="https://wa.me/917307765051?text=Hi%20SMVEN%2C%20I%20have%20registered%20for%20Job%20Assistance"
          target="_blank"
          rel="noopener noreferrer"
          className="w-full sm:w-auto px-8 py-3 rounded-full bg-gradient-to-r from-pink-500 to-orange-500 hover:opacity-95 text-white font-bold text-sm transition-all shadow-lg shadow-pink-500/20 text-center flex items-center justify-center gap-2"
        >
          Contact Career Support on WhatsApp
          <ArrowRight className="w-4 h-4" />
        </a>
      </div>
    </div>
  );
}
