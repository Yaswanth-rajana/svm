import { z } from "zod";
import dotenv from "dotenv";

dotenv.config();

const envSchema = z.object({
  PORT: z.string().default("5001"),
  MONGO_URI: z.string().url(),
  ALLOWED_ORIGINS: z.string().default("http://localhost:5173,https://svm-two.vercel.app").transform((val) => val.split(",")),
  
  // Zoho
  ZOHO_CLIENT_ID: z.string(),
  ZOHO_CLIENT_SECRET: z.string(),
  ZOHO_REFRESH_TOKEN: z.string().optional(),
  ZOHO_REDIRECT_URI: z.string().url(),
  
  // Razorpay
  RAZORPAY_KEY_ID: z.string(),
  RAZORPAY_KEY_SECRET: z.string(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  RAZORPAY_JOB_ASSISTANCE_PLAN_ID: z.string().optional(),
  RAZORPAY_JOB_ASSISTANCE_TOTAL_COUNT: z
    .string()
    .default("120")
    .transform((val) => {
      const parsed = Number.parseInt(val, 10);
      return Number.isFinite(parsed) && parsed >= 2 && parsed <= 1200 ? parsed : 120;
    }),
  
  // WhatsApp (Optional for now)
  PHONE_NUMBER_ID: z.string().optional(),
  WHATSAPP_TOKEN: z.string().optional(),
  
  // Email
  ZEPTO_API_KEY: z.string().optional(),
  ZEPTO_WEBHOOK_SECRET: z.string().optional(),
  ZEPTO_WEBHOOK_TOLERANCE_MS: z
    .string()
    .default("300000")
    .transform((val) => {
      const parsed = Number.parseInt(val, 10);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 300000;
    }),
  FROM_EMAIL: z.string().default("notify@smven.com"),
  ADMIN_EMAIL: z.string().email(),
  DISABLE_OTP_VALIDATION: z.string().default("false"),

  // Auth & Job Assistance Subscription Policies
  JWT_SECRET: z.string().min(16, "JWT_SECRET must be set (minimum 32 chars recommended in production)"),
  JOB_ASSISTANCE_PENDING_GRACE_DAYS: z
    .string()
    .default("3")
    .transform((val) => {
      const parsed = Number.parseInt(val, 10);
      return Number.isFinite(parsed) && parsed >= 0 && parsed <= 14 ? parsed : 3;
    }),
}).superRefine((data, ctx) => {
  const isProd = process.env.NODE_ENV === "production";
  const weakSecrets = new Set(["smven-secret-key-12345", "change_this_secret", "secret", "changeme"]);
  if (isProd && (data.JWT_SECRET.length < 32 || weakSecrets.has(data.JWT_SECRET))) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["JWT_SECRET"],
      message: "JWT_SECRET must be a strong secret (>= 32 characters and not a default placeholder) in production.",
    });
  } else if (weakSecrets.has(data.JWT_SECRET)) {
    console.warn("⚠️ [Security Warning] Weak JWT_SECRET detected in development. Generate a strong secret (>= 32 chars) before production.");
  }
});


const envResult = envSchema.safeParse(process.env);

if (!envResult.success) {
  console.error("❌ Invalid environment variables:", JSON.stringify(envResult.error.format(), null, 2));
  process.exit(1);
}

export const env = envResult.data;
