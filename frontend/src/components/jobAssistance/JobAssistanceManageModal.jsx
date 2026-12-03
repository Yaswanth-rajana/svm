import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import {
  X,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Calendar,
  CreditCard,
  ExternalLink,
  Ban,
  User,
  Mail,
} from 'lucide-react';
import { getApiUrl } from '../../config/apiConfig';
import { getPricingDisplay } from './subscriptionPresentation';

const STATUS_BADGE_CONFIG = {
  ACTIVE: {
    label: 'Active (AutoPay)',
    classes: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  AUTHENTICATED: {
    label: 'Authorized (Activating)',
    classes: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
  },
  CREATED: {
    label: 'Authorization Pending',
    classes: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  PENDING: {
    label: 'Payment Pending (Retrying)',
    classes: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  HALTED: {
    label: 'Halted (Payment Failed)',
    classes: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  },
  PAUSED: {
    label: 'Paused',
    classes: 'bg-gray-500/15 text-gray-300 border-gray-500/30',
  },
  CANCELLED: {
    label: 'Cancelled',
    classes: 'bg-gray-500/15 text-gray-300 border-gray-500/30',
  },
  COMPLETED: {
    label: 'Completed',
    classes: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  EXPIRED: {
    label: 'Expired',
    classes: 'bg-gray-500/15 text-gray-400 border-gray-500/30',
  },
};

function formatDateDisplay(value) {
  if (!value) return 'N/A';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'N/A';
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function maskEmailClient(email) {
  const s = String(email || '').trim().toLowerCase();
  if (!s || !s.includes('@')) return '';
  const [user, domain] = s.split('@');
  if (user.length <= 2) return `${user[0] || '*'}***@${domain}`;
  return `${user[0]}***${user[user.length - 1]}@${domain}`;
}

export default function JobAssistanceManageModal({
  isOpen,
  onClose,
  initialLead = null,
  initialVerificationToken = '',
  onLeadUpdated,
}) {
  const [emailInput, setEmailInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [candidateMeta, setCandidateMeta] = useState(null);
  const [subscriptionsOverride, setSubscriptionsOverride] = useState(null);
  const [manageTokenOverride, setManageTokenOverride] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [confirmCancelId, setConfirmCancelId] = useState('');
  const [cancelImmediately, setCancelImmediately] = useState(false);
  const [cancellingId, setCancellingId] = useState('');

  const activeAuthToken = manageTokenOverride || initialVerificationToken || '';
  const subscriptions = subscriptionsOverride ?? (initialLead ? [initialLead] : []);
  const displayName = candidateMeta?.name || subscriptions[0]?.name || initialLead?.name || 'Subscriber';
  const displayMaskedEmail =
    candidateMeta?.maskedEmail ||
    subscriptions[0]?.maskedEmail ||
    (initialLead?.email ? maskEmailClient(initialLead.email) : '');

  const normalizedEmail = emailInput.trim().toLowerCase();
  const isEmailFormatValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail);

  const handleClose = useCallback(() => {
    setEmailInput('');
    setOtpInput('');
    setOtpSent(false);
    setCandidateMeta(null);
    setSubscriptionsOverride(null);
    setManageTokenOverride('');
    setError('');
    setInfoMessage('');
    setConfirmCancelId('');
    setCancelImmediately(false);
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, handleClose]);

  const handleSendVerificationOtp = async () => {
    if (!isEmailFormatValid) {
      setError('Please enter a valid registered email address.');
      return;
    }

    setError('');
    setInfoMessage('');
    setLoading(true);
    try {
      const API_URL = getApiUrl();
      const res = await axios.post(`${API_URL}/api/job-assistance/subscription/lookup`, {
        email: normalizedEmail,
      });

      setOtpSent(true);
      setOtpInput('');
      setInfoMessage(
        res.data?.message ||
          'If this email address is registered with SMVEN Job Assistance AutoPay, a 6-digit verification OTP has been sent to your email.'
      );
    } catch (err) {
      setError(err.response?.data?.message || 'Could not initiate verification OTP. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyAndLookup = async (e) => {
    e.preventDefault();
    if (!isEmailFormatValid) {
      setError('Please enter a valid registered email address.');
      return;
    }
    if (!/^\d{6}$/.test(otpInput.trim())) {
      setError('Please enter the 6-digit OTP sent to your email.');
      return;
    }

    setError('');
    setInfoMessage('');
    setLoading(true);

    try {
      const API_URL = getApiUrl();
      const verifyRes = await axios.post(`${API_URL}/api/job-assistance/subscription/verify-otp`, {
        email: normalizedEmail,
        otp: otpInput.trim(),
      });

      const token = verifyRes.data?.manageToken;
      if (!token) {
        throw new Error(verifyRes.data?.message || 'OTP verification failed.');
      }

      setManageTokenOverride(token);
      if (verifyRes.data?.candidate) {
        setCandidateMeta(verifyRes.data.candidate);
      }
      const list = verifyRes.data?.subscriptions || [];
      setSubscriptionsOverride(list);
      if (list.length === 0) {
        setInfoMessage('No recurring Job Assistance AutoPay subscriptions were found for this email address.');
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Verification failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleRefreshSubscriptions = async () => {
    if (!activeAuthToken) return;
    setLoading(true);
    setError('');
    try {
      const API_URL = getApiUrl();
      const res = await axios.post(
        `${API_URL}/api/job-assistance/subscription/lookup`,
        {},
        { headers: { Authorization: `Bearer ${activeAuthToken}` } }
      );
      if (res.data?.candidate) setCandidateMeta(res.data.candidate);
      if (Array.isArray(res.data?.subscriptions)) {
        setSubscriptionsOverride(res.data.subscriptions);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Session expired. Please verify Email OTP again.');
    } finally {
      setLoading(false);
    }
  };

  const handleCancelSubscription = async (subId) => {
    if (!activeAuthToken) {
      setError('Please verify your registered email via OTP before cancelling.');
      return;
    }

    setError('');
    setInfoMessage('');
    setCancellingId(subId);

    try {
      const API_URL = getApiUrl();
      const res = await axios.post(
        `${API_URL}/api/job-assistance/subscription/cancel`,
        {
          subscriptionId: subId,
          cancelImmediately,
        },
        {
          headers: { Authorization: `Bearer ${activeAuthToken}` },
        }
      );

      const updatedLead = res.data?.lead;
      if (updatedLead) {
        setSubscriptionsOverride(
          subscriptions.map((item) =>
            item.razorpaySubscriptionId === subId ? updatedLead : item
          )
        );
        onLeadUpdated && onLeadUpdated(updatedLead);
      }

      setConfirmCancelId('');
      setInfoMessage(res.data?.message || 'Subscription cancellation confirmed.');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not cancel subscription. Please try again.');
    } finally {
      setCancellingId('');
    }
  };

  if (!isOpen || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[100000] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Manage / Cancel AutoPay"
    >
      <div
        onClick={handleClose}
        className="fixed inset-0 bg-black/80 backdrop-blur-md"
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-lg bg-[#0b0f14] border border-white/10 rounded-2xl p-6 sm:p-7 text-white shadow-2xl my-auto">
        <div className="flex items-start justify-between mb-5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-pink-500/10 border border-pink-500/20 text-pink-400">
              <ShieldCheck size={22} />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white">Manage / Cancel AutoPay</h3>
              <p className="text-xs text-gray-400 mt-0.5">
                SMVEN Job Assistance · ₹299/month (GST included)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close"
            className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-white/5 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2 text-xs text-rose-300 bg-rose-500/10 border border-rose-500/20 p-3 rounded-xl">
            <AlertCircle size={15} className="shrink-0 mt-0.5 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {infoMessage && (
          <div className="mb-4 flex items-start gap-2 text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 p-3 rounded-xl">
            <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-400" />
            <span>{infoMessage}</span>
          </div>
        )}

        {/* Step 1: Accountless Registered Email Address + Email OTP verification */}
        {!activeAuthToken ? (
          <div className="space-y-4">
            <p className="text-xs sm:text-sm text-gray-300 leading-relaxed">
              No account or password needed. Enter your registered email address to receive a one-time verification OTP and manage your ₹299/month AutoPay subscription.
            </p>

            <div className="space-y-2">
              <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                REGISTERED EMAIL ADDRESS
              </label>
              <input
                type="email"
                value={emailInput}
                onChange={(e) => {
                  setEmailInput(e.target.value);
                  setOtpSent(false);
                }}
                placeholder="Enter your registered email address"
                className="w-full py-3 px-4 bg-white/5 border border-white/10 rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none focus:border-pink-500/50"
              />
            </div>

            {!otpSent ? (
              <button
                type="button"
                disabled={loading || !isEmailFormatValid}
                onClick={handleSendVerificationOtp}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-pink-500 to-orange-500 text-white font-bold text-sm disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
              >
                {loading && <RefreshCw size={15} className="animate-spin" />}
                Send Email Verification OTP
              </button>
            ) : (
              <form onSubmit={handleVerifyAndLookup} className="space-y-3">
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-1.5">
                    Enter 6-Digit OTP Sent to Your Registered Email Address (expires in 5 min)
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                    placeholder="000000"
                    className="w-full py-3 px-4 bg-[#11161d] border border-white/10 rounded-xl text-center font-mono tracking-[0.4em] text-lg text-white focus:outline-none focus:border-pink-500/50"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={loading || otpInput.length !== 6}
                    className="flex-1 py-3 rounded-xl bg-gradient-to-r from-pink-500 to-orange-500 text-white font-bold text-sm disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {loading && <RefreshCw size={15} className="animate-spin" />}
                    Verify & Manage Subscription
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleSendVerificationOtp}
                    className="px-4 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-gray-300 cursor-pointer"
                  >
                    Resend
                  </button>
                </div>
              </form>
            )}
          </div>
        ) : (
          /* Step 2: Verified Subscription Management Portal */
          <div className="space-y-4 max-h-[68vh] overflow-y-auto pr-1">
            {/* Verified Subscriber Identity Header */}
            <div className="p-3.5 rounded-xl bg-white/[0.04] border border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-1.5 text-gray-200">
                  <User size={13} className="text-pink-400 shrink-0" />
                  <span className="font-semibold">{displayName}</span>
                </div>
                {displayMaskedEmail && (
                  <div className="flex items-center gap-1.5 text-gray-400 font-mono">
                    <Mail size={12} className="text-orange-400 shrink-0" />
                    <span>{displayMaskedEmail}</span>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={handleRefreshSubscriptions}
                disabled={loading}
                title="Refresh live Razorpay status"
                className="text-gray-400 hover:text-white p-1.5 rounded-lg hover:bg-white/5 cursor-pointer flex items-center gap-1 text-[11px]"
              >
                <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                <span>Refresh</span>
              </button>
            </div>

            {subscriptions.length === 0 ? (
              <p className="text-sm text-gray-400 text-center py-6">
                No recurring Job Assistance AutoPay subscriptions found for this email address.
              </p>
            ) : (
              subscriptions.map((sub) => {
                const status = sub.subscriptionStatus || 'CREATED';
                const badge = STATUS_BADGE_CONFIG[status] || STATUS_BADGE_CONFIG.CREATED;
                const isCancelScheduled = Boolean(sub.cancelAtCycleEnd && status !== 'CANCELLED');
                const isCancellableStatus = ['CREATED', 'AUTHENTICATED', 'ACTIVE', 'PENDING', 'HALTED', 'PAUSED'].includes(status);
                const needsPaymentResolution = ['PENDING', 'HALTED'].includes(status) && sub.shortUrl;
                const isConfirmingThis = confirmCancelId === sub.razorpaySubscriptionId;
                const subPricing = getPricingDisplay(sub);

                return (
                  <div
                    key={sub.razorpaySubscriptionId || sub.id}
                    className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-mono text-gray-400 block">
                          {sub.razorpaySubscriptionId}
                        </span>
                        <span className="text-sm font-bold text-white">
                          {sub.planName || 'SMVEN Job Assistance – Monthly AutoPay'}
                        </span>
                        <span className="block text-xs text-emerald-400 font-semibold mt-0.5">
                          ₹{subPricing.totalAmount}/month
                          {subPricing.hasGst && (
                            <span className="text-[11px] font-normal text-gray-400 ml-1">
                              (GST included)
                            </span>
                          )}
                        </span>
                      </div>
                      <span
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${
                          isCancelScheduled
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            : badge.classes
                        }`}
                      >
                        {isCancelScheduled ? 'Cancels at Cycle End' : badge.label}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs text-gray-300 pt-2 border-t border-white/10">
                      <div className="flex items-center gap-1.5">
                        <Calendar size={13} className="text-pink-400 shrink-0" />
                        <span>
                          {isCancelScheduled
                            ? `Access Until: ${formatDateDisplay(sub.scheduledCancelAt || sub.currentPeriodEnd || sub.paidThroughAt)}`
                            : status === 'CANCELLED'
                            ? `Cancelled: ${formatDateDisplay(sub.cancelledAt)}`
                            : `Next Billing: ${formatDateDisplay(sub.nextBillingAt || sub.currentPeriodEnd)}`}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <CreditCard size={13} className="text-orange-400 shrink-0" />
                        <span>Paid Cycles: {sub.paidCyclesCount || 0}</span>
                      </div>
                    </div>

                    {needsPaymentResolution && (
                      <a
                        href={sub.shortUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-2.5 px-4 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-200 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <ExternalLink size={14} />
                        Resolve Payment / Update AutoPay Method
                      </a>
                    )}

                    {sub.paymentHistory?.length > 0 && (
                      <div className="pt-2 border-t border-white/10">
                        <p className="text-[10px] uppercase tracking-wider font-bold text-gray-400 mb-1.5">
                          Payment History
                        </p>
                        <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                          {[...sub.paymentHistory].reverse().map((p, idx) => (
                            <div
                              key={p.razorpayPaymentId || idx}
                              className="flex items-center justify-between text-[11px] text-gray-300 font-mono"
                            >
                              <span>
                                ₹{Number(p.amount || 0).toFixed(2)} ({p.paymentType}) · {p.razorpayPaymentId || 'N/A'}
                              </span>
                              <span
                                className={
                                  p.status === 'CAPTURED'
                                    ? 'text-emerald-400'
                                    : p.status === 'FAILED'
                                    ? 'text-rose-400'
                                    : 'text-blue-400'
                                }
                              >
                                {p.status}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {status === 'CANCELLED' && (
                      <div className="text-xs text-gray-300 bg-white/[0.03] border border-white/10 rounded-lg p-2.5 space-y-1">
                        <p className="font-semibold text-white">Subscription Cancelled</p>
                        <p className="text-gray-400">
                          {sub.cancellationSummary?.autoPayBehavior ||
                            `AutoPay stopped immediately and no future ₹${subPricing.totalAmount}/month charges will occur.`}{' '}
                          Service access has ended.
                        </p>
                      </div>
                    )}

                    {isCancelScheduled && (
                      <div className="text-xs text-amber-300/90 bg-amber-500/10 border border-amber-500/20 rounded-lg p-2.5 space-y-1">
                        <p className="font-semibold text-amber-200">Cancellation Scheduled at Cycle End</p>
                        <p>
                          AutoPay stops before your next cycle and you will not be charged again. Service access remains active until{' '}
                          <strong>{formatDateDisplay(sub.scheduledCancelAt || sub.currentPeriodEnd || sub.paidThroughAt)}</strong>.
                        </p>
                      </div>
                    )}

                    {isCancellableStatus && (!isCancelScheduled || isConfirmingThis) && (
                      isConfirmingThis ? (
                        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 space-y-2.5">
                          <p className="text-xs text-gray-200 font-semibold">
                            Choose how you would like to cancel AutoPay:
                          </p>
                          <div className="space-y-2 text-xs">
                            {['ACTIVE', 'PENDING', 'PAUSED'].includes(status) && (
                              <label className="flex items-start gap-2 text-gray-200 cursor-pointer p-2 rounded-lg bg-black/25 border border-white/10">
                                <input
                                  type="radio"
                                  name={`cancel-mode-${sub.razorpaySubscriptionId}`}
                                  checked={!cancelImmediately}
                                  onChange={() => setCancelImmediately(false)}
                                  className="mt-0.5 text-pink-500 focus:ring-pink-500"
                                />
                                <span>
                                  <strong className="block text-white">Cancel at end of billing cycle</strong>
                                  <span className="text-[11px] text-gray-400">
                                    AutoPay stops before next renewal; access stays active until {formatDateDisplay(sub.currentPeriodEnd || sub.paidThroughAt)}.
                                  </span>
                                </span>
                              </label>
                            )}
                            <label className="flex items-start gap-2 text-gray-200 cursor-pointer p-2 rounded-lg bg-black/25 border border-white/10">
                              <input
                                type="radio"
                                name={`cancel-mode-${sub.razorpaySubscriptionId}`}
                                checked={cancelImmediately || !['ACTIVE', 'PENDING', 'PAUSED'].includes(status)}
                                onChange={() => setCancelImmediately(true)}
                                className="mt-0.5 text-pink-500 focus:ring-pink-500"
                              />
                              <span>
                                <strong className="block text-white">Cancel immediately</strong>
                                <span className="text-[11px] text-gray-400">
                                  AutoPay stops right away and Job Assistance access ends immediately.
                                </span>
                              </span>
                            </label>
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={cancellingId === sub.razorpaySubscriptionId}
                              onClick={() => handleCancelSubscription(sub.razorpaySubscriptionId)}
                              className="flex-1 py-2 px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                            >
                              {cancellingId === sub.razorpaySubscriptionId
                                ? 'Cancelling...'
                                : 'Confirm Cancellation'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmCancelId('')}
                              className="px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-gray-300 cursor-pointer"
                            >
                              Keep Plan
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmCancelId(sub.razorpaySubscriptionId);
                            setCancelImmediately(!['ACTIVE', 'PENDING', 'PAUSED'].includes(status));
                          }}
                          className="w-full py-2.5 px-4 rounded-xl bg-white/5 hover:bg-rose-500/15 border border-white/10 hover:border-rose-500/30 text-xs font-semibold text-gray-300 hover:text-rose-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Ban size={13} />
                          Cancel Subscription / Stop AutoPay
                        </button>
                      )
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
