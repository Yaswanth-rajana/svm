import fs from "fs";
import path from "path";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import multer from "multer";
import Razorpay from "razorpay";
import { fileURLToPath } from "url";

import JobAssistanceLead from "../models/JobAssistanceLead.js";
import OTP from "../models/OTP.js";
import { normalizePhone } from "../utils/phone.js";
import { uploadFileToR2, isR2Configured } from "../services/r2Service.js";
import { 
  sendJobAssistanceConfirmationEmail, 
  sendJobAssistanceAdminEmail 
} from "../services/emailService.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadsDir = path.resolve(__dirname, "../../uploads/resumes");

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

const ALLOWED_ROLES = [
  "Cloud Engineer",
  "DevOps Engineer",
  "Server Engineer",
  "Virtualization Engineer",
  "Storage Engineer",
  "Backup Engineer",
  "Other",
];

const JOB_ASSISTANCE_PRICE_INR = 299;
const JOB_ASSISTANCE_PRICE_PAISE = 29900;

/**
 * Generates an audit receipt number.
 */
function generateReceiptNumber(leadId) {
  const safeId = String(leadId || "").slice(-6).toUpperCase();
  const timestamp = Date.now().toString().slice(-6);
  return `REC-JOB-${safeId}-${timestamp}`;
}

/**
 * @desc    Submit Job Assistance Registration & Create ₹299 Razorpay Order
 * @route   POST /api/job-assistance/register
 * @access  Public
 */
export const registerJobAssistance = async (req, res) => {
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
    } = req.body;

    // 1. Validate required text fields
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

    if (!preferredRole || !ALLOWED_ROLES.includes(preferredRole.trim())) {
      return res.status(400).json({
        success: false,
        message: `Please select a valid preferred role (${ALLOWED_ROLES.join(", ")}).`,
      });
    }

    if (!preferredLocation || typeof preferredLocation !== "string" || !preferredLocation.trim()) {
      return res.status(400).json({ success: false, message: "Please specify your preferred job location." });
    }

    // 2. Validate OTP verification unless explicitly disabled
    const isBypass = process.env.DISABLE_OTP_VALIDATION === "true";
    if (!isBypass) {
      if (!verificationToken) {
        return res.status(400).json({
          success: false,
          message: "Phone verification is required before registering.",
        });
      }

      try {
        const jwtSecret = process.env.JWT_SECRET || "smven-secret-key-12345";
        const decoded = jwt.verify(verificationToken, jwtSecret);
        const contactDigits = normalizedPhoneNum.replace(/\D/g, "");
        const tokenContactDigits = String(decoded.contact || "").replace(/\D/g, "");

        if (!tokenContactDigits.includes(contactDigits.slice(-10)) && decoded.contact !== email.trim().toLowerCase()) {
          return res.status(400).json({
            success: false,
            message: "Verification token does not match the provided phone number or email.",
          });
        }
      } catch (jwtErr) {
        // Fallback: check OTP model directly
        const otpRecord = await OTP.findOne({
          contact: normalizedPhoneNum,
          isVerified: true,
          verificationToken,
        });

        if (!otpRecord) {
          return res.status(400).json({
            success: false,
            message: "Phone verification has expired or is invalid. Please verify again.",
          });
        }
      }
    }

    // 3. Validate Resume file
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({
        success: false,
        message: "Please upload your resume in PDF format (max 10MB).",
      });
    }

    if (!validatePdfSignature(req.file.buffer)) {
      return res.status(400).json({
        success: false,
        message: "Uploaded file is not a valid PDF document.",
      });
    }

    // 4. Store Resume (Cloudflare R2 or local fallback)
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
        // Local fallback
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

    const resumeData = {
      originalName: req.file.originalname,
      storedKey: uniqueKey,
      fileUrl: resumeUrl,
      fileSize: req.file.size,
      mimeType: "application/pdf",
      uploadedAt: new Date(),
    };

    // 5. Parse Attribution
    let parsedAttribution = undefined;
    if (attribution) {
      try {
        parsedAttribution = typeof attribution === "string" ? JSON.parse(attribution) : attribution;
      } catch (e) {
        // ignore JSON parse error
      }
    }

    // 6. Create JobAssistanceLead document
    const lead = new JobAssistanceLead({
      name: fullName.trim(),
      email: email.trim().toLowerCase(),
      phone: normalizedPhoneNum,
      workingProfile: workingProfile.trim(),
      experience: experience.trim(),
      preferredRole: preferredRole.trim(),
      preferredLocation: preferredLocation.trim(),
      resume: resumeData,
      amount: JOB_ASSISTANCE_PRICE_INR,
      amountPaise: JOB_ASSISTANCE_PRICE_PAISE,
      currency: "INR",
      paymentPlan: "MONTHLY_SINGLE",
      paymentStatus: "PENDING",
      isVerified: true,
      verificationToken: verificationToken || undefined,
      attribution: parsedAttribution,
    });

    await lead.save();

    // 7. Create Razorpay order (Backend enforces exact ₹299 = 29900 paise)
    const keyId = (process.env.RAZORPAY_KEY_ID || "").trim();
    const keySecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();

    if (!keyId || !keySecret) {
      console.error("❌ Razorpay keys missing in environment variables");
      return res.status(500).json({
        success: false,
        message: "Payment gateway configuration error. Please contact support.",
      });
    }

    const razorpay = new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    });

    const options = {
      amount: JOB_ASSISTANCE_PRICE_PAISE, // exactly ₹299 in paise
      currency: "INR",
      receipt: `rcpt_job_${lead._id.toString().slice(-8)}_${Date.now().toString().slice(-4)}`,
      notes: {
        leadId: lead._id.toString(),
        service: "job-assistance",
        preferredRole: lead.preferredRole,
        amount: String(JOB_ASSISTANCE_PRICE_INR),
      },
    };

    const order = await razorpay.orders.create(options);
    lead.razorpayOrderId = order.id;
    await lead.save();

    console.log(`📦 [Job Assistance] Created Razorpay Order ${order.id} for lead ${lead._id} (₹299)`);

    return res.status(201).json({
      success: true,
      leadId: lead._id,
      order: {
        id: order.id,
        amount: order.amount,
        currency: order.currency,
      },
      keyId,
    });
  } catch (error) {
    console.error("❌ Error in registerJobAssistance:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to process Job Assistance registration.",
    });
  }
};

/**
 * @desc    Verify Razorpay Payment for Job Assistance
 * @route   POST /api/job-assistance/verify-payment
 * @access  Public
 */
export const verifyJobAssistancePayment = async (req, res) => {
  try {
    const {
      leadId,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    } = req.body;

    if (!leadId || !razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({
        success: false,
        message: "Missing required payment verification parameters.",
      });
    }

    const lead = await JobAssistanceLead.findById(leadId);
    if (!lead) {
      return res.status(404).json({
        success: false,
        message: "Job Assistance registration record not found.",
      });
    }

    // 🛡️ Idempotency check: If already marked as paid, return success without duplicate processing
    if (lead.paymentStatus === "PAID") {
      console.log(`ℹ️ [Job Assistance] Lead ${lead._id} already verified. Returning existing record.`);
      return res.status(200).json({
        success: true,
        alreadyProcessed: true,
        message: "Payment already verified successfully.",
        lead: {
          id: lead._id,
          name: lead.name,
          email: lead.email,
          phone: lead.phone,
          preferredRole: lead.preferredRole,
          preferredLocation: lead.preferredLocation,
          paymentStatus: lead.paymentStatus,
          amount: lead.amount,
          receiptNumber: lead.receiptNumber,
          paymentDate: lead.paymentDate,
          razorpayPaymentId: lead.razorpayPaymentId,
          razorpayOrderId: lead.razorpayOrderId,
        },
      });
    }

    // 🛡️ Cryptographic HMAC SHA-256 signature verification
    const secret = (process.env.RAZORPAY_KEY_SECRET || "").trim();
    const generatedSignature = crypto
      .createHmac("sha256", secret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");

    if (generatedSignature !== razorpay_signature) {
      console.error(`❌ [Job Assistance] Signature mismatch for lead ${lead._id}`);
      return res.status(400).json({
        success: false,
        message: "Invalid payment signature verification failed.",
      });
    }

    // Update status to PAID
    const receipt = generateReceiptNumber(lead._id);
    lead.paymentStatus = "PAID";
    lead.razorpayPaymentId = razorpay_payment_id;
    lead.razorpayOrderId = razorpay_order_id;
    lead.razorpaySignature = razorpay_signature;
    lead.paymentDate = new Date();
    lead.receiptNumber = receipt;
    await lead.save();

    console.log(`✅ [Job Assistance] Payment confirmed for ${lead.email} (Receipt: ${receipt})`);

    // Fire confirmation emails (non-blocking)
    try {
      sendJobAssistanceConfirmationEmail({
        name: lead.name,
        email: lead.email,
        preferredRole: lead.preferredRole,
        preferredLocation: lead.preferredLocation,
        receiptNumber: receipt,
        amount: lead.amount,
      });

      sendJobAssistanceAdminEmail({
        name: lead.name,
        email: lead.email,
        phone: lead.phone,
        workingProfile: lead.workingProfile,
        experience: lead.experience,
        preferredRole: lead.preferredRole,
        preferredLocation: lead.preferredLocation,
        receiptNumber: receipt,
        amount: lead.amount,
        resumeKey: lead.resume?.storedKey,
      });
    } catch (emailErr) {
      console.warn("⚠️ Non-critical email trigger warning:", emailErr.message);
    }

    return res.status(200).json({
      success: true,
      message: "Payment successfully verified.",
      lead: {
        id: lead._id,
        name: lead.name,
        email: lead.email,
        phone: lead.phone,
        preferredRole: lead.preferredRole,
        preferredLocation: lead.preferredLocation,
        paymentStatus: lead.paymentStatus,
        amount: lead.amount,
        receiptNumber: lead.receiptNumber,
        paymentDate: lead.paymentDate,
        razorpayPaymentId: lead.razorpayPaymentId,
        razorpayOrderId: lead.razorpayOrderId,
      },
    });
  } catch (error) {
    console.error("❌ Error in verifyJobAssistancePayment:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to verify payment.",
    });
  }
};

/**
 * @desc    Record failed or cancelled payment
 * @route   POST /api/job-assistance/fail-payment
 * @access  Public
 */
export const handleJobAssistancePaymentFailure = async (req, res) => {
  try {
    const { leadId, razorpay_order_id, razorpay_payment_id, error_description } = req.body;

    if (leadId) {
      const lead = await JobAssistanceLead.findById(leadId);
      if (lead && lead.paymentStatus !== "PAID") {
        lead.paymentStatus = "FAILED";
        lead.failureReason = error_description || "Payment cancelled or failed at checkout";
        if (razorpay_payment_id) lead.razorpayPaymentId = razorpay_payment_id;
        if (razorpay_order_id) lead.razorpayOrderId = razorpay_order_id;
        await lead.save();
        console.log(`⚠️ [Job Assistance] Payment marked failed for lead ${leadId}: ${error_description}`);
      }
    }

    return res.status(200).json({ success: true, message: "Failure recorded." });
  } catch (error) {
    console.error("❌ Error in handleJobAssistancePaymentFailure:", error);
    return res.status(500).json({ success: false, message: "Internal error recording failure." });
  }
};

/**
 * @desc    Get Job Assistance Registration Details
 * @route   GET /api/job-assistance/:leadId
 * @access  Public
 */
export const getJobAssistanceDetails = async (req, res) => {
  try {
    const { leadId } = req.params;
    const lead = await JobAssistanceLead.findById(leadId);

    if (!lead) {
      return res.status(404).json({ success: false, message: "Registration not found." });
    }

    return res.status(200).json({
      success: true,
      lead: {
        id: lead._id,
        name: lead.name,
        email: lead.email,
        phone: lead.phone,
        preferredRole: lead.preferredRole,
        preferredLocation: lead.preferredLocation,
        paymentStatus: lead.paymentStatus,
        amount: lead.amount,
        receiptNumber: lead.receiptNumber,
        paymentDate: lead.paymentDate,
        razorpayPaymentId: lead.razorpayPaymentId,
        razorpayOrderId: lead.razorpayOrderId,
      },
    });
  } catch (error) {
    console.error("❌ Error in getJobAssistanceDetails:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch details." });
  }
};
