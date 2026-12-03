import mongoose from "mongoose";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import OTP from "../models/OTP.js";
import { sendWhatsAppOTP } from "../services/whatsappService.js";
import { sendEmailOTP } from "../services/emailService.js";
import { normalizePhone } from "../utils/phone.js";
import { env } from "../config/env.js";
import Student from "../models/Student.js";
import { generateToken, registerSession } from "./passwordAuthController.js";
import { getJwtSecret } from "../services/jobAssistanceSubscriptionService.js";

/**
 * @desc    Send OTP via WhatsApp with Email fallback
 * @route   POST /api/send-otp
 * @access  Public
 */
export const sendOtp = async (req, res) => {
  try {
    if (env.DISABLE_OTP_VALIDATION === "true") {
      return res.status(200).json({
        success: true,
        bypass: true,
        message: "OTP verification temporarily disabled"
      });
    }

    const { phone, email, channel = 'whatsapp' } = req.body;

    if (!phone && !email) {
      return res.status(400).json({ success: false, message: "Phone or email is required" });
    }

    // Format phone if provided
    const formattedPhone = phone ? normalizePhone(phone) : null;
    
    const normalizedEmail = email ? email.trim().toLowerCase() : null;
    let primaryContact = channel === 'email' && normalizedEmail ? normalizedEmail : (formattedPhone || normalizedEmail);
    let primaryChannel = channel === 'email' && normalizedEmail ? 'email' : (formattedPhone ? 'whatsapp' : 'email');

    // Check cooldown for primary contact (30 seconds)
    let existingOtp = null;
    try {
      existingOtp = await OTP.findOne({ contact: primaryContact }).sort({ createdAt: -1 });
    } catch (dbError) {
      console.error("❌ Database query error checking existing OTP:", dbError.message);
    }

    if (existingOtp) {
      const timeSinceLastOtp = (Date.now() - existingOtp.createdAt.getTime()) / 1000;
      if (timeSinceLastOtp < 30) {
        return res.status(429).json({
          success: false,
          message: `Please wait ${Math.ceil(30 - timeSinceLastOtp)} seconds before requesting a new OTP.`
        });
      }
      
      // Prevent accumulating too many OTP docs, clean up older ones
      try {
        await OTP.deleteMany({ contact: primaryContact });
      } catch (cleanupError) {
        console.warn("⚠️ Non-critical cleanup error:", cleanupError.message);
      }
    }

    // Generate 6-digit OTP using cryptographically secure random numbers
    const otp = crypto.randomInt(100000, 999999).toString();

    // Expiry: 10 minutes from now
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    let sentChannel = primaryChannel;
    let usedContact = primaryContact;
    let wasFallback = false;

    try {
      if (primaryChannel === 'whatsapp') {
        await sendWhatsAppOTP(formattedPhone, otp);
      } else {
        await sendEmailOTP(email, otp);
      }
    } catch (primaryErr) {
      console.warn(`⚠️ Failed to send via ${primaryChannel} (${primaryErr.message}). Attempting fallback...`);
      // Fallback logic
      wasFallback = true;
      if (primaryChannel === 'whatsapp' && normalizedEmail) {
        try {
          await sendEmailOTP(normalizedEmail, otp);
          sentChannel = 'email';
          usedContact = normalizedEmail;
        } catch (fallbackError) {
          console.error("❌ Fallback to email failed:", fallbackError.message);
          return res.status(502).json({
            success: false,
            message: `Failed to send OTP via WhatsApp (${primaryErr.message}) and Email (${fallbackError.message})`
          });
        }
      } else if (primaryChannel === 'email' && formattedPhone) {
        try {
          await sendWhatsAppOTP(formattedPhone, otp);
          sentChannel = 'whatsapp';
          usedContact = formattedPhone;
        } catch (fallbackError) {
          console.error("❌ Fallback to WhatsApp failed:", fallbackError.message);
          return res.status(502).json({
            success: false,
            message: `Failed to send OTP via Email (${primaryErr.message}) and WhatsApp (${fallbackError.message})`
          });
        }
      } else {
        return res.status(502).json({
          success: false,
          message: `Failed to send OTP via ${primaryChannel}: ${primaryErr.message}`
        });
      }
    }

    // Save to DB
    try {
      await OTP.create({
        contact: usedContact,
        channel: sentChannel,
        otp,
        expiresAt
      });
    } catch (dbSaveError) {
      console.error("❌ Failed to save OTP to database:", dbSaveError.message);
      return res.status(500).json({
        success: false,
        message: "OTP sent but failed to store in verification database. Please try again."
      });
    }

    return res.status(200).json({
      success: true,
      channel: sentChannel,
      contact: usedContact,
      fallback: wasFallback,
      delivery: sentChannel === 'whatsapp' ? 'uncertain' : 'assumed',
      message: `OTP sent successfully via ${sentChannel}`
    });

  } catch (error) {
    console.error("❌ Error sending OTP:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Internal Server Error"
    });
  }
};

/**
 * @desc    Verify OTP
 * @route   POST /api/verify-otp
 * @access  Public
 */
export const verifyOtp = async (req, res) => {
  try {
    if (env.DISABLE_OTP_VALIDATION === "true") {
      return res.status(200).json({
        success: true,
        verified: true,
        bypass: true
      });
    }

    const { contact, otp } = req.body;

    if (!contact || !otp) {
      return res.status(400).json({ success: false, message: "Contact and OTP are required" });
    }

    const isPhone = !contact.includes('@');
    const formattedContact = isPhone ? normalizePhone(contact) : contact.trim().toLowerCase();

    const otpRecord = await OTP.findOne({ contact: formattedContact }).sort({ createdAt: -1 });

    if (!otpRecord) {
      return res.status(400).json({ success: false, message: "OTP not found or expired" });
    }

    // Check expiration manually just in case TTL hasn't cleared it yet
    if (otpRecord.expiresAt < new Date()) {
      await OTP.deleteOne({ _id: otpRecord._id });
      return res.status(400).json({ success: false, message: "OTP has expired" });
    }

    // Check attempts limit (Max 5 attempts)
    if (otpRecord.attempts >= 5) {
      await OTP.deleteOne({ _id: otpRecord._id });
      return res.status(429).json({ success: false, message: "Maximum verification attempts reached. Please request a new OTP." });
    }

    // Verify OTP
    if (otpRecord.otp !== otp.toString()) {
      otpRecord.attempts += 1;
      await otpRecord.save();
      return res.status(400).json({ success: false, message: "Invalid OTP" });
    }

    // OTP is valid
    otpRecord.isVerified = true;
    otpRecord.verifiedAt = new Date();
    // Extend expiration to 30 minutes for checkout / payment plan selection session
    const verifiedExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
    otpRecord.expiresAt = verifiedExpiresAt;

    // Issue cryptographic verification token bound to contact and timestamp
    const jwtSecret = getJwtSecret();
    const verificationToken = jwt.sign(
      {
        contact: formattedContact,
        verifiedAt: otpRecord.verifiedAt.getTime(),
        purpose: "otp_verification"
      },
      jwtSecret,
      { expiresIn: "30m" }
    );
    otpRecord.verificationToken = verificationToken;
    await otpRecord.save();

    // Optionally delete older unverified OTPs for the same contact
    // Using string ID and wrapping in try-catch to avoid non-critical CastErrors
    try {
      if (otpRecord && otpRecord._id) {
        await OTP.deleteMany({ 
          contact: formattedContact, 
          _id: { $ne: otpRecord._id.toString() } 
        });
      }
    } catch (cleanupError) {
      console.warn("⚠️ Cleanup of old OTPs failed (non-critical):", cleanupError.message);
    }

    // Auth Integration: Find or create student, then generate JWT
    const email = isPhone ? null : formattedContact.trim().toLowerCase();
    let student = null;
    let studentToken = null;
    
    if (email) {
      student = await Student.findOne({ email });
      if (!student) {
        student = await Student.create({
          email,
          name: email.split("@")[0],
          isVerified: true,
          emailVerified: true,
          passwordSet: false,
          passwordCreated: false,
        });
      }
    } else {
      // Find by phone if existing student
      student = await Student.findOne({ phone: formattedContact });
      // Note: If no student account exists for this phone, we do not reject with 404!
      // This is a normal registration verification where candidate creates student record upon purchase.
    }

    if (student) {
      try {
        // Update login tracking
        student.lastLoginMethod = "otp";
        student.lastLoginAt = new Date();
        await student.save();
        const sessionId = await registerSession(student, req);
        studentToken = generateToken(student._id, true, sessionId);
      } catch (authErr) {
        console.warn("⚠️ Non-critical student session creation error:", authErr.message);
      }
    }

    return res.status(200).json({
      success: true,
      message: "OTP verified successfully",
      verificationToken,
      verifiedContact: formattedContact,
      expiresAt: verifiedExpiresAt,
      token: studentToken,
      studentId: student?.studentId || null,
      passwordCreated: student?.passwordCreated ?? student?.passwordSet ?? false,
      passwordSet: student?.passwordSet ?? student?.passwordCreated ?? false
    });

  } catch (error) {
    console.error("❌ Error verifying OTP:", error);
    return res.status(500).json({
      success: false,
      message: "Internal Server Error"
    });
  }
};

/**
 * @desc    Check OTP verification status
 * @route   POST /api/check-otp-status
 * @access  Public
 */
export const checkOtpStatus = async (req, res) => {
  try {
    if (env.DISABLE_OTP_VALIDATION === "true") {
      return res.status(200).json({
        success: true,
        isVerified: true,
        bypass: true
      });
    }

    const { contact, verificationToken } = req.body;
    if (!contact) {
      return res.status(400).json({ success: false, message: "Contact is required" });
    }

    const isPhone = !contact.includes('@');
    const formattedContact = isPhone ? normalizePhone(contact) : contact.trim().toLowerCase();

    // Check token if provided
    let tokenValid = false;
    if (verificationToken) {
      try {
        const decoded = jwt.verify(verificationToken, getJwtSecret());
        if (decoded.contact && (decoded.contact === formattedContact || normalizePhone(decoded.contact) === formattedContact)) {
          tokenValid = true;
        }
      } catch (err) {
        tokenValid = false;
      }
    }

    const otpRecord = await OTP.findOne({
      contact: formattedContact,
      isVerified: true,
      expiresAt: { $gt: new Date() }
    }).sort({ updatedAt: -1 });

    if (!otpRecord && !tokenValid) {
      return res.status(200).json({
        success: false,
        isVerified: false,
        message: "Verification has expired or not completed"
      });
    }

    const expiresAt = otpRecord?.expiresAt || new Date(Date.now() + 15 * 60 * 1000);
    const remainingSeconds = Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000));

    return res.status(200).json({
      success: true,
      isVerified: true,
      contact: formattedContact,
      expiresAt,
      remainingSeconds
    });
  } catch (error) {
    console.error("❌ Error checking OTP status:", error);
    return res.status(500).json({
      success: false,
      message: "Internal Server Error"
    });
  }
};

/**
 * @desc    Resend OTP
 * @route   POST /api/resend-otp
 * @access  Public
 */
export const resendOtp = async (req, res) => {
  // This basically delegates to sendOtp but we might explicitly want to switch channels
  return sendOtp(req, res);
};
