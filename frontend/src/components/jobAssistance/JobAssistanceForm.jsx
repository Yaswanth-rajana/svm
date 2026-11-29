import React, { useState, useRef } from 'react';
import axios from 'axios';
import { 
  User, 
  Mail, 
  Phone, 
  Briefcase, 
  Clock, 
  MapPin, 
  Upload, 
  FileText, 
  X, 
  AlertCircle, 
  CheckCircle, 
  Loader2, 
  Sparkles,
  ShieldCheck,
  ChevronDown
} from 'lucide-react';

import Input from '../ui/Input';
import OtpVerification from '../ui/OtpVerification';
import JobAssistanceBenefitsModal from '../ui/JobAssistanceBenefitsModal';
import { normalizePhone } from '../../utils/phone';
import { getApiUrl } from '../../config/apiConfig';
import { trackJobAssistanceEvent } from '../../utils/metaPixel';
import { getAdAttribution } from '../../utils/adAttribution';

const EXPERIENCE_OPTIONS = [
  'Fresher (0 years)',
  '1–3 years',
  '3–5 years',
  '5+ years',
];

const WORKING_PROFILE_OPTIONS = [
  'Student / Fresh Graduate',
  'Working Professional (IT)',
  'Working Professional (Non-IT / Career Switcher)',
  'Actively Job Hunting',
  'Other',
];

const PREFERRED_ROLE_OPTIONS = [
  'Cloud Engineer',
  'DevOps Engineer',
  'Server Engineer',
  'Virtualization Engineer',
  'Storage Engineer',
  'Backup Engineer',
  'Other',
];

export default function JobAssistanceForm({ onSuccess }) {
  const isBypass = import.meta.env.VITE_DISABLE_OTP_VALIDATION === 'true';

  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    phone: '',
    workingProfile: '',
    experience: '',
    preferredRole: '',
    preferredLocation: '',
  });

  const [resumeFile, setResumeFile] = useState(null);
  const [resumeError, setResumeError] = useState('');
  const [isPhoneVerified, setIsPhoneVerified] = useState(false);
  const [verificationData, setVerificationData] = useState(null);
  const [verificationError, setVerificationError] = useState('');
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isBenefitsModalOpen, setIsBenefitsModalOpen] = useState(false);
  const [hasStartedForm, setHasStartedForm] = useState(false);

  const fileInputRef = useRef(null);

  // Trigger JobAssistanceFormStarted event once on first interaction
  const handleFirstInteraction = () => {
    if (!hasStartedForm) {
      setHasStartedForm(true);
      trackJobAssistanceEvent('JobAssistanceFormStarted');
    }
  };

  const handleInputChange = (field, value) => {
    handleFirstInteraction();
    setFormData((prev) => ({ ...prev, [field]: value }));
    setFormError('');
  };

  const handleOtpVerified = (vData) => {
    setIsPhoneVerified(true);
    setVerificationData(vData);
    setVerificationError('');
  };

  const handleResetVerification = () => {
    setIsPhoneVerified(false);
    setVerificationData(null);
  };

  const handleFileSelect = (e) => {
    handleFirstInteraction();
    const file = e.target.files?.[0];
    validateAndSetFile(file);
  };

  const handleFileDrop = (e) => {
    e.preventDefault();
    handleFirstInteraction();
    const file = e.dataTransfer.files?.[0];
    validateAndSetFile(file);
  };

  const validateAndSetFile = (file) => {
    setResumeError('');
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setResumeError('Please upload a valid PDF file.');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setResumeError('File size exceeds the 10MB limit. Please upload a smaller PDF.');
      return;
    }

    setResumeFile(file);
  };

  const removeFile = () => {
    setResumeFile(null);
    setResumeError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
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

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    setVerificationError('');
    setResumeError('');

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

    if (!isBypass && !isPhoneVerified) {
      setVerificationError('Please verify your mobile number with OTP before continuing.');
      return;
    }

    if (!formData.workingProfile) {
      setFormError('Please select your current working profile.');
      return;
    }

    if (!formData.experience) {
      setFormError('Please select your years of experience.');
      return;
    }

    if (!formData.preferredRole) {
      setFormError('Please select your preferred job role.');
      return;
    }

    if (!formData.preferredLocation.trim()) {
      setFormError('Please specify your preferred job location.');
      return;
    }

    if (!resumeFile) {
      setResumeError('Please upload your resume in PDF format.');
      return;
    }

    setIsSubmitting(true);
    trackJobAssistanceEvent('JobAssistanceRegistrationSubmitted', {
      role: formData.preferredRole,
      experience: formData.experience,
    });

    try {
      const API_URL = getApiUrl();
      const attribution = getAdAttribution();

      // Construct multipart form data
      const data = new FormData();
      data.append('fullName', formData.fullName.trim());
      data.append('email', formData.email.trim().toLowerCase());
      data.append('phone', normalizePhone(formData.phone));
      data.append('workingProfile', formData.workingProfile);
      data.append('experience', formData.experience);
      data.append('preferredRole', formData.preferredRole);
      data.append('preferredLocation', formData.preferredLocation.trim());
      data.append('resume', resumeFile);

      if (verificationData?.verificationToken) {
        data.append('verificationToken', verificationData.verificationToken);
      }

      if (attribution) {
        data.append('attribution', JSON.stringify(attribution));
      }

      // Step 1: Submit registration & create Razorpay order on backend
      const regResponse = await axios.post(`${API_URL}/api/job-assistance/register`, data, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      const regData = regResponse.data;
      if (!regData.success) {
        throw new Error(regData.message || 'Registration failed. Please try again.');
      }

      const { leadId, order, keyId } = regData;

      // Step 2: Load Razorpay Checkout SDK
      const sdkLoaded = await loadRazorpayScript();
      if (!sdkLoaded) {
        throw new Error('Razorpay SDK failed to load. Please check your internet connection.');
      }

      trackJobAssistanceEvent('JobAssistancePaymentInitiated', {
        leadId,
        orderId: order.id,
        amount: 299,
      });

      // Step 3: Launch Razorpay Checkout Modal (amount: exactly ₹299 = 29900 paise)
      const razorpayOptions = {
        key: keyId || import.meta.env.VITE_RAZORPAY_KEY_ID,
        amount: order.amount, // exactly 29900 paise
        currency: order.currency || 'INR',
        name: 'Smart Mate Ventures',
        description: 'Job Assistance Service – Month 1',
        order_id: order.id,
        prefill: {
          name: formData.fullName,
          email: formData.email,
          contact: normalizePhone(formData.phone),
        },
        theme: { color: '#ff2b85' },
        handler: async function (response) {
          try {
            // Step 4: Verify payment cryptographically on backend
            const verifyRes = await axios.post(`${API_URL}/api/job-assistance/verify-payment`, {
              leadId,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });

            if (verifyRes.data.success) {
              const verifiedLead = verifyRes.data.lead;

              // Fire Purchase event only on verified payment
              trackJobAssistanceEvent('Purchase', {
                value: 299,
                currency: 'INR',
                content_name: 'job-assistance',
                content_category: 'Career Services',
                order_id: response.razorpay_order_id,
                payment_id: response.razorpay_payment_id,
              });

              onSuccess && onSuccess(verifiedLead);
            } else {
              setFormError(verifyRes.data.message || 'Payment verification failed. Please contact support.');
            }
          } catch (verifyErr) {
            console.error('Payment verification failed:', verifyErr);
            setFormError(verifyErr.response?.data?.message || 'Payment verification failed. Please contact support.');
          } finally {
            setIsSubmitting(false);
          }
        },
        modal: {
          ondismiss: function () {
            setIsSubmitting(false);
            axios.post(`${API_URL}/api/job-assistance/fail-payment`, {
              leadId,
              razorpay_order_id: order.id,
              error_description: 'Checkout dismissed by user',
            }).catch(() => {});
          },
        },
      };

      const razorpayInstance = new window.Razorpay(razorpayOptions);

      razorpayInstance.on('payment.failed', function (failureResp) {
        setIsSubmitting(false);
        const errDesc = failureResp.error?.description || 'Payment failed';
        setFormError(`Payment failed: ${errDesc}`);
        axios.post(`${API_URL}/api/job-assistance/fail-payment`, {
          leadId,
          razorpay_order_id: failureResp.error?.metadata?.order_id,
          razorpay_payment_id: failureResp.error?.metadata?.payment_id,
          error_description: errDesc,
        }).catch(() => {});
      });

      razorpayInstance.open();
    } catch (err) {
      console.error('Registration/Checkout error:', err);
      setFormError(err.response?.data?.message || err.message || 'An error occurred during registration. Please try again.');
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5 text-left">
        {/* Full Name */}
        <div>
          <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider mb-1.5">
            Full Name <span className="text-pink-500">*</span>
          </label>
          <div className="relative">
            <Input
              type="text"
              name="fullName"
              placeholder="e.g. Rahul Sharma"
              value={formData.fullName}
              onChange={(e) => handleInputChange('fullName', e.target.value)}
              required
              className="pl-10"
            />
            <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
          </div>
        </div>

        {/* Email Address */}
        <div>
          <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider mb-1.5">
            Email Address <span className="text-pink-500">*</span>
          </label>
          <div className="relative">
            <Input
              type="email"
              name="email"
              placeholder="e.g. rahul@example.com"
              value={formData.email}
              onChange={(e) => handleInputChange('email', e.target.value)}
              required
              className="pl-10"
            />
            <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
          </div>
        </div>

        {/* Mobile Number & OTP Verification */}
        <div>
          <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider mb-1.5">
            Mobile Number (WhatsApp Preferred) <span className="text-pink-500">*</span>
          </label>
          <div className="relative">
            <Input
              type="tel"
              name="phone"
              placeholder="10-digit mobile number"
              value={formData.phone}
              onChange={(e) => handleInputChange('phone', e.target.value)}
              disabled={isPhoneVerified}
              required
              className="pl-10"
            />
            <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
          </div>

          <div className="mt-2.5">
            <OtpVerification
              phone={formData.phone}
              email={formData.email}
              fullName={formData.fullName}
              program="job-assistance"
              isVerified={isPhoneVerified}
              verifiedPhone={formData.phone}
              onVerified={handleOtpVerified}
              onReset={handleResetVerification}
            />
          </div>
          {verificationError && (
            <p className="text-xs text-rose-400 mt-1.5 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              {verificationError}
            </p>
          )}
        </div>

        {/* Two-Column Grid: Profile & Experience */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
          {/* Working Profile */}
          <div>
            <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider mb-1.5">
              Working Profile <span className="text-pink-500">*</span>
            </label>
            <div className="relative">
              <select
                value={formData.workingProfile}
                onChange={(e) => handleInputChange('workingProfile', e.target.value)}
                required
                className="w-full appearance-none py-3 pl-10 pr-8 bg-white/5 border border-white/10 text-white rounded-xl focus:outline-none focus:border-pink-500/50 transition-all text-xs sm:text-sm cursor-pointer"
              >
                <option value="" disabled className="bg-[#11161d] text-gray-500">Select Profile</option>
                {WORKING_PROFILE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt} className="bg-[#11161d] text-white">
                    {opt}
                  </option>
                ))}
              </select>
              <Briefcase className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
              <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
            </div>
          </div>

          {/* Experience */}
          <div>
            <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider mb-1.5">
              Total Experience <span className="text-pink-500">*</span>
            </label>
            <div className="relative">
              <select
                value={formData.experience}
                onChange={(e) => handleInputChange('experience', e.target.value)}
                required
                className="w-full appearance-none py-3 pl-10 pr-8 bg-white/5 border border-white/10 text-white rounded-xl focus:outline-none focus:border-pink-500/50 transition-all text-xs sm:text-sm cursor-pointer"
              >
                <option value="" disabled className="bg-[#11161d] text-gray-500">Select Experience</option>
                {EXPERIENCE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt} className="bg-[#11161d] text-white">
                    {opt}
                  </option>
                ))}
              </select>
              <Clock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
              <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
            </div>
          </div>
        </div>

        {/* Two-Column Grid: Preferred Role & Preferred Location */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
          {/* Preferred Role */}
          <div>
            <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider mb-1.5">
              Preferred Job Role <span className="text-pink-500">*</span>
            </label>
            <div className="relative">
              <select
                value={formData.preferredRole}
                onChange={(e) => handleInputChange('preferredRole', e.target.value)}
                required
                className="w-full appearance-none py-3 pl-10 pr-8 bg-white/5 border border-white/10 text-white rounded-xl focus:outline-none focus:border-pink-500/50 transition-all text-xs sm:text-sm cursor-pointer"
              >
                <option value="" disabled className="bg-[#11161d] text-gray-500">Select Preferred Role</option>
                {PREFERRED_ROLE_OPTIONS.map((role) => (
                  <option key={role} value={role} className="bg-[#11161d] text-white">
                    {role}
                  </option>
                ))}
              </select>
              <Briefcase className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-pink-400 pointer-events-none" />
              <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
            </div>
          </div>

          {/* Preferred Location */}
          <div>
            <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider mb-1.5">
              Preferred Job Location <span className="text-pink-500">*</span>
            </label>
            <div className="relative">
              <Input
                type="text"
                name="preferredLocation"
                placeholder="e.g. Bangalore, Remote, Pune"
                value={formData.preferredLocation}
                onChange={(e) => handleInputChange('preferredLocation', e.target.value)}
                required
                className="pl-10"
              />
              <MapPin className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-orange-400 pointer-events-none" />
            </div>
          </div>
        </div>

        {/* Resume Upload (PDF only, max 10MB) */}
        <div>
          <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider mb-1.5">
            Resume / CV (PDF, Max 10MB) <span className="text-pink-500">*</span>
          </label>

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleFileSelect}
            className="hidden"
            id="job-assistance-resume-upload"
          />

          {!resumeFile ? (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleFileDrop}
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-white/15 hover:border-pink-500/50 bg-white/[0.02] hover:bg-white/[0.04] rounded-xl p-5 text-center cursor-pointer transition-all group"
            >
              <Upload className="w-8 h-8 text-gray-400 group-hover:text-pink-400 mx-auto mb-2 transition-colors" />
              <p className="text-xs sm:text-sm font-semibold text-white">
                Click to browse or drag & drop your PDF resume
              </p>
              <p className="text-[11px] text-gray-500 mt-1">
                Supported format: PDF only (Up to 10MB)
              </p>
            </div>
          ) : (
            <div className="flex items-center justify-between p-3.5 bg-pink-500/10 border border-pink-500/30 rounded-xl">
              <div className="flex items-center gap-3 overflow-hidden">
                <FileText className="w-6 h-6 text-pink-400 shrink-0" />
                <div className="overflow-hidden text-left">
                  <p className="text-xs sm:text-sm font-medium text-white truncate max-w-[220px] sm:max-w-xs">
                    {resumeFile.name}
                  </p>
                  <p className="text-[11px] text-gray-400">
                    {(resumeFile.size / (1024 * 1024)).toFixed(2)} MB • PDF
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={removeFile}
                className="p-1 rounded-full bg-white/10 hover:bg-white/20 text-gray-400 hover:text-white transition-colors"
                title="Remove file"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {resumeError && (
            <p className="text-xs text-rose-400 mt-1.5 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              {resumeError}
            </p>
          )}
        </div>

        {/* Benefits Link Button (Replaces webinar benefits link) */}
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setIsBenefitsModalOpen(true)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-pink-400 hover:text-pink-300 transition-colors group cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-orange-400 group-hover:rotate-12 transition-transform" />
            <span>✨ Explore Job Assistance Benefits →</span>
          </button>
        </div>

        {/* Pricing Summary (Single option: ₹299/month, NO EMI, NO installments) */}
        <div className="p-4 rounded-xl bg-gradient-to-br from-pink-500/10 via-purple-500/5 to-orange-500/10 border border-pink-500/20 text-left">
          <div className="flex items-center justify-between mb-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">Pricing Plan</span>
              <p className="text-sm font-bold text-white">SMVEN Job Assistance – 1st Month</p>
            </div>
            <div className="text-right">
              <span className="text-2xl font-black text-transparent bg-clip-text bg-gradient-to-r from-pink-400 to-orange-400">
                ₹299
              </span>
              <span className="text-[11px] text-gray-400 block">/ first month</span>
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-gray-400 pt-2 border-t border-white/5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Covers your first month of tailored job matching. Cancel anytime.</span>
          </div>
        </div>

        {/* Error message */}
        {formError && (
          <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-400 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        {/* Submit / Pay CTA Button */}
        <button
          type="submit"
          disabled={isSubmitting || (!isBypass && !isPhoneVerified)}
          className={`w-full py-3.5 px-6 rounded-full font-bold text-sm uppercase tracking-wider transition-all duration-300 flex items-center justify-center gap-2 shadow-lg ${
            isSubmitting || (!isBypass && !isPhoneVerified)
              ? 'bg-gray-800 text-gray-500 cursor-not-allowed shadow-none'
              : 'bg-gradient-to-r from-pink-500 via-rose-500 to-orange-500 text-white hover:opacity-95 shadow-pink-500/25 hover:shadow-pink-500/40 hover:scale-[1.01]'
          }`}
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Processing Payment...</span>
            </>
          ) : !isPhoneVerified && !isBypass ? (
            <span>Verify Mobile Number to Pay ₹299</span>
          ) : (
            <span>Pay ₹299 & Register</span>
          )}
        </button>

        <p className="text-[11px] text-gray-500 text-center">
          🔒 Secure 256-bit encrypted payment via Razorpay. UPI, Cards & Netbanking supported.
        </p>
      </form>

      {/* Benefits Modal */}
      <JobAssistanceBenefitsModal
        isOpen={isBenefitsModalOpen}
        onClose={() => setIsBenefitsModalOpen(false)}
      />
    </>
  );
}
