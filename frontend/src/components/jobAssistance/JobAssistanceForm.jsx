import { useState, useRef, useEffect } from 'react';
import axios from 'axios';
import { 
  AlertCircle, 
} from 'lucide-react';

import Input from '../ui/Input';
import OtpVerification from '../ui/OtpVerification';
import JobAssistanceBenefitsModal from '../ui/JobAssistanceBenefitsModal';
import JobAssistanceManageModal from './JobAssistanceManageModal';
import { normalizePhone } from '../../utils/phone';
import { getApiUrl } from '../../config/apiConfig';
import { trackJobAssistanceEvent } from '../../utils/metaPixel';
import { getAdAttribution } from '../../utils/adAttribution';

const EXPERIENCE_OPTIONS = [
  'Fresher',
  '1–3 years',
  '3–5 years',
  '5+ years',
];

function ExperienceDropdown({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const dropdownRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Trigger Button matching Webinar ExperienceDropdown */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="w-full flex items-center justify-between py-3.5 px-4 bg-white/5 border border-white/10 text-white rounded-xl focus:outline-none focus:border-pink-500/50 transition-all text-sm"
      >
        <span className={value ? 'text-white' : 'text-gray-500'}>
          {value || 'Select experience'}
        </span>
        <svg
          className={`w-4 h-4 text-gray-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {/* Dropdown Options */}
      {open && (
        <div className="absolute z-50 w-full mt-1 bg-[#11161d] border border-white/10 rounded-xl overflow-hidden shadow-xl shadow-black/50 max-h-60 overflow-y-auto">
          {EXPERIENCE_OPTIONS.map((opt) => (
            <div
              key={opt}
              onClick={() => {
                onChange(opt);
                setOpen(false);
              }}
              className={`px-4 py-3 text-sm cursor-pointer transition-colors ${
                value === opt
                  ? 'bg-gradient-to-r from-pink-500/20 to-orange-500/20 text-white font-bold border-l-2 border-pink-500'
                  : 'text-gray-300 hover:bg-white/5 hover:text-white'
              }`}
            >
              {opt}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function JobAssistanceForm({ onSuccess, defaultManageOpen = false }) {
  const isBypass = import.meta.env.VITE_DISABLE_OTP_VALIDATION === 'true';

  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    phone: '',
    workingProfile: '',
    experience: '',
  });

  const [isContactVerified, setIsContactVerified] = useState(false);
  const [verificationData, setVerificationData] = useState(null);
  const [verificationError, setVerificationError] = useState('');
  const [formError, setFormError] = useState('');
  const [recurringConsentAccepted, setRecurringConsentAccepted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isBenefitsModalOpen, setIsBenefitsModalOpen] = useState(false);
  const [isManageModalOpen, setIsManageModalOpen] = useState(Boolean(defaultManageOpen));
  const [hasStartedForm, setHasStartedForm] = useState(false);
  const [hasPendingVerificationRetry, setHasPendingVerificationRetry] = useState(false);
  const checkoutActiveRef = useRef(false);
  const pendingVerificationRef = useRef(null);

  // Backward-compatibility alias
  const isPhoneVerified = isContactVerified;

  // Trigger JobAssistanceFormStarted event once on first interaction
  const handleFirstInteraction = () => {
    if (!hasStartedForm) {
      setHasStartedForm(true);
      trackJobAssistanceEvent('JobAssistanceFormStarted');
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    handleFirstInteraction();
    if (name === 'phone') {
      if (/[^0-9]/.test(value)) return;
      if (value.length > 10) return;
    }

    // Only reset verification if the specifically verified contact field changes
    if (isContactVerified && verificationData) {
      const verifiedTarget = verificationData.contact || verificationData.phone;
      if (verifiedTarget && verifiedTarget.includes('@')) {
        if (name === 'email' && value.trim().toLowerCase() !== verifiedTarget.trim().toLowerCase()) {
          setIsContactVerified(false);
          setVerificationData(null);
          setVerificationError('');
        }
      } else if (verifiedTarget) {
        if (name === 'phone' && normalizePhone(value) !== normalizePhone(verifiedTarget)) {
          setIsContactVerified(false);
          setVerificationData(null);
          setVerificationError('');
        }
      }
    }

    setFormData((prev) => ({ ...prev, [name]: value }));
    setFormError('');
    if (name === 'email' || name === 'phone') {
      pendingVerificationRef.current = null;
      setHasPendingVerificationRetry(false);
    }
  };

  const [isOtpExpired, setIsOtpExpired] = useState(false);

  useEffect(() => {
    if (!verificationData?.expiresAt) {
      return;
    }
    const msRemaining = new Date(verificationData.expiresAt).getTime() - Date.now();
    const delay = Math.max(0, msRemaining);
    const timer = window.setTimeout(() => {
      setIsOtpExpired(true);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [verificationData?.expiresAt]);

  const handleOtpVerified = (vData) => {
    setIsContactVerified(true);
    setVerificationData(vData);
    setVerificationError('');
    setIsOtpExpired(false);
  };

  const handleResetVerification = () => {
    setIsContactVerified(false);
    setVerificationData(null);
    setVerificationError('');
    setIsOtpExpired(false);
  };

  // Helper to dynamically load Razorpay checkout script
  const loadRazorpayScript = () => {
    return new Promise((resolve) => {
      if (typeof window !== 'undefined' && window.Razorpay) {
        resolve(true);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  };

  // Check if all fields and explicit AutoPay consent are valid for enabling CTA
  const isFormValid = Boolean(
    formData.fullName.trim() &&
    formData.email.trim() &&
    formData.email.includes('@') &&
    formData.phone &&
    formData.phone.length === 10 &&
    (isBypass || isPhoneVerified) &&
    formData.workingProfile.trim() &&
    formData.experience &&
    recurringConsentAccepted
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting || checkoutActiveRef.current) return;

    setFormError('');
    setVerificationError('');

    // Field Validations
    if (!formData.fullName.trim()) {
      setFormError('Please enter your full name.');
      return;
    }

    if (!formData.email.trim() || !formData.email.includes('@')) {
      setFormError('Please enter a valid email address.');
      return;
    }

    if (!formData.phone || formData.phone.length < 10) {
      setFormError('Please enter a valid 10-digit mobile number.');
      return;
    }

    if (!isBypass && !isContactVerified) {
      setVerificationError('Please verify your contact (mobile or email) with OTP before continuing.');
      return;
    }

    if (verificationData?.expiresAt && new Date(verificationData.expiresAt).getTime() < Date.now()) {
      setIsContactVerified(false);
      setVerificationData(null);
      setVerificationError('Your verification has expired. Please verify your contact again to continue.');
      return;
    }

    if (!formData.workingProfile.trim()) {
      setFormError('Please specify your current working profile.');
      return;
    }

    if (!formData.experience) {
      setFormError('Please select your years of experience.');
      return;
    }

    if (!recurringConsentAccepted) {
      setFormError('Please review and accept the ₹299/month AutoPay authorization consent before proceeding.');
      return;
    }

    setIsSubmitting(true);

    // Helper shared by Checkout handler & retry flow so transient network errors do NOT create a second subscription
    const executeVerificationRequest = async (verifyPayload) => {
      const API_URL = getApiUrl();
      const verifyRes = await axios.post(`${API_URL}/api/job-assistance/verify-payment`, verifyPayload);
      if (verifyRes.data.success) {
        pendingVerificationRef.current = null;
        setHasPendingVerificationRetry(false);
        const verifiedLead = verifyRes.data.lead;
        const accessToken = verifyRes.data.accessToken || '';

        trackJobAssistanceEvent('Purchase', {
          value: 299,
          currency: 'INR',
          content_name: 'job-assistance-subscription',
          content_category: 'Career Services',
          subscription_id: verifyPayload.razorpay_subscription_id,
          payment_id: verifyPayload.razorpay_payment_id,
        });

        onSuccess && onSuccess(verifiedLead, verificationData?.verificationToken || '', accessToken);
        return true;
      }
      throw new Error(verifyRes.data.message || 'Subscription verification failed. Please contact support.');
    };

    // If Checkout already succeeded and only verification failed due to transient network error, retry directly
    if (pendingVerificationRef.current) {
      try {
        await executeVerificationRequest(pendingVerificationRef.current);
      } catch (retryErr) {
        const status = retryErr?.response?.status;
        if (status && status >= 400 && status < 500) {
          pendingVerificationRef.current = null;
          setHasPendingVerificationRetry(false);
        }
        setFormError(
          retryErr.response?.data?.message ||
            retryErr.message ||
            'Verification retry failed. Please check your connection and try again.'
        );
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    trackJobAssistanceEvent('JobAssistanceRegistrationSubmitted', {
      experience: formData.experience,
      workingProfile: formData.workingProfile,
    });

    try {
      const API_URL = getApiUrl();
      const attribution = getAdAttribution();

      // Construct multipart form data
      const data = new FormData();
      data.append('fullName', formData.fullName.trim());
      data.append('email', formData.email.trim().toLowerCase());
      data.append('phone', normalizePhone(formData.phone));
      data.append('workingProfile', formData.workingProfile.trim());
      data.append('experience', formData.experience);
      data.append('recurringConsentAccepted', 'true');

      if (verificationData?.verificationToken) {
        data.append('verificationToken', verificationData.verificationToken);
      }

      if (attribution) {
        data.append('attribution', JSON.stringify(attribution));
      }

      // Step 1: Submit registration & create ₹299/month (including 18% GST) Razorpay Subscription on backend
      const regResponse = await axios.post(`${API_URL}/api/job-assistance/register`, data, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      const regData = regResponse.data;
      if (!regData.success || !regData.subscription?.id || !regData.keyId) {
        throw new Error(regData.message || 'Subscription setup failed. Please try again.');
      }

      const { leadId, subscription, keyId } = regData;

      // Step 2: Load Razorpay Checkout SDK
      const sdkLoaded = await loadRazorpayScript();
      if (!sdkLoaded) {
        throw new Error('Razorpay SDK failed to load. Please check your internet connection.');
      }

      trackJobAssistanceEvent('JobAssistancePaymentInitiated', {
        leadId,
        subscriptionId: subscription.id,
        amount: 299,
      });

      // Step 3: Launch Razorpay Subscription Checkout Modal (recurring ₹299/month AutoPay)
      const razorpayOptions = {
        key: keyId,
        subscription_id: subscription.id,
        name: 'Smart Mate Ventures',
        description: 'SMVEN Job Assistance – ₹299/month AutoPay (incl. 18% GST)',
        prefill: {
          name: formData.fullName,
          email: formData.email,
          contact: normalizePhone(formData.phone),
        },
        theme: { color: '#ff2b85' },
        handler: async function (response) {
          checkoutActiveRef.current = false;
          const verifyPayload = {
            leadId,
            razorpay_subscription_id: response.razorpay_subscription_id || subscription.id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
          };
          try {
            // Step 4: Cryptographically verify subscription authorization & fetch live status on backend
            await executeVerificationRequest(verifyPayload);
          } catch (verifyErr) {
            console.error('Subscription verification failed:', verifyErr);
            const status = verifyErr?.response?.status;
            // Preserve verification payload for direct retry if network or 5xx error occurred
            if (!status || status >= 500) {
              pendingVerificationRef.current = verifyPayload;
              setHasPendingVerificationRetry(true);
            }
            setFormError(
              verifyErr.response?.data?.message ||
                'Could not reach server to confirm subscription. Click "Retry Verification" below without paying again.'
            );
          } finally {
            setIsSubmitting(false);
          }
        },
        modal: {
          ondismiss: function () {
            checkoutActiveRef.current = false;
            setIsSubmitting(false);
            axios
              .post(`${API_URL}/api/job-assistance/fail-payment`, {
                leadId,
                razorpay_subscription_id: subscription.id,
                error_description: 'Subscription Checkout dismissed by user',
              })
              .catch(() => {});
          },
        },
      };

      const razorpayInstance = new window.Razorpay(razorpayOptions);

      razorpayInstance.on('payment.failed', function (failureResp) {
        checkoutActiveRef.current = false;
        setIsSubmitting(false);
        const errDesc = failureResp.error?.description || 'Subscription authorization failed';
        setFormError(`Authorization failed: ${errDesc}`);
        axios
          .post(`${API_URL}/api/job-assistance/fail-payment`, {
            leadId,
            razorpay_subscription_id: subscription.id,
            razorpay_payment_id: failureResp.error?.metadata?.payment_id,
            error_code: failureResp.error?.code,
            error_description: errDesc,
          })
          .catch(() => {});
      });

      checkoutActiveRef.current = true;
      razorpayInstance.open();
    } catch (err) {
      checkoutActiveRef.current = false;
      console.error('Registration/Subscription error:', err);
      setFormError(
        err.response?.data?.message || err.message || 'An error occurred during subscription setup. Please try again.'
      );
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-[480px]">
      <div
        className="bg-[#0b0f14] border border-white/10 rounded-3xl shadow-2xl overflow-visible relative"
        style={{ boxShadow: '0 30px 100px rgba(0,0,0,0.8)' }}
      >
        {/* Top Strip */}
        <div className="bg-gradient-to-r from-pink-600 to-orange-500 text-white text-center py-4 rounded-t-3xl">
          <p className="font-bold tracking-wide text-sm">
            Register for Job Assistance
          </p>
        </div>

        {/* Form Body matching Webinar Form */}
        <form onSubmit={handleSubmit} className="p-6 sm:p-8 space-y-5">
          {verificationError && (
            <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-300 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="font-semibold text-amber-200">{verificationError}</p>
                <p className="text-[11px] text-amber-300/80 mt-0.5">
                  Please verify OTP to continue with your payment.
                </p>
              </div>
            </div>
          )}

          {/* 1 & 2. Full Name and Email side by side */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="flex flex-col gap-2">
              <label className="text-xs font-bold text-gray-500 uppercase tracking-wider ml-1">
                Full Name
              </label>
              <Input
                placeholder="Elon Musk"
                name="fullName"
                value={formData.fullName}
                onChange={handleChange}
                required
                className="!py-3.5 !px-4 !bg-white/5 border-white/10 !text-white rounded-xl focus:!border-pink-500/50 transition-all text-sm"
              />
            </div>
            <div className="flex flex-col gap-2">
              <label className="text-xs font-bold text-gray-500 uppercase tracking-wider ml-1">
                Email
              </label>
              <Input
                type="email"
                placeholder="elon@spacex.com"
                name="email"
                value={formData.email}
                onChange={handleChange}
                required
                disabled={isPhoneVerified && !isBypass}
                className={`!py-3.5 !px-4 !bg-white/5 border-white/10 !text-white rounded-xl transition-all text-sm ${
                  isPhoneVerified && !isBypass ? 'opacity-50' : 'focus:!border-pink-500/50'
                }`}
              />
            </div>
          </div>

          {/* 3. Mobile Number full width */}
          <div className="flex flex-col gap-2">
            <label className="text-xs font-bold text-gray-500 uppercase tracking-wider ml-1">
              Phone Number
            </label>
            <Input
              type="tel"
              placeholder="6789123450"
              name="phone"
              value={formData.phone}
              onChange={handleChange}
              required
              maxLength={10}
              disabled={isPhoneVerified && !isBypass}
              className={`!py-3.5 !px-4 !bg-white/5 border-white/10 !text-white rounded-xl transition-all text-sm ${
                isPhoneVerified && !isBypass ? 'opacity-50' : 'focus:!border-pink-500/50'
              }`}
            />
          </div>

          {/* 4. OTP Verification directly below mobile number */}
          <div className="flex flex-col gap-2">
            <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest ml-1">
              Verification
            </label>
            <OtpVerification
              phone={formData.phone}
              email={formData.email}
              fullName={formData.fullName}
              program="job-assistance"
              isVerified={isContactVerified}
              verifiedPhone={verificationData?.phone || formData.phone}
              verifiedContact={verificationData?.contact}
              onVerified={handleOtpVerified}
              onReset={handleResetVerification}
              isExpired={Boolean(
                isOtpExpired ||
                (verificationError && verificationError.toLowerCase().includes('expired'))
              )}
            />
          </div>

          {/* 5. Working Profile full width */}
          <div className="flex flex-col gap-2">
            <label className="text-xs font-bold text-gray-500 uppercase tracking-wider ml-1">
              Working Profile
            </label>
            <Input
              placeholder="e.g. Software Engineer, Student, etc."
              name="workingProfile"
              value={formData.workingProfile}
              onChange={handleChange}
              required
              className="!py-3.5 !px-4 !bg-white/5 border-white/10 !text-white rounded-xl focus:!border-pink-500/50 transition-all text-sm"
            />
          </div>

          {/* 6. Total Experience full width */}
          <div className="flex flex-col gap-2">
            <label className="text-xs font-bold text-gray-500 uppercase tracking-wider ml-1">
              Years of Experience
            </label>
            <ExperienceDropdown
              value={formData.experience}
              onChange={(val) => setFormData((prev) => ({ ...prev, experience: val }))}
            />
          </div>

          {/* Benefits Link: ✨ Explore Job Assistance Benefits → */}
          <div className="flex justify-center w-full pt-1 pb-1">
            <button
              type="button"
              onClick={() => setIsBenefitsModalOpen(true)}
              className="group inline-flex items-center gap-1.5 text-sm sm:text-base font-semibold cursor-pointer select-none bg-transparent border-0 p-0 outline-none"
            >
              <span className="flex items-center gap-1 transition-all duration-300 group-hover:brightness-110">
                <span className="inline-block origin-center">✨</span>
                <span className="bg-gradient-to-r from-pink-400 to-orange-400 bg-clip-text text-transparent font-bold">
                  Explore Job Assistance Benefits
                </span>
                <span className="text-orange-400 text-xs">→</span>
              </span>
            </button>
          </div>

          {/* Explicit Recurring AutoPay Pricing Breakdown & Consent (unchecked by default) */}
          <div className="p-3.5 sm:p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-3">
            <div className="space-y-1.5 text-xs sm:text-sm">
              <div className="flex items-center justify-between gap-2 text-gray-300">
                <span>Subscription fee</span>
                <span className="font-semibold text-white">₹299/month</span>
              </div>
              <div className="flex items-center justify-between gap-2 text-gray-300">
                <span>Tax</span>
                <span className="font-semibold text-emerald-300">GST included</span>
              </div>
              <div className="pt-2 border-t border-white/10 flex items-baseline justify-between gap-2">
                <span className="font-bold text-white">Total monthly payment</span>
                <span className="text-sm sm:text-base font-extrabold text-pink-300">
                  ₹299/month
                </span>
              </div>
            </div>

            <div className="pt-2.5 border-t border-white/10">
              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={recurringConsentAccepted}
                  onChange={(e) => {
                    setRecurringConsentAccepted(e.target.checked);
                    setFormError('');
                  }}
                  className="h-4 w-4 rounded border-white/25 bg-white/5 text-pink-500 focus:ring-pink-500 shrink-0 cursor-pointer"
                />
                <span className="text-[11px] sm:text-xs text-gray-300 leading-relaxed break-words">
                  I authorize recurring AutoPay of ₹299/month (including 18% GST) until I cancel. Payments will be charged automatically every month.
                </span>
              </label>
            </div>
          </div>

          {/* Error Message */}
          {formError && (
            <div className="p-3.5 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-400 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Submit / Pay CTA Button matching Webinar Form Button */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={!isFormValid || isSubmitting}
              className={`w-full bg-gradient-to-r from-pink-500 to-orange-500 text-white py-4 rounded-xl shadow-xl shadow-orange-500/20 hover:scale-[1.02] active:scale-[0.98] transition-all font-extrabold text-lg tracking-wide ${
                !isFormValid || isSubmitting ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
              }`}
            >
              {isSubmitting
                ? hasPendingVerificationRetry
                  ? 'Retrying Verification...'
                  : 'Opening AutoPay Checkout...'
                : hasPendingVerificationRetry
                ? 'Retry Verification (Already Authorized)'
                : 'Authorize ₹299/month & Subscribe'}
            </button>
            <p className="text-center text-xs font-semibold text-gray-400 mt-3 flex items-center justify-center gap-1.5">
              <span>🔒 ₹299/month (GST included) · Recurring monthly AutoPay · Cancel anytime</span>
            </p>
            <div className="text-center mt-2">
              <button
                type="button"
                onClick={() => setIsManageModalOpen(true)}
                className="text-xs font-semibold text-pink-300/90 hover:text-pink-300 underline underline-offset-4 transition-colors cursor-pointer bg-transparent border-0"
              >
                Already subscribed? Manage / Cancel AutoPay
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Benefits Modal */}
      <JobAssistanceBenefitsModal
        isOpen={isBenefitsModalOpen}
        onClose={() => setIsBenefitsModalOpen(false)}
      />

      {/* Manage / Cancel Subscription Modal */}
      <JobAssistanceManageModal
        isOpen={isManageModalOpen}
        onClose={() => setIsManageModalOpen(false)}
      />
    </div>
  );
}
