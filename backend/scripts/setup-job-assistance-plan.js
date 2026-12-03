import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import Razorpay from "razorpay";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, "../.env") });

const TARGET_PLAN = {
  period: "monthly",
  interval: 1,
  item: {
    name: "SMVEN Job Assistance",
    amount: 29900, // ₹299.00 in paise (inclusive of 18% GST: ₹253.39 taxable + ₹45.61 GST)
    currency: "INR",
    description: "Monthly recurring Job Assistance & Career Support subscription (₹299/month incl. 18% GST)",
  },
  notes: {
    service: "job-assistance",
    billing_model: "monthly_autopay",
  },
};

async function setupJobAssistancePlan() {
  const keyId = (process.env.RAZORPAY_KEY_ID || "").trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();
  const forceCreate = process.argv.includes("--force");

  if (!keyId || !keySecret) {
    console.error("❌ RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be set in backend/.env");
    process.exit(1);
  }

  const mode = keyId.startsWith("rzp_live_") ? "LIVE" : "TEST";
  console.log(`\n🔐 Connecting to Razorpay (${mode} mode)...`);

  const razorpay = new Razorpay({
    key_id: keyId,
    key_secret: keySecret,
  });

  if (!forceCreate) {
    console.log("🔎 Checking existing Razorpay Plans to avoid duplicates...");
    const existingPlans = await razorpay.plans.all({ count: 100 });
    const match = (existingPlans?.items || []).find(
      (plan) =>
        plan.period === TARGET_PLAN.period &&
        Number(plan.interval) === TARGET_PLAN.interval &&
        Number(plan.item?.amount) === TARGET_PLAN.item.amount &&
        plan.item?.currency === TARGET_PLAN.item.currency &&
        plan.item?.name === TARGET_PLAN.item.name
    );

    if (match) {
      console.log(`✅ Found existing reusable Plan: ${match.id}`);
      console.log("\nAdd this to your backend/.env file:");
      console.log(`RAZORPAY_JOB_ASSISTANCE_PLAN_ID=${match.id}\n`);
      return;
    }
  }

  console.log("📦 Creating new reusable Razorpay Plan for SMVEN Job Assistance (₹299/month incl. 18% GST)...");
  const createdPlan = await razorpay.plans.create(TARGET_PLAN);

  console.log(`✅ Created Plan successfully: ${createdPlan.id}`);
  console.log("\nAdd this to your backend/.env file:");
  console.log(`RAZORPAY_JOB_ASSISTANCE_PLAN_ID=${createdPlan.id}\n`);
}

setupJobAssistancePlan().catch((err) => {
  console.error("❌ Failed to setup Razorpay Plan:", err?.error || err.message || err);
  process.exit(1);
});
