import fs from "fs";
import path from "path";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import multer from "multer";
import { fileURLToPath } from "url";

import JobAssistanceLead from "../models/JobAssistanceLead.js";
import JobAssistanceRegistrationLock from "../models/JobAssistanceRegistrationLock.js";
import OTP from "../models/OTP.js";
import { normalizePhone } from "../utils/phone.js";
import { maskEmail } from "../utils/logger.js";
import { uploadFileToR2, isR2Configured } from "../services/r2Service.js";
import {
  sendJobAssistanceConfirmationEmail,
  sendJobAssistanceCancelledEmail,
  sendJobAssistanceAdminEmail,
  sendJobAssistanceManageOtpEmail,
} from "../services/emailService.js";
import {
  JOB_ASSISTANCE_BASE_PRICE_INR,
  JOB_ASSISTANCE_GST_RATE,
  JOB_ASSISTANCE_GST_INR,
  JOB_ASSISTANCE_PRICE_INR,
  JOB_ASSISTANCE_PRICE_PAISE,
  JOB_ASSISTANCE_PLAN_PERIOD,
  JOB_ASSISTANCE_PLAN_INTERVAL,
  resolveLeadPricingBreakdown,
  getJwtSecret,
  getConfiguredPlanId,
  getSubscriptionTotalCount,
  getRazorpayClient,
  setSharedRazorpayClientForTesting,
  generateReceiptNumber,
  verifySubscriptionCheckoutSignature,
  applyRazorpaySubscriptionFields,
  upsertPaymentHistoryEntry,
  retryOnVersionConflict,
  formatLeadResponse,
  formatManageLeadResponse,
  computeCancellationSummary,
  unixToDate,
} from "../services/jobAssistanceSubscriptionService.js";
import { deliverTrackedLeadNotification } from "../services/jobAssistanceNotificationService.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadsDir = path.resolve(__dirname, "../../uploads/resumes");

// Optional test override for Razorpay client in isolated automated tests
let testRazorpayClientOverride = null;
export function setRazorpayClientForTesting(mockClient) {
  testRazorpayClientOverride = mockClient || null;
  setSharedRazorpayClientForTesting(mockClient || null);
}

const MANAGE_OTP_TTL_MS = 5 * 60 * 1000;
const MANAGE_OTP_COOLDOWN_MS = 30 * 1000;
const MANAGE_OTP_MAX_ATTEMPTS = 5;
const MANAGE_TOKEN_EXPIRY = "15m";
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeManageEmail(rawEmail) {
  return String(rawEmail || "").trim().toLowerCase();
}

function resolveRazorpayGateway() {
  if (testRazorpayClientOverride) {
    return {
      client: testRazorpayClientOverride,
      keyId: (process.env.RAZORPAY_KEY_ID || "rzp_test_mock").trim(),
      keySecret: (process.env.RAZORPAY_KEY_SECRET || "mock_secret").trim(),
    };
  }
  return getRazorpayClient();
}

// Ensure local upload fallback directory exists
if (!fs.existsSync(uploadsDir)) {
  try {
    fs.mkdirSync(uploadsDir, { recursive: true });
  } catch (err) {
    console.warn("⚠️ Could not create local uploads/resumes directory:", err.message);
  }
}

// Multer in-memory storage for PDF uploads (max 10MB)
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB max
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === "application/pdf" || file.originalname.toLowerCase().endsWith(".pdf")) {
      cb(null, true);
    } else {
      cb(new Error("Only PDF resume files are accepted."));
    }
  },
});

export const resumeUploadMiddleware = upload.single("resume");

/**
 * Validates whether buffer begins with PDF magic bytes (%PDF-).
 */
export function validatePdfSignature(buffer) {
  if (!buffer || buffer.length < 4) return false;
  const pdfHeader = Buffer.from("%PDF-");
  const searchBuffer = buffer.subarray(0, Math.min(buffer.length, 1024));
  return searchBuffer.includes(pdfHeader);
}

/**
 * Verifies a backend-issued OTP JWT token strictly against phone vs email channels.
 * Email OTP tokens NEVER match phone numbers (even if the email contains 10 digits).
 */
export async function verifyOtpTokenForContacts(verificationToken, { phone, email } = {}) {
  if (!verificationToken) {
    return { valid: false, verifiedContact: null };
  }

  let jwtSecret;
  try {
    jwtSecret = getJwtSecret();
  } catch {
    return { valid: false, verifiedContact: null };
  }

  const normalizedPhoneNum = phone ? normalizePhone(phone) : null;
  const normalizedEmail = email ? email.trim().toLowerCase() : null;

  try {
    const decoded = jwt.verify(verificationToken, jwtSecret);
    if (decoded.purpose && decoded.purpose !== "otp_verification") {
      return { valid: false, verifiedContact: null };
    }

    const decodedContact = String(decoded.contact || "").trim();
    if (!decodedContact) {
      return { valid: false, verifiedContact: null };
    }

    const isDecodedEmail = decodedContact.includes("@");
    const decodedEmail = decodedContact.toLowerCase();
    const decodedDigits = decodedContact.replace(/\D/g, "");

    if (normalizedPhoneNum || normalizedEmail) {
      const targetDigits = normalizedPhoneNum ? normalizedPhoneNum.replace(/\D/g, "") : "";
      const emailMatch = Boolean(isDecodedEmail && normalizedEmail && decodedEmail === normalizedEmail);
      const phoneMatch = Boolean(
        !isDecodedEmail &&
          targetDigits.length >= 10 &&
          decodedDigits.length >= 10 &&
          decodedDigits.slice(-10) === targetDigits.slice(-10)
      );

      if (!phoneMatch && !emailMatch) {
        return { valid: false, verifiedContact: null };
      }
    }

    return {
      valid: true,
      verifiedContact: isDecodedEmail ? decodedEmail : normalizePhone(decodedContact),
    };
  } catch {
    // Fallback: check OTP record in database directly when phone/email supplied
    const contacts = [normalizedPhoneNum, normalizedEmail].filter(Boolean);
    if (contacts.length === 0) {
      return { valid: false, verifiedContact: null };
    }
    const otpRecord = await OTP.findOne({
      contact: { $in: contacts },
      isVerified: true,
      verificationToken,
    });
    if (!otpRecord) {
      return { valid: false, verifiedContact: null };
    }
    return { valid: true, verifiedContact: otpRecord.contact };
  }
}

/**
 * Issues a short-lived signed session token bound to a specific leadId & subscriptionId.
 */
export function signJobAssistanceSessionToken(lead) {
  const jwtSecret = getJwtSecret();
  return jwt.sign(
    {
      leadId: lead._id.toString(),
      subscriptionId: lead.razorpaySubscriptionId || undefined,
      purpose: "job_assistance_session",
    },
    jwtSecret,
    { expiresIn: "2h" }
  );
}

/**
 * Verifies authorization to inspect a specific JobAssistanceLead via either:
 * 1) Short-lived `job_assistance_session` JWT matching `lead._id`, OR
 * 2) Verified OTP JWT matching the lead's email or phone.
 */
async function authorizeLeadAccess(req, lead) {
  const authHeader = String(req.headers.authorization || "");
  const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const sessionToken = String(req.headers["x-access-token"] || bearerToken || "").trim();
  const otpToken = String(req.headers["x-verification-token"] || bearerToken || "").trim();

  if (sessionToken) {
    try {
      const decoded = jwt.verify(sessionToken, getJwtSecret());
      if (
        decoded.purpose === "job_assistance_session" &&
        String(decoded.leadId) === lead._id.toString()
      ) {
        return true;
      }
    } catch {
      // Fall through to OTP token check
    }
  }

  if (otpToken) {
    const tokenCheck = await verifyOtpTokenForContacts(otpToken, {
      phone: lead.phone,
      email: lead.email,
    });
    if (tokenCheck.valid) {
      return true;
    }
  }

  return false;
}

async function acquireRegistrationLocks({ email, phone }) {
  const ownerToken = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 30 * 1000); // 30s lock during registration + RZP subscription creation
  const lockKeys = [`ja_email:${email}`, `ja_phone:${phone}`];

  const createdKeys = [];
  try {
    for (const lockKey of lockKeys) {
      await JobAssistanceRegistrationLock.create({ lockKey, ownerToken, expiresAt });
      createdKeys.push(lockKey);
    }
    return { acquired: true, ownerToken, lockKeys: createdKeys };
  } catch (err) {
    // Cleanup any partial lock created before conflict
    if (createdKeys.length > 0) {
      await JobAssistanceRegistrationLock.deleteMany({
        lockKey: { $in: createdKeys },
        ownerToken,
      }).catch(() => {});
    }
    if (err?.code === 11000) {
      return { acquired: false };
    }
    throw err;
  }
}

async function releaseRegistrationLocks(lockHandle) {
  if (!lockHandle?.acquired || !lockHandle.lockKeys?.length) return;
  await JobAssistanceRegistrationLock.deleteMany({
    lockKey: { $in: lockHandle.lockKeys },
    ownerToken: lockHandle.ownerToken,
  }).catch(() => {});
}

/**
 * @desc    Submit Job Assistance Registration & Create ₹299/month (incl. 18% GST) Razorpay Subscription
 * @route   POST /api/job-assistance/register
 * @access  Public
 */
export const registerJobAssistance = async (req, res) => {
  let lockHandle = null;

  try {
    const {
      fullName,
      email,
      phone,
      workingProfile,
      experience,
      preferredRole,
      preferredLocation,
      verificationToken,
      attribution,
      recurringConsentAccepted,
    } = req.body;

    // 1. Validate required fields & explicit AutoPay consent
    if (!fullName || typeof fullName !== "string" || fullName.trim().length < 2) {
      return res.status(400).json({ success: false, message: "Please provide a valid full name." });
    }

    if (!email || typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return res.status(400).json({ success: false, message: "Please provide a valid email address." });
    }

    const normalizedPhoneNum = normalizePhone(phone);
    if (!normalizedPhoneNum || normalizedPhoneNum.replace(/\D/g, "").length < 10) {
      return res.status(400).json({ success: false, message: "Please provide a valid 10-digit mobile number." });
    }

    if (!workingProfile || typeof workingProfile !== "string" || !workingProfile.trim()) {
      return res.status(400).json({ success: false, message: "Please select your working profile." });
    }

    if (!experience || typeof experience !== "string" || !experience.trim()) {
      return res.status(400).json({ success: false, message: "Please select your years of experience." });
    }

    const consentConfirmed =
      recurringConsentAccepted === true || recurringConsentAccepted === "true";
    if (!consentConfirmed) {
      return res.status(400).json({
        success: false,
        message: "Please authorize monthly recurring AutoPay consent before continuing.",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedRole =
      preferredRole && typeof preferredRole === "string" && preferredRole.trim()
        ? preferredRole.trim()
        : "General / Not Specified";
    const normalizedLocation =
      preferredLocation && typeof preferredLocation === "string" && preferredLocation.trim()
        ? preferredLocation.trim()
        : "Not Specified";

    // 2. Validate OTP verification strictly on backend (supports mobile or email without cross-channel spoofing)
    let isOtpVerifiedByBackend = false;
    const isBypass = process.env.DISABLE_OTP_VALIDATION === "true";

    if (isBypass) {
      isOtpVerifiedByBackend = true;
    } else {
      if (!verificationToken) {
        return res.status(400).json({
          success: false,
          message: "Contact verification is required before registering.",
        });
      }

      const tokenCheck = await verifyOtpTokenForContacts(verificationToken, {
        phone: normalizedPhoneNum,
        email: normalizedEmail,
      });

      if (!tokenCheck.valid) {
        return res.status(400).json({
          success: false,
          message: "Contact verification has expired or is invalid. Please verify your contact details again.",
        });
      }

      isOtpVerifiedByBackend = true;
    }

    // 3. Validate Razorpay Subscription configuration before locking/saving
    const configuredPlanId = getConfiguredPlanId();
    const { client: razorpay, keyId } = resolveRazorpayGateway();

    if (!keyId || !razorpay || !configuredPlanId) {
      console.error("❌ Razorpay Subscription configuration missing (KEY_ID/KEY_SECRET/PLAN_ID)");
      return res.status(500).json({
        success: false,
        message: "Subscription payment configuration is incomplete. Please contact support.",
      });
    }

    // 4. Optional Resume signature check before acquiring lock
    if (req.file && req.file.buffer && !validatePdfSignature(req.file.buffer)) {
      return res.status(400).json({
        success: false,
        message: "Uploaded file is not a valid PDF document.",
      });
    }

    // 5. Acquire database-backed concurrency lock to prevent parallel duplicate subscription creation
    lockHandle = await acquireRegistrationLocks({
      email: normalizedEmail,
      phone: normalizedPhoneNum,
    });

    if (!lockHandle.acquired) {
      return res.status(409).json({
        success: false,
        code: "REGISTRATION_IN_PROGRESS",
        message: "A subscription setup request is already in progress for your contact details. Please wait a few seconds.",
      });
    }

    // 6. Guard against duplicate active/authenticated subscriptions
    const existingActiveSub = await JobAssistanceLead.findOne({
      $or: [{ email: normalizedEmail }, { phone: normalizedPhoneNum }],
      paymentPlan: "MONTHLY_AUTOPAY",
      subscriptionStatus: { $in: ["AUTHENTICATED", "ACTIVE"] },
    });

    if (existingActiveSub) {
      return res.status(409).json({
        success: false,
        code: "ACTIVE_SUBSCRIPTION_EXISTS",
        message:
          "You already have an active ₹299/month Job Assistance subscription. Use 'Manage Subscription' to view or cancel it.",
      });
    }

    // Supersede any abandoned unauthenticated CREATED leads for this customer so retry stays clean
    await JobAssistanceLead.updateMany(
      {
        $or: [{ email: normalizedEmail }, { phone: normalizedPhoneNum }],
        paymentPlan: "MONTHLY_AUTOPAY",
        subscriptionStatus: "CREATED",
        paymentStatus: { $ne: "PAID" },
      },
      {
        $set: {
          subscriptionStatus: "EXPIRED",
          failureReason: "Superseded by newer subscription attempt",
        },
      }
    );

    // 7. Store optional Resume file
    let resumeData = undefined;
    if (req.file && req.file.buffer) {
      const safeExt = ".pdf";
      const uniqueKey = `resumes/job-assistance/${Date.now()}-${crypto.randomBytes(4).toString("hex")}${safeExt}`;
      let resumeUrl = "";

      try {
        if (isR2Configured()) {
          await uploadFileToR2({
            key: uniqueKey,
            buffer: req.file.buffer,
            contentType: "application/pdf",
          });
          resumeUrl = `${process.env.R2_ENDPOINT}/${process.env.R2_BUCKET_NAME}/${uniqueKey}`;
        } else {
          const localPath = path.join(uploadsDir, `${Date.now()}-${crypto.randomBytes(4).toString("hex")}${safeExt}`);
          fs.writeFileSync(localPath, req.file.buffer);
          resumeUrl = `/uploads/resumes/${path.basename(localPath)}`;
        }
      } catch (uploadError) {
        console.warn("⚠️ R2 upload failed, saving to local fallback:", uploadError.message);
        const localPath = path.join(uploadsDir, `${Date.now()}-${crypto.randomBytes(4).toString("hex")}${safeExt}`);
        fs.writeFileSync(localPath, req.file.buffer);
        resumeUrl = `/uploads/resumes/${path.basename(localPath)}`;
      }

      resumeData = {
        originalName: req.file.originalname,
        storedKey: uniqueKey,
        fileUrl: resumeUrl,
        fileSize: req.file.size,
        mimeType: "application/pdf",
        uploadedAt: new Date(),
      };
    }

    // 8. Parse Attribution
    let parsedAttribution = undefined;
    if (attribution) {
      try {
        parsedAttribution = typeof attribution === "string" ? JSON.parse(attribution) : attribution;
      } catch {
        // ignore JSON parse error
      }
    }

    // 9. Create JobAssistanceLead document in PENDING/CREATED state
    const lead = new JobAssistanceLead({
      name: fullName.trim(),
      email: normalizedEmail,
      phone: normalizedPhoneNum,
      workingProfile: workingProfile.trim(),
      experience: experience.trim(),
      preferredRole: normalizedRole,
      preferredLocation: normalizedLocation,
      resume: resumeData || undefined,
      baseAmount: JOB_ASSISTANCE_BASE_PRICE_INR,
      gstRate: JOB_ASSISTANCE_GST_RATE,
      gstAmount: JOB_ASSISTANCE_GST_INR,
      amount: JOB_ASSISTANCE_PRICE_INR,
      amountPaise: JOB_ASSISTANCE_PRICE_PAISE,
      currency: "INR",
      paymentPlan: "MONTHLY_AUTOPAY",
      paymentStatus: "PENDING",
      subscriptionStatus: "CREATED",
      razorpayPlanId: configuredPlanId,
      recurringConsentAccepted: true,
      recurringConsentAcceptedAt: new Date(),
      isVerified: isOtpVerifiedByBackend,
      verificationToken: verificationToken || undefined,
      attribution: parsedAttribution,
    });

    await lead.save();

    // 10. Create Razorpay Subscription using server-enforced Plan ID & total_count
    const totalCount = getSubscriptionTotalCount();
    let subscription;
    try {
      subscription = await razorpay.subscriptions.create({
        plan_id: configuredPlanId,
        total_count: totalCount,
        quantity: 1,
        customer_notify: 1,
        notes: {
          leadId: lead._id.toString(),
          service: "job-assistance",
          preferredRole: lead.preferredRole,
          baseAmountInr: String(JOB_ASSISTANCE_BASE_PRICE_INR),
          gstAmountInr: String(JOB_ASSISTANCE_GST_INR),
          amountPaise: String(JOB_ASSISTANCE_PRICE_PAISE),
        },
      });
    } catch (rzpErr) {
      const rzpDescription =
        rzpErr?.error?.description || rzpErr?.message || "Failed to initialize Razorpay subscription";
      const rzpCode = rzpErr?.error?.code || rzpErr?.statusCode || "RAZORPAY_ERROR";
      const keyMode = keyId.startsWith("rzp_live_") ? "LIVE" : "TEST";
      const isPlanLookupError =
        rzpErr?.error?.code === "BAD_REQUEST_ERROR" &&
        /invalid or could not be found|plan/i.test(rzpDescription);

      lead.subscriptionStatus = "FAILED";
      lead.paymentStatus = "FAILED";
      lead.failureReason = rzpDescription;
      await lead.save();

      console.error(
        `❌ Razorpay subscription creation failed [${keyMode} mode, code=${rzpCode}, status=${rzpErr?.statusCode || 502}, plan=${configuredPlanId}]: ${rzpDescription}`
      );
      if (isPlanLookupError) {
        console.error(
          `💡 Action required: Configured RAZORPAY_JOB_ASSISTANCE_PLAN_ID (${configuredPlanId}) does not exist in Razorpay ${keyMode} mode. Run "npm run setup:job-assistance-plan" and update backend/.env.`
        );
      }

      return res.status(502).json({
        success: false,
        message: isPlanLookupError
          ? "Subscription plan configuration is unavailable for the active payment mode. Please contact support."
          : rzpDescription || "Unable to initialize Razorpay subscription. Please try again.",
      });
    }

    lead.razorpaySubscriptionId = subscription.id;
    applyRazorpaySubscriptionFields(lead, subscription);
    await lead.save();

    console.log(
      `📦 [Job Assistance] Created Razorpay Subscription ${subscription.id} (Plan: ${configuredPlanId}, cycles: ${totalCount}) for lead ${lead._id}`
    );

    return res.status(201).json({
      success: true,
      leadId: lead._id,
      subscription: {
        id: subscription.id,
        planId: configuredPlanId,
        baseAmount: JOB_ASSISTANCE_BASE_PRICE_INR,
        gstRate: JOB_ASSISTANCE_GST_RATE,
        gstAmount: JOB_ASSISTANCE_GST_INR,
        totalAmount: JOB_ASSISTANCE_PRICE_INR,
        amount: JOB_ASSISTANCE_PRICE_PAISE,
        currency: "INR",
        period: JOB_ASSISTANCE_PLAN_PERIOD,
        interval: JOB_ASSISTANCE_PLAN_INTERVAL,
        status: subscription.status || "created",
      },
      keyId,
    });
  } catch (error) {
    console.error("❌ Error in registerJobAssistance:", error?.error?.description || error.message);
    return res.status(500).json({
      success: false,
      message: error?.error?.description || error.message || "Failed to process Job Assistance registration.",
    });
  } finally {
    await releaseRegistrationLocks(lockHandle);
  }
};

/**
 * @desc    Verify Razorpay Subscription Checkout Authorization / First Payment
 * @route   POST /api/job-assistance/verify-payment
 * @access  Public
 */
export const verifyJobAssistancePayment = async (req, res) => {
  try {
    const {
      leadId,
      razorpay_subscription_id,
      razorpay_payment_id,
      razorpay_signature,
    } = req.body;

    if (!leadId || !razorpay_subscription_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({
        success: false,
        message: "Missing required subscription verification parameters.",
      });
    }

    const initialLead = await JobAssistanceLead.findById(leadId);
    if (!initialLead) {
      return res.status(404).json({
        success: false,
        message: "Job Assistance registration record not found.",
      });
    }

    if (initialLead.razorpaySubscriptionId !== razorpay_subscription_id) {
      return res.status(400).json({
        success: false,
        message: "Subscription ID does not match registration record.",
      });
    }

    if (
      initialLead.razorpayPaymentId === razorpay_payment_id &&
      initialLead.subscriptionStatus === "ACTIVE" &&
      initialLead.paymentStatus === "PAID"
    ) {
      return res.status(200).json({
        success: true,
        alreadyProcessed: true,
        message: "Subscription payment already verified.",
        accessToken: signJobAssistanceSessionToken(initialLead),
        lead: formatLeadResponse(initialLead),
      });
    }

    const { client: razorpay, keySecret } = resolveRazorpayGateway();
    if (!razorpay || !keySecret) {
      return res.status(500).json({
        success: false,
        message: "Payment gateway configuration missing.",
      });
    }

    // 🛡️ Cryptographic HMAC-SHA256 verification: `${razorpay_payment_id}|${razorpay_subscription_id}`
    const isValidSig = verifySubscriptionCheckoutSignature({
      paymentId: razorpay_payment_id,
      subscriptionId: razorpay_subscription_id,
      signature: razorpay_signature,
      keySecret,
    });

    if (!isValidSig) {
      console.error(`❌ [Job Assistance] Subscription signature mismatch for lead ${initialLead._id}`);
      return res.status(400).json({
        success: false,
        message: "Invalid subscription payment signature verification failed.",
      });
    }

    // Fetch authoritative subscription & payment details from Razorpay API before database write
    const [rzpSub, rzpPayment] = await Promise.all([
      razorpay.subscriptions.fetch(razorpay_subscription_id),
      razorpay.payments.fetch(razorpay_payment_id),
    ]);

    const expectedPlanId = initialLead.razorpayPlanId || getConfiguredPlanId();
    if (expectedPlanId && rzpSub?.plan_id && rzpSub.plan_id !== expectedPlanId) {
      return res.status(400).json({
        success: false,
        message: "Subscription plan mismatch detected.",
      });
    }

    if (rzpSub?.notes?.leadId && String(rzpSub.notes.leadId) !== initialLead._id.toString()) {
      return res.status(400).json({
        success: false,
        message: "Subscription ownership reference mismatch.",
      });
    }

    const validPaymentStatuses = ["authorized", "captured"];
    if (!rzpPayment || !validPaymentStatuses.includes(rzpPayment.status)) {
      return res.status(400).json({
        success: false,
        message: `Payment is not authorized or captured (status: ${rzpPayment?.status || "unknown"}).`,
      });
    }

    if (rzpPayment.currency && rzpPayment.currency !== "INR") {
      return res.status(400).json({
        success: false,
        message: "Invalid payment currency.",
      });
    }

    const paymentAmountPaise = Number(rzpPayment.amount || 0);
    if (paymentAmountPaise <= 0 || paymentAmountPaise > JOB_ASSISTANCE_PRICE_PAISE) {
      return res.status(400).json({
        success: false,
        message: "Unexpected subscription payment amount.",
      });
    }

    const isCaptured = rzpPayment.status === "captured";
    const isFullRecurringAmount = paymentAmountPaise === JOB_ASSISTANCE_PRICE_PAISE;
    const isRzpSubActive = rzpSub?.status === "active";
    const isFullInitialChargePaid = isCaptured && isFullRecurringAmount;

    // Optimistic-concurrency retry loop prevents lost updates with concurrent webhook deliveries
    const savedLead = await retryOnVersionConflict(async () => {
      const lead = await JobAssistanceLead.findById(leadId);
      if (!lead) throw new Error("Job Assistance registration record not found.");

      const now = new Date();
      applyRazorpaySubscriptionFields(lead, rzpSub, {
        allowRecovery: isFullInitialChargePaid && isRzpSubActive,
        advancePaidThrough: isFullInitialChargePaid,
        paymentConfirmed: isFullInitialChargePaid,
        allowRzpPaidCount: false,
      });

      if (lead.subscriptionStatus === "CREATED") {
        lead.subscriptionStatus = "AUTHENTICATED";
      }
      if (!lead.subscriptionAuthenticatedAt) {
        lead.subscriptionAuthenticatedAt = now;
      }

      lead.razorpayPaymentId = razorpay_payment_id;
      lead.razorpaySignature = razorpay_signature;
      if (rzpPayment.invoice_id) lead.razorpayInvoiceId = rzpPayment.invoice_id;
      if (rzpPayment.order_id) lead.razorpayOrderId = rzpPayment.order_id;
      lead.paymentMethod = rzpPayment.method || lead.paymentMethod;
      lead.lastPaymentAt = now;
      lead.lastPaymentStatus = isCaptured ? "CAPTURED" : "AUTHORIZED";
      lead.failureReason = undefined;

      // Only mark PAID and issue a receipt when full recurring charge is captured (never for ₹1-₹5 auth or uncaptured payments)
      if (isFullInitialChargePaid) {
        lead.paymentStatus = "PAID";
        lead.paymentDate = lead.paymentDate || now;
        lead.receiptNumber = lead.receiptNumber || generateReceiptNumber(lead._id);
        if (lead.subscriptionStatus === "ACTIVE" && !lead.subscriptionStartedAt) {
          lead.subscriptionStartedAt = now;
        }
      }

      upsertPaymentHistoryEntry(lead, {
        razorpayPaymentId: razorpay_payment_id,
        razorpayInvoiceId: rzpPayment.invoice_id || undefined,
        razorpaySubscriptionId: razorpay_subscription_id,
        ...(isFullInitialChargePaid
          ? {
              baseAmount: JOB_ASSISTANCE_BASE_PRICE_INR,
              gstRate: JOB_ASSISTANCE_GST_RATE,
              gstAmount: JOB_ASSISTANCE_GST_INR,
            }
          : {}),
        amount: Number((paymentAmountPaise / 100).toFixed(2)),
        amountPaise: paymentAmountPaise,
        currency: rzpPayment.currency || "INR",
        status: isCaptured ? "CAPTURED" : "AUTHORIZED",
        paymentType: isFullInitialChargePaid ? "INITIAL" : "AUTH",
        billingCycle: isFullInitialChargePaid ? Math.max(1, rzpSub?.paid_count || 1) : 0,
        method: rzpPayment.method || undefined,
        paidAt: now,
      });

      await lead.save();
      return lead;
    });

    console.log(
      `✅ [Job Assistance] Verified subscription ${razorpay_subscription_id} (status: ${savedLead.subscriptionStatus}, paymentStatus: ${savedLead.paymentStatus})`
    );

    // Send confirmation email ONLY when full recurring cycle is paid/active & atomic lease succeeds
    if (
      savedLead.paymentStatus === "PAID" &&
      ["AUTHENTICATED", "ACTIVE"].includes(savedLead.subscriptionStatus)
    ) {
      const savedPricing = resolveLeadPricingBreakdown(savedLead);
      await Promise.all([
        deliverTrackedLeadNotification({
          leadId: savedLead._id,
          flagField: "activationEmailSentAt",
          notificationKey: "ACTIVATION",
          notificationType: "ACTIVATION",
          recipientType: "CANDIDATE",
          sendFn: () =>
            sendJobAssistanceConfirmationEmail({
              name: savedLead.name,
              email: savedLead.email,
              preferredRole: savedLead.preferredRole,
              preferredLocation: savedLead.preferredLocation,
              receiptNumber: savedLead.receiptNumber,
              baseAmount: savedPricing.baseAmount,
              gstRate: savedPricing.gstRate,
              gstAmount: savedPricing.gstAmount,
              amount: savedPricing.amount,
              subscriptionId: savedLead.razorpaySubscriptionId,
              subscriptionStatus: savedLead.subscriptionStatus,
              currentPeriodEnd: savedLead.currentPeriodEnd,
              nextBillingAt: savedLead.nextBillingAt,
            }),
        }),
        deliverTrackedLeadNotification({
          leadId: savedLead._id,
          flagField: "adminActivationEmailSentAt",
          notificationKey: "ADMIN_ACTIVATION",
          notificationType: "ADMIN_ALERT",
          recipientType: "ADMIN",
          sendFn: () =>
            sendJobAssistanceAdminEmail({
              name: savedLead.name,
              email: savedLead.email,
              phone: savedLead.phone,
              workingProfile: savedLead.workingProfile,
              experience: savedLead.experience,
              preferredRole: savedLead.preferredRole,
              preferredLocation: savedLead.preferredLocation,
              receiptNumber: savedLead.receiptNumber,
              baseAmount: savedPricing.baseAmount,
              gstRate: savedPricing.gstRate,
              gstAmount: savedPricing.gstAmount,
              amount: savedPricing.amount,
              resumeKey: savedLead.resume?.storedKey,
              subscriptionId: savedLead.razorpaySubscriptionId,
              subscriptionStatus: savedLead.subscriptionStatus,
            }),
        }),
      ]);
    }

    const finalLead = (await JobAssistanceLead.findById(savedLead._id)) || savedLead;

    return res.status(200).json({
      success: true,
      message:
        finalLead.subscriptionStatus === "ACTIVE" && finalLead.paymentStatus === "PAID"
          ? "Subscription activated and verified."
          : "Subscription mandate authorized. Final ₹299 activation confirmation is in progress.",
      accessToken: signJobAssistanceSessionToken(finalLead),
      lead: formatLeadResponse(finalLead),
    });
  } catch (error) {
    console.error("❌ Error in verifyJobAssistancePayment:", error?.error?.description || error.message);
    return res.status(500).json({
      success: false,
      message: error?.error?.description || error.message || "Failed to verify subscription payment.",
    });
  }
};

/**
 * @desc    Record failed or dismissed subscription Checkout attempt
 * @route   POST /api/job-assistance/fail-payment
 * @access  Public
 */
export const handleJobAssistancePaymentFailure = async (req, res) => {
  try {
    const {
      leadId,
      razorpay_subscription_id,
      razorpay_order_id,
      razorpay_payment_id,
      error_description,
      error_code,
    } = req.body;

    if (leadId) {
      await retryOnVersionConflict(async () => {
        const lead = await JobAssistanceLead.findById(leadId);
        if (
          lead &&
          lead.paymentStatus !== "PAID" &&
          !["AUTHENTICATED", "ACTIVE"].includes(lead.subscriptionStatus)
        ) {
          lead.paymentStatus = "FAILED";
          lead.lastPaymentStatus = "FAILED";
          lead.failureReason = error_description || "Authorization cancelled or failed at checkout";
          if (razorpay_payment_id) lead.razorpayPaymentId = razorpay_payment_id;
          if (razorpay_order_id) lead.razorpayOrderId = razorpay_order_id;
          if (razorpay_subscription_id && !lead.razorpaySubscriptionId) {
            lead.razorpaySubscriptionId = razorpay_subscription_id;
          }

          if (razorpay_payment_id) {
            upsertPaymentHistoryEntry(lead, {
              razorpayPaymentId: razorpay_payment_id,
              razorpaySubscriptionId: razorpay_subscription_id || lead.razorpaySubscriptionId,
              baseAmount: JOB_ASSISTANCE_BASE_PRICE_INR,
              gstRate: JOB_ASSISTANCE_GST_RATE,
              gstAmount: JOB_ASSISTANCE_GST_INR,
              amount: JOB_ASSISTANCE_PRICE_INR,
              amountPaise: JOB_ASSISTANCE_PRICE_PAISE,
              currency: "INR",
              status: "FAILED",
              paymentType: "AUTH",
              failureReason: lead.failureReason,
              failureCode: error_code || undefined,
              failedAt: new Date(),
            });
          }

          await lead.save();
          console.log(`⚠️ [Job Assistance] Subscription checkout failed/dismissed for lead ${leadId}`);
        }
      });
    }

    return res.status(200).json({ success: true, message: "Failure recorded." });
  } catch (error) {
    console.error("❌ Error in handleJobAssistancePaymentFailure:", error.message);
    return res.status(500).json({ success: false, message: "Internal error recording failure." });
  }
};

/**
 * @desc    Get Job Assistance Registration Details (protected by session accessToken or OTP verificationToken)
 * @route   GET /api/job-assistance/:leadId
 * @access  Private (requires valid Bearer/header session or OTP token matching lead)
 */
export const getJobAssistanceDetails = async (req, res) => {
  try {
    const { leadId } = req.params;
    const lead = await JobAssistanceLead.findById(leadId);

    if (!lead) {
      return res.status(404).json({ success: false, message: "Registration not found." });
    }

    const isAuthorized = await authorizeLeadAccess(req, lead);
    if (!isAuthorized) {
      return res.status(401).json({
        success: false,
        message: "Authentication required to view registration or subscription details.",
      });
    }

    // Best-effort non-downgrading sync with Razorpay for in-progress recurring subscriptions
    if (
      lead.razorpaySubscriptionId &&
      ["CREATED", "AUTHENTICATED", "ACTIVE", "PENDING", "HALTED", "PAUSED"].includes(lead.subscriptionStatus)
    ) {
      try {
        const { client: razorpay } = resolveRazorpayGateway();
        if (razorpay) {
          const rzpSub = await razorpay.subscriptions.fetch(lead.razorpaySubscriptionId);
          const refreshed = await retryOnVersionConflict(async () => {
            const freshLead = await JobAssistanceLead.findById(leadId);
            if (!freshLead) return null;
            applyRazorpaySubscriptionFields(freshLead, rzpSub, {
              advancePaidThrough:
                freshLead.paymentStatus === "PAID" &&
                rzpSub?.status === "active" &&
                Number(rzpSub?.paid_count || 0) >= 1,
              allowRzpPaidCount: false,
            });
            await freshLead.save();
            return freshLead;
          });
          if (refreshed) {
            return res.status(200).json({
              success: true,
              lead: formatLeadResponse(refreshed),
            });
          }
        }
      } catch {
        // Non-fatal: serve persisted database state
      }
    }

    return res.status(200).json({
      success: true,
      lead: formatLeadResponse(lead),
    });
  } catch (error) {
    console.error("❌ Error in getJobAssistanceDetails:", error.message);
    return res.status(500).json({ success: false, message: "Failed to fetch details." });
  }
};

function extractManageOrOtpToken(req) {
  const authHeader = String(req.headers.authorization || "");
  const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  return String(
    bearerToken ||
      req.headers["x-manage-token"] ||
      req.body?.manageToken ||
      req.body?.verificationToken ||
      ""
  ).trim();
}

function verifyManageAccessToken(token) {
  if (!token) return { valid: false, verifiedContact: null, scope: null };
  try {
    const decoded = jwt.verify(token, getJwtSecret());
    if (decoded.purpose !== "job_assistance_manage" && decoded.purpose !== "otp_verification") {
      return { valid: false, verifiedContact: null, scope: null };
    }
    const contact = String(decoded.contact || "").trim();
    if (!contact) return { valid: false, verifiedContact: null, scope: null };
    const normalized = contact.includes("@") ? contact.toLowerCase() : normalizePhone(contact);
    return { valid: true, verifiedContact: normalized, scope: decoded.purpose };
  } catch {
    return { valid: false, verifiedContact: null, scope: null };
  }
}

async function fetchAndSyncManageSubscriptions(verifiedContact) {
  const query = verifiedContact.includes("@")
    ? { email: verifiedContact }
    : { phone: normalizePhone(verifiedContact) };

  const leads = await JobAssistanceLead.find({
    ...query,
    paymentPlan: "MONTHLY_AUTOPAY",
    razorpaySubscriptionId: { $exists: true, $ne: null },
  })
    .sort({ createdAt: -1 })
    .limit(10);

  const { client: razorpay } = resolveRazorpayGateway();
  const syncedLeads = [];
  for (const lead of leads) {
    if (
      razorpay &&
      ["CREATED", "AUTHENTICATED", "ACTIVE", "PENDING", "HALTED", "PAUSED"].includes(lead.subscriptionStatus)
    ) {
      try {
        const rzpSub = await razorpay.subscriptions.fetch(lead.razorpaySubscriptionId);
        const updated = await retryOnVersionConflict(async () => {
          const freshLead = await JobAssistanceLead.findById(lead._id);
          if (!freshLead) return lead;
          applyRazorpaySubscriptionFields(freshLead, rzpSub, {
            advancePaidThrough:
              freshLead.paymentStatus === "PAID" &&
              rzpSub?.status === "active" &&
              Number(rzpSub?.paid_count || 0) >= 1,
            allowRzpPaidCount: false,
          });
          await freshLead.save();
          return freshLead;
        });
        syncedLeads.push(updated);
        continue;
      } catch {
        // Keep persisted state
      }
    }
    syncedLeads.push(lead);
  }

  const primaryLead = syncedLeads[0] || null;
  const displayEmail = primaryLead?.email || (verifiedContact.includes("@") ? verifiedContact : "");
  return {
    candidate: primaryLead
      ? {
          name: primaryLead.name,
          maskedEmail: maskEmail(primaryLead.email),
        }
      : {
          name: "Subscriber",
          maskedEmail: displayEmail ? maskEmail(displayEmail) : "unknown",
        },
    subscriptions: syncedLeads.map(formatManageLeadResponse),
  };
}

/**
 * @desc    Accountless Email OTP subscription lookup:
 *          - With `manageToken`/`verificationToken`: returns authenticated subscription details + history.
 *          - With `{ email }`: normalizes email and dispatches Email OTP ONLY if registered, returning generic response to prevent enumeration.
 * @route   POST /api/job-assistance/subscription/lookup
 * @access  Public (initiation) / Private (token lookup)
 */
export const lookupJobAssistanceSubscriptions = async (req, res) => {
  try {
    const providedToken = extractManageOrOtpToken(req);

    if (providedToken) {
      const tokenCheck = verifyManageAccessToken(providedToken);
      if (!tokenCheck.valid || !tokenCheck.verifiedContact) {
        return res.status(401).json({
          success: false,
          message: "Your subscription management session has expired or is invalid. Please verify Email OTP again.",
        });
      }

      const data = await fetchAndSyncManageSubscriptions(tokenCheck.verifiedContact);
      return res.status(200).json({
        success: true,
        ...data,
      });
    }

    const normalizedEmail = normalizeManageEmail(req.body?.email);
    if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid registered email address.",
      });
    }

    const eligibleLead = await JobAssistanceLead.findOne({
      email: normalizedEmail,
      paymentPlan: "MONTHLY_AUTOPAY",
      razorpaySubscriptionId: { $exists: true, $ne: null },
    })
      .select("_id")
      .lean();

    const genericSuccessResponse = {
      success: true,
      otpDispatched: true,
      expiresInSeconds: Math.round(MANAGE_OTP_TTL_MS / 1000),
      message:
        "If this email address is registered with SMVEN Job Assistance AutoPay, a 6-digit verification OTP has been sent to your email.",
    };

    if (!eligibleLead) {
      // Never reveal unregistered email addresses or dispatch OTP to unknown addresses
      return res.status(200).json(genericSuccessResponse);
    }

    const otpContactKey = `ja_manage_email:${normalizedEmail}`;
    const recentOtp = await OTP.findOne({ contact: otpContactKey }).sort({ createdAt: -1 });
    if (recentOtp && Date.now() - recentOtp.createdAt.getTime() < MANAGE_OTP_COOLDOWN_MS) {
      // Silent cooldown prevents OTP spam with zero account enumeration leak
      return res.status(200).json(genericSuccessResponse);
    }

    const otp = crypto.randomInt(100000, 999999).toString();
    const expiresAt = new Date(Date.now() + MANAGE_OTP_TTL_MS);

    await OTP.deleteMany({ contact: otpContactKey });
    await OTP.create({
      contact: otpContactKey,
      channel: "email",
      otp,
      attempts: 0,
      expiresAt,
    });

    try {
      const sendRes = await sendJobAssistanceManageOtpEmail({ email: normalizedEmail, otp });
      if (!sendRes?.success) {
        console.warn("⚠️ [Manage Email OTP] Delivery warning:", sendRes?.errorMessage || "ZeptoMail failed");
      }
    } catch (emailErr) {
      console.warn("⚠️ [Manage Email OTP] Delivery warning:", emailErr.message);
    }

    return res.status(200).json(genericSuccessResponse);
  } catch (error) {
    console.error("❌ Error in lookupJobAssistanceSubscriptions:", error.message);
    return res.status(500).json({
      success: false,
      message: "Failed to process subscription lookup.",
    });
  }
};

/**
 * @desc    Verify accountless management Email OTP and issue short-lived 15-minute scoped access token
 * @route   POST /api/job-assistance/subscription/verify-otp
 * @access  Public (Email OTP-verified, rate-limited)
 */
export const verifyJobAssistanceManageOtp = async (req, res) => {
  try {
    const normalizedEmail = normalizeManageEmail(req.body?.email);
    const rawOtp = String(req.body?.otp || "").trim();

    if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid registered email address.",
      });
    }

    if (!/^\d{6}$/.test(rawOtp)) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid 6-digit OTP.",
      });
    }

    const otpContactKey = `ja_manage_email:${normalizedEmail}`;
    const otpRecord = await OTP.findOne({ contact: otpContactKey }).sort({ createdAt: -1 });

    if (!otpRecord) {
      return res.status(400).json({
        success: false,
        message: "OTP not found or expired. Please request a new Email OTP.",
      });
    }

    if (otpRecord.expiresAt < new Date()) {
      await OTP.deleteOne({ _id: otpRecord._id });
      return res.status(400).json({
        success: false,
        message: "OTP has expired. Please request a new Email OTP.",
      });
    }

    if (otpRecord.attempts >= MANAGE_OTP_MAX_ATTEMPTS) {
      await OTP.deleteOne({ _id: otpRecord._id });
      return res.status(429).json({
        success: false,
        message: "Maximum OTP verification attempts reached. Please request a new Email OTP.",
      });
    }

    if (otpRecord.otp !== rawOtp) {
      otpRecord.attempts += 1;
      if (otpRecord.attempts >= MANAGE_OTP_MAX_ATTEMPTS) {
        await OTP.deleteOne({ _id: otpRecord._id });
        return res.status(429).json({
          success: false,
          message: "Maximum OTP verification attempts reached. Please request a new Email OTP.",
        });
      }
      await otpRecord.save();
      return res.status(400).json({
        success: false,
        message: "Invalid OTP. Please check your email and try again.",
      });
    }

    // Consume single-use OTP immediately upon verification
    await OTP.deleteMany({ contact: otpContactKey });

    const manageToken = jwt.sign(
      {
        contact: normalizedEmail,
        verifiedAt: Date.now(),
        purpose: "job_assistance_manage",
      },
      getJwtSecret(),
      { expiresIn: MANAGE_TOKEN_EXPIRY }
    );

    const data = await fetchAndSyncManageSubscriptions(normalizedEmail);
    return res.status(200).json({
      success: true,
      manageToken,
      expiresInSeconds: 900,
      ...data,
    });
  } catch (error) {
    console.error("❌ Error in verifyJobAssistanceManageOtp:", error.message);
    return res.status(500).json({
      success: false,
      message: "Failed to verify Email OTP.",
    });
  }
};

/**
 * @desc    Cancel a Job Assistance subscription after OTP ownership verification
 * @route   POST /api/job-assistance/subscription/cancel
 * @access  Private (requires valid manageToken or OTP verificationToken matching owner)
 */
export const cancelJobAssistanceSubscription = async (req, res) => {
  try {
    const { subscriptionId, cancelImmediately = false } = req.body || {};
    const authToken = extractManageOrOtpToken(req);

    if (!subscriptionId) {
      return res.status(400).json({
        success: false,
        message: "Subscription ID is required.",
      });
    }

    if (!authToken) {
      return res.status(401).json({
        success: false,
        message: "Authentication token is required to cancel a subscription.",
      });
    }

    const tokenCheck = verifyManageAccessToken(authToken);
    if (!tokenCheck.valid || !tokenCheck.verifiedContact) {
      return res.status(401).json({
        success: false,
        message: "Your verification session is invalid or expired. Please verify OTP again.",
      });
    }

    const initialLead = await JobAssistanceLead.findOne({ razorpaySubscriptionId: subscriptionId });
    if (!initialLead) {
      return res.status(404).json({
        success: false,
        message: "Subscription not found.",
      });
    }

    // Strict ownership check against the verified OTP contact
    const verifiedContact = tokenCheck.verifiedContact;
    const isOwner = verifiedContact.includes("@")
      ? initialLead.email === verifiedContact.toLowerCase()
      : initialLead.phone.replace(/\D/g, "").slice(-10) ===
        verifiedContact.replace(/\D/g, "").slice(-10);

    if (!isOwner) {
      return res.status(403).json({
        success: false,
        message: "Verified contact does not match the owner of this subscription.",
      });
    }

    // Idempotent handling if already cancelled or already scheduled for cycle-end cancellation
    if (initialLead.subscriptionStatus === "CANCELLED") {
      return res.status(200).json({
        success: true,
        idempotent: true,
        alreadyCancelled: true,
        message: "Your subscription is already cancelled. AutoPay is stopped and no further charges will occur.",
        cancellationSummary: computeCancellationSummary(initialLead),
        lead: formatManageLeadResponse(initialLead),
      });
    }

    if (initialLead.cancelAtCycleEnd && !cancelImmediately) {
      return res.status(200).json({
        success: true,
        idempotent: true,
        alreadyScheduled: true,
        message:
          "Cancellation is already scheduled for the end of your current billing cycle. AutoPay will stop automatically and your access continues until cycle end.",
        cancellationSummary: computeCancellationSummary(initialLead),
        lead: formatManageLeadResponse(initialLead),
      });
    }

    const { client: razorpay } = resolveRazorpayGateway();
    if (!razorpay) {
      return res.status(500).json({
        success: false,
        message: "Payment gateway configuration missing.",
      });
    }

    const canCancelAtCycleEnd =
      !cancelImmediately && ["ACTIVE", "PENDING", "PAUSED"].includes(initialLead.subscriptionStatus);

    const rzpSub = await razorpay.subscriptions.cancel(subscriptionId, canCancelAtCycleEnd);

    const savedLead = await retryOnVersionConflict(async () => {
      const lead = await JobAssistanceLead.findById(initialLead._id);
      if (!lead) throw new Error("Subscription record disappeared during cancel update.");

      const now = new Date();
      applyRazorpaySubscriptionFields(lead, rzpSub);

      if (rzpSub.status === "cancelled") {
        lead.subscriptionStatus = "CANCELLED";
        lead.cancelledAt = unixToDate(rzpSub.ended_at) || now;
        lead.cancelAtCycleEnd = false;
        lead.scheduledCancelAt = undefined;
        lead.nextBillingAt = undefined;
      } else if (canCancelAtCycleEnd) {
        lead.cancelAtCycleEnd = true;
        lead.scheduledCancelAt =
          unixToDate(rzpSub.change_scheduled_at) || lead.currentPeriodEnd || lead.paidThroughAt || undefined;
      }

      await lead.save();
      return lead;
    });

    console.log(
      `🛑 [Job Assistance] Subscription ${subscriptionId} cancellation confirmed by Razorpay (status: ${savedLead.subscriptionStatus}, atCycleEnd: ${savedLead.cancelAtCycleEnd})`
    );

    const notifFlag =
      savedLead.subscriptionStatus === "CANCELLED"
        ? "cancellationEmailSentAt"
        : "cancelScheduledEmailSentAt";

    const cancelPricing = resolveLeadPricingBreakdown(savedLead);
    await deliverTrackedLeadNotification({
      leadId: savedLead._id,
      flagField: notifFlag,
      notificationKey: savedLead.subscriptionStatus === "CANCELLED" ? "CANCELLED" : "CANCEL_SCHEDULED",
      notificationType: savedLead.subscriptionStatus === "CANCELLED" ? "CANCELLED" : "CANCEL_SCHEDULED",
      recipientType: "CANDIDATE",
      sendFn: () =>
        sendJobAssistanceCancelledEmail({
          name: savedLead.name,
          email: savedLead.email,
          subscriptionId: savedLead.razorpaySubscriptionId,
          subscriptionStatus: savedLead.subscriptionStatus,
          cancelAtCycleEnd: savedLead.cancelAtCycleEnd,
          currentPeriodEnd: savedLead.scheduledCancelAt || savedLead.currentPeriodEnd || savedLead.paidThroughAt,
          cancelledAt: savedLead.cancelledAt,
          baseAmount: cancelPricing.baseAmount,
          gstRate: cancelPricing.gstRate,
          gstAmount: cancelPricing.gstAmount,
          amount: cancelPricing.amount,
        }),
    });

    const cancellationSummary = computeCancellationSummary(savedLead);
    const successMessage =
      savedLead.subscriptionStatus === "CANCELLED"
        ? "Your subscription has been cancelled immediately. AutoPay is stopped and service access has ended."
        : "Cancellation scheduled at the end of your current billing cycle. AutoPay is stopped for future cycles and your service access continues until cycle end.";

    return res.status(200).json({
      success: true,
      message: successMessage,
      cancellationSummary,
      lead: formatManageLeadResponse(savedLead),
    });
  } catch (error) {
    console.error("❌ Error in cancelJobAssistanceSubscription:", error?.error?.description || error.message);
    return res.status(error?.statusCode || 500).json({
      success: false,
      message: error?.error?.description || error.message || "Failed to cancel subscription with Razorpay.",
    });
  }
};
