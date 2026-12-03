import express from "express";
import multer from "multer";
import rateLimit from "express-rate-limit";
import {
  registerJobAssistance,
  verifyJobAssistancePayment,
  handleJobAssistancePaymentFailure,
  getJobAssistanceDetails,
  lookupJobAssistanceSubscriptions,
  verifyJobAssistanceManageOtp,
  cancelJobAssistanceSubscription,
  resumeUploadMiddleware,
} from "../controllers/jobAssistanceController.js";
import { handleJobAssistanceWebhook } from "../controllers/jobAssistanceWebhookController.js";
import { handleZeptoMailWebhook } from "../controllers/zeptomailWebhookController.js";

const router = express.Router();

// Dedicated brute-force & abuse rate limiter for accountless subscription OTP requests & verifications
const subscriptionManageOtpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number.parseInt(process.env.SUBSCRIPTION_MANAGE_OTP_RATE_LIMIT || "10", 10) || 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) =>
    req.path === "/subscription/lookup" &&
    Boolean(
      req.headers.authorization ||
        req.body?.manageToken ||
        req.body?.verificationToken
    ),
  message: {
    success: false,
    message: "Too many verification attempts. Please wait 15 minutes before trying again.",
  },
});

// Middleware wrapper to catch Multer errors cleanly
const handleResumeUpload = (req, res, next) => {
  resumeUploadMiddleware(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({
          success: false,
          message: "Resume file size exceeds the 10MB limit. Please upload a smaller PDF.",
        });
      }
      return res.status(400).json({
        success: false,
        message: `File upload error: ${err.message}`,
      });
    } else if (err) {
      return res.status(400).json({
        success: false,
        message: err.message || "Invalid file uploaded.",
      });
    }
    next();
  });
};

// POST /api/job-assistance/register
router.post("/register", handleResumeUpload, registerJobAssistance);

// POST /api/job-assistance/verify-payment
router.post("/verify-payment", verifyJobAssistancePayment);

// POST /api/job-assistance/fail-payment
router.post("/fail-payment", handleJobAssistancePaymentFailure);

// POST /api/job-assistance/webhook (Dedicated Razorpay Subscription webhook)
router.post("/webhook", handleJobAssistanceWebhook);

// POST /api/job-assistance/zeptomail/webhook (Dedicated ZeptoMail delivery & bounce webhook)
router.post("/zeptomail/webhook", handleZeptoMailWebhook);

// POST /api/job-assistance/subscription/lookup (Accountless E.164 OTP initiation or authenticated lookup)
router.post("/subscription/lookup", subscriptionManageOtpLimiter, lookupJobAssistanceSubscriptions);

// POST /api/job-assistance/subscription/verify-otp (Verify manage OTP & issue scoped manageToken)
router.post("/subscription/verify-otp", subscriptionManageOtpLimiter, verifyJobAssistanceManageOtp);

// POST /api/job-assistance/subscription/cancel (OTP/manageToken-authenticated cancellation)
router.post("/subscription/cancel", cancelJobAssistanceSubscription);

// GET /api/job-assistance/:leadId
router.get("/:leadId", getJobAssistanceDetails);

export default router;
