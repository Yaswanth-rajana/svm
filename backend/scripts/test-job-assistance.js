import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import express from 'express';
import http from 'http';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import app from '../src/app.js';
import JobAssistanceLead from '../src/models/JobAssistanceLead.js';

let allPassed = true;
function assert(desc, condition) {
  if (condition) {
    console.log(`✓ PASS: ${desc}`);
  } else {
    console.error(`✗ FAIL: ${desc}`);
    allPassed = false;
  }
}

async function runTests() {
  console.log('====================================================');
  console.log('SMVEN JOB ASSISTANCE INTEGRATION TEST SUITE');
  console.log('====================================================\n');

  // Connect to DB if MONGO_URI is set
  if (process.env.MONGO_URI) {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB for integration test');
  }

  // Start test server on dynamic port
  const PORT = 5899;
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(PORT, resolve));
  console.log(`Backend server listening on port ${PORT}\n`);

  try {
    // 1. Validation test: Missing fields
    console.log('--- 1. Validation: Missing Required Fields ---');
    const emptyFormData = new FormData();
    const emptyRes = await fetch(`http://localhost:${PORT}/api/job-assistance/register`, {
      method: 'POST',
      body: emptyFormData,
    });
    const emptyJson = await emptyRes.json();
    assert('Rejects empty submission with HTTP 400', emptyRes.status === 400);
    assert('Error message asks for full name', emptyJson.message?.includes('full name'));

    // 2. Validation test: Non-PDF resume upload
    console.log('\n--- 2. Validation: Non-PDF File Upload ---');
    const badFileFormData = new FormData();
    badFileFormData.append('fullName', 'John Doe');
    badFileFormData.append('email', 'john@smven.com');
    badFileFormData.append('phone', '+919876543210');
    badFileFormData.append('workingProfile', 'Job Seeker');
    badFileFormData.append('experience', '1–3 years');
    badFileFormData.append('preferredRole', 'Cloud Engineer');
    badFileFormData.append('preferredLocation', 'Bangalore');
    const textBlob = new Blob(['This is not a pdf file text'], { type: 'text/plain' });
    badFileFormData.append('resume', textBlob, 'notes.txt');

    const badFileRes = await fetch(`http://localhost:${PORT}/api/job-assistance/register`, {
      method: 'POST',
      body: badFileFormData,
    });
    assert('Rejects non-PDF upload with HTTP 400', badFileRes.status === 400);

    // 3. Validation test: Valid PDF file & valid registration
    console.log('\n--- 3. Registration: Valid Submission & ₹299 Order Creation ---');
    const validFormData = new FormData();
    validFormData.append('fullName', 'Yaswanth Rajana');
    validFormData.append('email', 'yaswanth.test@smven.com');
    validFormData.append('phone', '+919876543210');
    validFormData.append('workingProfile', 'Working Professional (IT)');
    validFormData.append('experience', '3–5 years');
    validFormData.append('preferredRole', 'DevOps Engineer');
    validFormData.append('preferredLocation', 'Remote / Hyderabad');

    // Create a mock verification token
    const jwtSecret = process.env.JWT_SECRET || 'smven-secret-key-12345';
    const mockToken = jwt.sign(
      {
        contact: '+919876543210',
        verifiedAt: Date.now(),
        purpose: 'otp_verification',
      },
      jwtSecret,
      { expiresIn: '30m' }
    );
    validFormData.append('verificationToken', mockToken);

    // Create minimal valid PDF buffer (%PDF-1.4 header)
    const pdfBytes = Buffer.from('%PDF-1.4\n%mock test pdf\n%%EOF');
    const pdfBlob = new Blob([pdfBytes], { type: 'application/pdf' });
    validFormData.append('resume', pdfBlob, 'resume_yaswanth.pdf');

    const regRes = await fetch(`http://localhost:${PORT}/api/job-assistance/register`, {
      method: 'POST',
      body: validFormData,
    });
    const regJson = await regRes.json();

    assert('Registration responds with HTTP 201', regRes.status === 201);
    assert('Registration response returns leadId', Boolean(regJson.leadId));
    assert('Order amount is exactly 29900 paise (₹299)', regJson.order?.amount === 29900);
    assert('Order currency is INR', regJson.order?.currency === 'INR');

    const testLeadId = regJson.leadId;
    const testOrderId = regJson.order?.id;

    // Check DB record
    const savedLead = await JobAssistanceLead.findById(testLeadId);
    assert('JobAssistanceLead saved in database', savedLead !== null);
    assert('Initial paymentStatus is PENDING', savedLead?.paymentStatus === 'PENDING');
    assert('Amount is ₹299 (29900 paise)', savedLead?.amount === 299 && savedLead?.amountPaise === 29900);
    assert('Preferred role is DevOps Engineer', savedLead?.preferredRole === 'DevOps Engineer');

    // 4. Payment Verification: Tampered / Invalid Signature
    console.log('\n--- 4. Payment Verification: Tampered Signature Security ---');
    const fakePaymentId = 'pay_test_' + Date.now();
    const badVerifyRes = await fetch(`http://localhost:${PORT}/api/job-assistance/verify-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        leadId: testLeadId,
        razorpay_order_id: testOrderId,
        razorpay_payment_id: fakePaymentId,
        razorpay_signature: 'invalid_tampered_signature_hex_1234567890',
      }),
    });
    assert('Rejects invalid Razorpay signature with HTTP 400', badVerifyRes.status === 400);

    const leadStillPending = await JobAssistanceLead.findById(testLeadId);
    assert('Lead remains PENDING after failed verification', leadStillPending?.paymentStatus === 'PENDING');

    // 5. Payment Verification: Valid HMAC SHA-256 Signature
    console.log('\n--- 5. Payment Verification: Cryptographic HMAC Signature & Idempotency ---');
    const secret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
    const validSignature = crypto
      .createHmac('sha256', secret)
      .update(`${testOrderId}|${fakePaymentId}`)
      .digest('hex');

    const goodVerifyRes = await fetch(`http://localhost:${PORT}/api/job-assistance/verify-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        leadId: testLeadId,
        razorpay_order_id: testOrderId,
        razorpay_payment_id: fakePaymentId,
        razorpay_signature: validSignature,
      }),
    });
    const goodVerifyJson = await goodVerifyRes.json();

    assert('Payment verification succeeds with HTTP 200', goodVerifyRes.status === 200);
    assert('Returns confirmed receipt number', Boolean(goodVerifyJson.lead?.receiptNumber));
    assert('Lead paymentStatus is PAID', goodVerifyJson.lead?.paymentStatus === 'PAID');

    // 6. Idempotency Test: Duplicate verification call
    console.log('\n--- 6. Idempotency: Duplicate Payment Verification Call ---');
    const dupVerifyRes = await fetch(`http://localhost:${PORT}/api/job-assistance/verify-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        leadId: testLeadId,
        razorpay_order_id: testOrderId,
        razorpay_payment_id: fakePaymentId,
        razorpay_signature: validSignature,
      }),
    });
    const dupVerifyJson = await dupVerifyRes.json();
    assert('Duplicate verification succeeds with alreadyProcessed: true', dupVerifyJson.alreadyProcessed === true);

    // 7. Details Endpoint: GET /api/job-assistance/:leadId
    console.log('\n--- 7. Details API: GET /api/job-assistance/:leadId ---');
    const detailsRes = await fetch(`http://localhost:${PORT}/api/job-assistance/${testLeadId}`);
    const detailsJson = await detailsRes.json();
    assert('Details API returns HTTP 200', detailsRes.status === 200);
    assert('Details returns verified candidate name', detailsJson.lead?.name === 'Yaswanth Rajana');
    assert('Details returns amount ₹299', detailsJson.lead?.amount === 299);

    // Cleanup test record
    await JobAssistanceLead.findByIdAndDelete(testLeadId);
    console.log('\nCleaned up test JobAssistanceLead record.');

  } finally {
    await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }

  console.log('\n====================================================');
  if (allPassed) {
    console.log('✓ ALL JOB ASSISTANCE INTEGRATION TESTS PASSED!');
  } else {
    console.error('✗ SOME JOB ASSISTANCE INTEGRATION TESTS FAILED!');
    process.exit(1);
  }
  console.log('====================================================\n');
}

runTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
