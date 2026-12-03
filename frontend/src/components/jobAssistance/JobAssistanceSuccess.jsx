import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import {
  CheckCircle2,
  ArrowRight,
  ShieldCheck,
  Mail,
  Phone,
  Calendar,
  User,
  Briefcase,
  MapPin,
  Clock,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { getApiUrl } from '../../config/apiConfig';
import JobAssistanceManageModal from './JobAssistanceManageModal';
import {
  formatDisplayDate,
  getPricingDisplay,
  getStatusPresentation,
} from './subscriptionPresentation';

export default function JobAssistanceSuccess({
  registrationData,
  verificationToken = '',
  accessToken = '',
  onLeadUpdated,
}) {
  const [refreshedLead, setRefreshedLead] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [isManageOpen, setIsManageOpen] = useState(false);

  const leadData = refreshedLead || registrationData || {};
  const authToken = accessToken || verificationToken;

  // Poll/refresh once briefly if subscription is awaiting capture or activation webhook
  useEffect(() => {
    const awaitingConfirmation =
      leadData?.subscriptionStatus === 'CREATED' ||
      leadData?.subscriptionStatus === 'AUTHENTICATED' ||
      (leadData?.subscriptionStatus === 'ACTIVE' && leadData?.paymentStatus !== 'PAID');
    if (!leadData?.id || !authToken || !awaitingConfirmation) return;
    const timer = window.setTimeout(async () => {
      try {
        const API_URL = getApiUrl();
        const res = await axios.get(`${API_URL}/api/job-assistance/${leadData.id}`, {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (res.data?.success && res.data?.lead) {
          setRefreshedLead(res.data.lead);
          onLeadUpdated && onLeadUpdated(res.data.lead);
        }
      } catch {
        // non-blocking refresh
      }
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [leadData?.id, leadData?.subscriptionStatus, leadData?.paymentStatus, authToken, onLeadUpdated]);

  const handleManualRefresh = async () => {
    if (!leadData?.id || !authToken) return;
    setRefreshing(true);
    try {
      const API_URL = getApiUrl();
      const res = await axios.get(`${API_URL}/api/job-assistance/${leadData.id}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.data?.success && res.data?.lead) {
        setRefreshedLead(res.data.lead);
        onLeadUpdated && onLeadUpdated(res.data.lead);
      }
    } catch {
      // ignore error
    } finally {
      setRefreshing(false);
    }
  };

  const data = leadData || {};
  const presentation = getStatusPresentation(data);
  const pricing = getPricingDisplay(data);
  const paymentDate = data.paymentDate
    ? new Date(data.paymentDate).toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : new Date().toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });

  const nextBillingFormatted = formatDisplayDate(data.nextBillingAt || data.currentPeriodEnd);

  const iconBgClass =
    presentation.accent === 'emerald'
      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400 shadow-emerald-500/20'
      : presentation.accent === 'amber'
      ? 'bg-amber-500/10 border-amber-500/30 text-amber-400 shadow-amber-500/20'
      : presentation.accent === 'rose'
      ? 'bg-rose-500/10 border-rose-500/30 text-rose-400 shadow-rose-500/20'
      : 'bg-blue-500/10 border-blue-500/30 text-blue-400 shadow-blue-500/20';

  return (
    <div className="w-full max-w-3xl mx-auto p-4 sm:p-6 md:p-8 animate-fadeIn">
      {/* Status Banner */}
      <div className="text-center mb-8">
        <div
          className={`inline-flex items-center justify-center w-16 h-16 sm:w-20 sm:h-20 rounded-full border-2 mb-4 shadow-lg ${iconBgClass}`}
        >
          {presentation.accent === 'amber' || presentation.accent === 'rose' ? (
            <AlertTriangle className="w-8 h-8 sm:w-10 sm:h-10" />
          ) : presentation.accent === 'blue' ? (
            <Clock className="w-8 h-8 sm:w-10 sm:h-10" />
          ) : (
            <CheckCircle2 className="w-8 h-8 sm:w-10 sm:h-10" />
          )}
        </div>
        <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-white mb-3">
          {presentation.headline}
        </h1>
        <p className="text-sm sm:text-base text-gray-300 max-w-xl mx-auto leading-relaxed">
          {presentation.subtext}
        </p>
      </div>

      {/* Subscription & Registration Details Card */}
      <div className="bg-[#0d121a] border border-white/10 rounded-2xl p-5 sm:p-7 shadow-2xl shadow-black/60 mb-8">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between pb-5 border-b border-white/10 gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] uppercase tracking-wider font-bold text-pink-400">
                {presentation.badge}
              </span>
              {data.id && (
                <button
                  type="button"
                  onClick={handleManualRefresh}
                  title="Refresh live subscription status"
                  className="text-gray-400 hover:text-white p-1 rounded hover:bg-white/5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                </button>
              )}
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-white">
              {presentation.isLegacySingle
                ? 'SMVEN Job Assistance – Month 1'
                : 'SMVEN Job Assistance – Monthly AutoPay'}
            </h2>
          </div>
          <div className="text-left sm:text-right">
            <span
              className={`text-2xl sm:text-3xl font-black ${
                presentation.isPaymentConfirmed
                  ? 'text-emerald-400'
                  : presentation.accent === 'rose'
                  ? 'text-rose-400'
                  : 'text-amber-300'
              }`}
            >
              ₹{pricing.totalAmount}{presentation.isLegacySingle ? '' : '/month'}
            </span>
            {pricing.hasGst && !presentation.isLegacySingle && (
              <span className="block text-[11px] text-emerald-300/90">
                GST included ({pricing.gstRate}%)
              </span>
            )}
            <span className="block text-[11px] text-gray-400">
              {!presentation.isPaymentConfirmed
                ? `Awaiting verified ₹${pricing.totalAmount} payment capture`
                : presentation.isLegacySingle
                ? 'Paid in full (INR)'
                : 'Recurring monthly AutoPay · Cancel anytime'}
            </span>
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
              <span className="text-gray-500 block text-[11px]">
                {nextBillingFormatted ? 'Next Billing / Cycle End' : 'Authorization Date'}
              </span>
              <span className="font-semibold text-white">
                {nextBillingFormatted || paymentDate}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-gray-300">
            <Briefcase className="w-4 h-4 text-orange-400 shrink-0" />
            <div>
              <span className="text-gray-500 block text-[11px]">Working Profile</span>
              <span className="font-semibold text-white">
                {data.workingProfile || data.preferredRole || 'Not specified'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-gray-300">
            <MapPin className="w-4 h-4 text-orange-400 shrink-0" />
            <div>
              <span className="text-gray-500 block text-[11px]">Subscription State</span>
              <span className="font-semibold text-white">
                {data.subscriptionStatus || 'AUTHENTICATED'}
              </span>
            </div>
          </div>
        </div>

        {/* Transaction Identifiers */}
        <div className="pt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-[11px] text-gray-400 font-mono">
          <div>
            <span className="text-gray-500 block">Receipt:</span>
            <span className="text-gray-300">
              {presentation.isPaymentConfirmed
                ? data.receiptNumber || 'N/A'
                : 'Pending payment verification'}
            </span>
          </div>
          <div>
            <span className="text-gray-500 block">Payment ID:</span>
            <span className="text-gray-300">{data.razorpayPaymentId || 'N/A'}</span>
          </div>
          <div>
            <span className="text-gray-500 block">Subscription ID:</span>
            <span className="text-gray-300">
              {data.razorpaySubscriptionId || data.razorpayOrderId || 'N/A'}
            </span>
          </div>
        </div>

        {/* Manage / Cancel AutoPay CTA (only for recurring subscriptions) */}
        {!presentation.isLegacySingle && data.razorpaySubscriptionId && (
          <div className="mt-5 pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-xs text-gray-400">
              Already subscribed? View billing history or stop AutoPay anytime.
            </span>
            <button
              type="button"
              onClick={() => setIsManageOpen(true)}
              className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-white transition-colors cursor-pointer"
            >
              Manage / Cancel AutoPay
            </button>
          </div>
        )}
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
              <strong>Profile Review (24–48 Hours):</strong> Our career team reviews your profile and career goals against relevant partner openings.
            </span>
          </li>
          <li className="flex items-start gap-3">
            <span className="w-6 h-6 rounded-full bg-pink-500/20 text-pink-400 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
              2
            </span>
            <span>
              <strong>Onboarding & Billing Confirmation:</strong> You receive email confirmations for your ₹{pricing.totalAmount}/month subscription{pricing.hasGst ? ` (including ${pricing.gstRate}% GST)` : ''} and onboarding steps.
            </span>
          </li>
          <li className="flex items-start gap-3">
            <span className="w-6 h-6 rounded-full bg-pink-500/20 text-pink-400 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
              3
            </span>
            <span>
              <strong>Ongoing Monthly Support:</strong> Your AutoPay renews monthly until you choose to cancel — cancel anytime with no lock-in.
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
          href="https://wa.me/917307765051?text=Hi%20SMVEN%2C%20I%20have%20subscribed%20to%20Job%20Assistance"
          target="_blank"
          rel="noopener noreferrer"
          className="w-full sm:w-auto px-8 py-3 rounded-full bg-gradient-to-r from-pink-500 to-orange-500 hover:opacity-95 text-white font-bold text-sm transition-all shadow-lg shadow-pink-500/20 text-center flex items-center justify-center gap-2"
        >
          Contact Career Support on WhatsApp
          <ArrowRight className="w-4 h-4" />
        </a>
      </div>

      <JobAssistanceManageModal
        isOpen={isManageOpen}
        onClose={() => setIsManageOpen(false)}
        initialLead={data}
        initialVerificationToken={verificationToken}
        onLeadUpdated={(updated) => {
          setRefreshedLead(updated);
          onLeadUpdated && onLeadUpdated(updated);
        }}
      />
    </div>
  );
}
