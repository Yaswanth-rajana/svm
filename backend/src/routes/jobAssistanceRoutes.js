import express from "express";
import multer from "multer";
import {
  registerJobAssistance,
  verifyJobAssistancePayment,
  handleJobAssistancePaymentFailure,
  getJobAssistanceDetails,
  resumeUploadMiddleware,
} from "../controllers/jobAssistanceController.js";

const router = express.Router();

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

// GET /api/job-assistance/:leadId
router.get("/:leadId", getJobAssistanceDetails);

export default router;
