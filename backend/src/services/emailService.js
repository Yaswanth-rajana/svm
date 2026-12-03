import axios from 'axios';
import { maskEmail } from '../utils/logger.js';
import { getProgramConfig } from '../config/programConfig.js';

/**
 * Formats a program slug into a human-readable title-cased name.
 * e.g., 'cloud-computing' -> 'Cloud Computing'
 * e.g., 'it-infrastructure' -> 'IT Infrastructure'
 * e.g., 'devops-engineering' -> 'DevOps Engineering'
 * 
 * @param {string} program - The program slug
 * @returns {string} The formatted program name
 */
export const getProgramLabel = (program) => {
    return getProgramConfig(program).shortTitle;
};


/**
 * Formats an Indian phone number stored with a '91' prefix.
 * e.g., '911234567890' -> '+91 12345 67890'
 * 
 * @param {string} phone - The raw phone number
 * @returns {string} The formatted phone number
 */
export const formatPhoneNumber = (phone) => {
    if (!phone) return phone;
    const phoneStr = phone.toString().replace(/\+/g, "");
    if (phoneStr.startsWith("91") && phoneStr.length === 12) {
        return `+91 ${phoneStr.slice(2, 7)} ${phoneStr.slice(7)}`;
    }
    return phone.startsWith("+") ? phone : "+" + phone;
};

/**
 * Sends a webinar registration confirmation email via ZeptoMail API.
 * This function is designed to be fire-and-forget (non-blocking).
 * 
 * @param {Object} params - The recipient details.
 * @param {string} params.name - Recipient's name.
 * @param {string} params.email - Recipient's email address.
 */
export const sendConfirmationEmail = ({ name, email, program }) => {
    const apiKey = process.env.ZEPTO_API_KEY;
    const fromEmail = process.env.FROM_EMAIL;

    // Safety Check
    if (!apiKey || !fromEmail) {
        console.error("❌ Email config missing: ZEPTO_API_KEY or FROM_EMAIL is not defined in .env");
        return;
    }

    const programConfig = getProgramConfig(program);
    const safeName = name || "User";
    const url = 'https://api.zeptomail.in/v1.1/email';

    const data = {
        from: {
            address: fromEmail,
            name: "Smart Mate Ventures"
        },
        to: [
            {
                email_address: {
                    address: email,
                    name: safeName
                }
            }
        ],
        subject: programConfig.emailSubject,
        htmlbody: `
            <div style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 40px 20px; border: 1px solid #e5e7eb; border-radius: 16px; background-color: #ffffff; color: #1f2937;">
                
                <!-- Logo/Header -->
                <div style="text-align: center; margin-bottom: 32px;">
                    <img src="https://smven.com/Logo.1.png" alt="Smart Mate Ventures Logo" style="width: 140px; height: auto; margin-bottom: 12px;" />
                    <p style="margin: 4px 0 0; color: #6b7280; font-size: 14px;">Building the next generation of IT Engineers</p>
                </div>

                <h2 style="color: #111827; font-size: 22px; font-weight: 700; margin-bottom: 16px;">You're in, ${safeName}! 🎉</h2>
                <p style="font-size: 16px; line-height: 1.6; margin-bottom: 24px;">
                    Your seat is confirmed for the <strong>${programConfig.title}</strong> Program. We're excited to help you navigate your career in this high-demand field.
                </p>
                
                <!-- Webinar Details Card -->
                <div style="background-color: #f9fafb; border: 1px solid #f3f4f6; padding: 24px; border-radius: 12px; margin-bottom: 32px;">
                    <div style="margin-bottom: 16px;">
                        <p style="margin: 0; font-size: 14px; color: #6b7280; text-transform: uppercase; font-weight: 600; letter-spacing: 0.05em;">Date & Time</p>
                        <p style="margin: 4px 0 0; font-size: 18px; color: #111827; font-weight: 600;">Saturday, July 4, 2026 at 10:00 AM IST</p>
                        <p style="margin: 8px 0 0; font-size: 14px;">
                            📅 <a href="https://www.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(programConfig.title)}&dates=20260704T043000Z/20260704T060000Z&details=Join+our+exclusive+program+to+build+your+${encodeURIComponent(programConfig.shortTitle)}+career.&location=https://zoom.us/j/meeting-id" style="color: #2563eb; text-decoration: none; font-weight: 500;">Add to Google Calendar</a>
                        </p>
                    </div>

                    <div style="margin-bottom: 24px;">
                        <p style="margin: 0; font-size: 14px; color: #6b7280; text-transform: uppercase; font-weight: 600; letter-spacing: 0.05em;">Access Link</p>
                        <div style="margin-top: 12px;">
                            <a href="https://zoom.us/j/meeting-id" style="display: inline-block; padding: 14px 28px; background-color: #ff5a5f; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: 700; font-size: 16px; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);">👉 Join Program</a>
                        </div>
                        <p style="margin: 12px 0 0; font-size: 12px; color: #9ca3af;">
                            If the button doesn't work, copy this link: <br/>
                            <span style="color: #2563eb;">https://zoom.us/j/meeting-id</span>
                        </p>
                    </div>
                </div>

                <!-- Value Section -->
                <div style="margin-bottom: 32px;">
                    <h3 style="color: #111827; font-size: 18px; font-weight: 700; margin-bottom: 12px;">What you'll learn:</h3>
                    <ul style="padding-left: 20px; margin: 0; color: #4b5563; line-height: 1.6;">
                        ${programConfig.learningPoints.map(point => `<li style="margin-bottom: 8px;">${point}</li>`).join('')}
                    </ul>
                </div>

                <p style="font-size: 15px; color: #4b5563; line-height: 1.6; margin-bottom: 32px;">
                    We'll send you a reminder 30 minutes before the session starts. We recommend joining 5 minutes early to test your audio.
                </p>

                <!-- Support Section -->
                <div style="background-color: #eff6ff; padding: 16px; border-radius: 8px; margin-bottom: 32px; border-left: 4px solid #2563eb;">
                    <p style="margin: 0; font-size: 14px; color: #1e40af;">
                        <strong>Need help?</strong> Contact us at <a href="mailto:hello@smven.com" style="color: #2563eb; text-decoration: underline;">hello@smven.com</a>
                    </p>
                </div>

                <hr style="border: 0; border-top: 1px solid #f3f4f6; margin: 32px 0;" />
                
                <!-- Footer -->
                <div style="text-align: center;">
                    <p style="margin: 0; font-size: 16px; color: #111827; font-weight: 700;">Smart Mate Ventures</p>
                    <p style="margin: 4px 0 0; font-size: 14px; color: #6b7280;">Helping you build a high-growth career in ${programConfig.shortTitle}</p>
                    <p style="margin: 16px 0 0; font-size: 12px; color: #9ca3af;">
                        &copy; 2026 Smart Mate Ventures. All rights reserved.
                    </p>
                </div>
            </div>
        `
    };

    const config = {
        headers: {
            'Authorization': `Zoho-enczapikey ${apiKey}`,
            'Content-Type': 'application/json'
        }
    };

    // Non-blocking call: Not using await here as per requirement
    axios.post(url, data, config)
        .then(response => {
            console.log(`✅ Confirmation email sent successfully to: ${maskEmail(email)}`);
        })
        .catch(error => {
            console.error('❌ Failed to send confirmation email:');
            if (error.response) {
                console.error('ZeptoMail Error Data:', JSON.stringify(error.response.data, null, 2));
            } else {
                console.error('Error Message:', error.message);
            }
        });
};

/**
 * Sends a confirmation email after a "Request a Call" submission.
 * 
 * @param {Object} params - Recipient details.
 * @param {string} params.name - Recipient's name.
 * @param {string} params.email - Recipient's email address.
 */
export const sendCallRequestEmail = ({ name, email, program }) => {
    const apiKey = process.env.ZEPTO_API_KEY;
    const fromEmail = process.env.FROM_EMAIL;

    // Safety Check
    if (!apiKey || !fromEmail) {
        console.error("❌ Email config missing: ZEPTO_API_KEY or FROM_EMAIL is not defined in .env");
        return;
    }

    const programConfig = getProgramConfig(program);
    const safeName = name || "User";
    const url = 'https://api.zeptomail.in/v1.1/email';

    const data = {
        from: {
            address: fromEmail,
            name: "Smart Mate Ventures"
        },
        to: [
            {
                email_address: {
                    address: email,
                    name: safeName
                }
            }
        ],
        subject: "We received your request 📞",
        htmlbody: `
            <div style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 40px 20px; border: 1px solid #e5e7eb; border-radius: 16px; background-color: #ffffff; color: #1f2937;">
                
                <!-- Logo/Header -->
                <div style="text-align: center; margin-bottom: 32px;">
                    <img src="https://smven.com/Logo.1.png" alt="Smart Mate Ventures Logo" style="width: 140px; height: auto; margin-bottom: 12px;" />
                    <p style="margin: 4px 0 0; color: #6b7280; font-size: 14px;">Building the next generation of IT Engineers</p>
                </div>

                <h2 style="color: #111827; font-size: 22px; font-weight: 700; margin-bottom: 16px;">We've received your request, ${safeName}! 📞</h2>
                <p style="font-size: 16px; line-height: 1.6; margin-bottom: 24px;">
                    Thank you for reaching out to <strong>Smart Mate Ventures</strong>. We've received your request for a callback, and we're excited to connect with you.
                </p>
                
                <div style="background-color: #f9fafb; border: 1px solid #f3f4f6; padding: 24px; border-radius: 12px; margin-bottom: 32px;">
                    <p style="margin: 0; font-size: 16px; color: #111827; line-height: 1.6;">
                        One of our career experts will review your profile and contact you within the next <strong>24 hours</strong> to discuss your career goals in ${programConfig.shortTitle}.
                    </p>
                </div>

                <p style="font-size: 15px; color: #4b5563; line-height: 1.6; margin-bottom: 32px;">
                    In the meantime, feel free to explore our website for more resources on ${programConfig.shortTitle} Engineering and the current job market trends.
                </p>

                <!-- Support Section -->
                <div style="background-color: #eff6ff; padding: 16px; border-radius: 8px; margin-bottom: 32px; border-left: 4px solid #2563eb;">
                    <p style="margin: 0; font-size: 14px; color: #1e40af;">
                        <strong>Have immediate questions?</strong> Reply to this email or contact us at <a href="mailto:hello@smven.com" style="color: #2563eb; text-decoration: underline;">hello@smven.com</a>
                    </p>
                </div>

                <hr style="border: 0; border-top: 1px solid #f3f4f6; margin: 32px 0;" />
                
                <!-- Footer -->
                <div style="text-align: center;">
                    <p style="margin: 0; font-size: 16px; color: #111827; font-weight: 700;">Smart Mate Ventures</p>
                    <p style="margin: 4px 0 0; font-size: 14px; color: #6b7280;">Helping you build a high-growth career in ${programConfig.shortTitle}</p>
                    <p style="margin: 16px 0 0; font-size: 12px; color: #9ca3af;">
                        &copy; 2026 Smart Mate Ventures. All rights reserved.
                    </p>
                </div>
            </div>
        `
    };

    const config = {
        headers: {
            'Authorization': `Zoho-enczapikey ${apiKey}`,
            'Content-Type': 'application/json'
        }
    };

    // Non-blocking call
    axios.post(url, data, config)
        .then(response => {
            console.log(`✅ Call request confirmation email sent to: ${maskEmail(email)}`);
        })
        .catch(error => {
            console.error('❌ Failed to send call request email:');
            if (error.response) {
                console.error('ZeptoMail Error:', JSON.stringify(error.response.data, null, 2));
            } else {
                console.error('Error Message:', error.message);
            }
        });
};

/**
 * Sends an OTP email.
 * 
 * @param {string} email - Recipient's email address.
 * @param {string} otp - The OTP to send.
 */
export const sendEmailOTP = async (email, otp) => {
    const apiKey = process.env.ZEPTO_API_KEY;
    const fromEmail = process.env.FROM_EMAIL;

    // Safety Check
    if (!apiKey || !fromEmail) {
        console.error("❌ Email config missing: ZEPTO_API_KEY or FROM_EMAIL is not defined in .env");
        throw new Error("Email credentials missing");
    }

    const url = 'https://api.zeptomail.in/v1.1/email';

    const data = {
        from: {
            address: fromEmail,
            name: "Smart Mate Ventures"
        },
        to: [
            {
                email_address: {
                    address: email,
                    name: "User"
                }
            }
        ],
        subject: `${otp} is your verification code`,
        htmlbody: `
            <div style="font-family: 'Inter', sans-serif; max-width: 600px; margin: 0 auto; padding: 40px 20px; border: 1px solid #e5e7eb; border-radius: 16px; background-color: #ffffff; color: #1f2937;">
                <h2 style="color: #111827; font-size: 22px; font-weight: 700; margin-bottom: 16px;">Verify your email</h2>
                <p style="font-size: 16px; line-height: 1.6; margin-bottom: 24px;">
                    Your OTP is: <strong style="font-size: 24px; color: #2563eb;">${otp}</strong>
                </p>
                <p style="font-size: 14px; color: #6b7280;">This code will expire in 5 minutes. Do not share it with anyone.</p>
            </div>
        `
    };

    const config = {
        headers: {
            'Authorization': `Zoho-enczapikey ${apiKey}`,
            'Content-Type': 'application/json'
        }
    };

    try {
        const response = await axios.post(url, data, config);
        console.log(`✅ Email OTP sent successfully to: ${maskEmail(email)}`);
        return response.data;
    } catch (error) {
        console.error('❌ Failed to send email OTP:');
        if (error.response) {
            console.error('ZeptoMail Error Data:', JSON.stringify(error.response.data, null, 2));
        } else {
            console.error('Error Message:', error.message);
        }
        throw error;
    }
};

/**
 * Sends a webinar registration admin notification email.
 * 
 * @param {Object} params - Registration details.
 * @param {string} params.name
 * @param {string} params.email
 * @param {string} params.phone
 * @param {string} params.workingProfile
 * @param {string} params.experience
 * @param {string} params.paymentStatus
 */
export const sendRegistrationAdminEmail = ({ name, email, phone, workingProfile, experience, paymentStatus, program }) => {
    const apiKey = process.env.ZEPTO_API_KEY;
    const fromEmail = process.env.FROM_EMAIL;
    const adminEmail = process.env.ADMIN_EMAIL;
    const formattedPhone = formatPhoneNumber(phone);
    const programLabel = getProgramLabel(program);

    // Safety Check
    if (!apiKey || !fromEmail || !adminEmail) {
        console.error("❌ Email config missing: ZEPTO_API_KEY, FROM_EMAIL or ADMIN_EMAIL is not defined in .env");
        return;
    }

    const url = 'https://api.zeptomail.in/v1.1/email';
    const registrationTime = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

    const data = {
        from: {
            address: fromEmail,
            name: "System Notification"
        },
        to: [
            {
                email_address: {
                    address: adminEmail,
                    name: "Admin"
                }
            }
        ],
        subject: "🎉 New Program Registration",
        htmlbody: `
            <div style="font-family: 'Inter', sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e5e7eb; border-radius: 8px; background-color: #ffffff; color: #1f2937;">
                <h2 style="color: #111827; margin-bottom: 16px;">New Program Registration 🎉</h2>
                <p>A new user has successfully registered for the program.</p>
                <table style="width: 100%; border-collapse: collapse; margin-top: 20px;">
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Name</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${name}</td></tr>
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Email</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${email}</td></tr>
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Phone</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${formattedPhone}</td></tr>
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Working Profile</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${workingProfile || 'N/A'}</td></tr>
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Experience</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${experience || 'N/A'}</td></tr>
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Payment Status</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${paymentStatus || 'N/A'}</td></tr>
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Program</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${programLabel}</td></tr>
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Registration Time</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${registrationTime}</td></tr>
                </table>
            </div>
        `
    };

    const config = {
        headers: {
            'Authorization': `Zoho-enczapikey ${apiKey}`,
            'Content-Type': 'application/json'
        }
    };

    // Non-blocking call
    axios.post(url, data, config)
        .then(() => {
            console.log(`✅ Admin notification (Webinar) sent successfully to: ${adminEmail}`);
        })
        .catch(error => {
            console.error('❌ Failed to send admin notification (Webinar):');
            if (error.response) {
                console.error('ZeptoMail Error:', JSON.stringify(error.response.data, null, 2));
            } else {
                console.error('Error Message:', error.message);
            }
        });
};

/**
 * Sends a call request admin notification email.
 * 
 * @param {Object} params - Request details.
 * @param {string} params.name
 * @param {string} params.email
 * @param {string} params.phone
 * @param {string} params.preferredTime
 * @param {string} params.message
 */
export const sendCallRequestAdminEmail = ({ name, email, phone, preferredTime, message, program }) => {
    const apiKey = process.env.ZEPTO_API_KEY;
    const fromEmail = process.env.FROM_EMAIL;
    const adminEmail = process.env.ADMIN_EMAIL;
    const formattedPhone = formatPhoneNumber(phone);
    const programLabel = getProgramLabel(program);

    // Safety Check
    if (!apiKey || !fromEmail || !adminEmail) {
        console.error("❌ Email config missing: ZEPTO_API_KEY, FROM_EMAIL or ADMIN_EMAIL is not defined in .env");
        return;
    }

    const url = 'https://api.zeptomail.in/v1.1/email';
    const submittedTime = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

    const data = {
        from: {
            address: fromEmail,
            name: "System Notification"
        },
        to: [
            {
                email_address: {
                    address: adminEmail,
                    name: "Admin"
                }
            }
        ],
        subject: "📞 New Request a Call Lead",
        htmlbody: `
            <div style="font-family: 'Inter', sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e5e7eb; border-radius: 8px; background-color: #ffffff; color: #1f2937;">
                <h2 style="color: #111827; margin-bottom: 16px;">New Call Request 📞</h2>
                <p>A new user has requested a call.</p>
                <table style="width: 100%; border-collapse: collapse; margin-top: 20px;">
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Name</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${name}</td></tr>
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Email</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${email}</td></tr>
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Phone</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${formattedPhone}</td></tr>
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Preferred Time</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${preferredTime || 'Not specified'}</td></tr>
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Message / Query</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${message || 'None'}</td></tr>
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Program</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${programLabel}</td></tr>
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Submitted Time</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${submittedTime}</td></tr>
                </table>
            </div>
        `
    };

    const config = {
        headers: {
            'Authorization': `Zoho-enczapikey ${apiKey}`,
            'Content-Type': 'application/json'
        }
    };

    // Non-blocking call
    axios.post(url, data, config)
        .then(() => {
            console.log(`✅ Admin notification (Call Request) sent successfully to: ${adminEmail}`);
        })
        .catch(error => {
            console.error('❌ Failed to send admin notification (Call Request):');
            if (error.response) {
                console.error('ZeptoMail Error:', JSON.stringify(error.response.data, null, 2));
            } else {
                console.error('Error Message:', error.message);
            }
        });
};

/**
 * Sends an admin notification for a registration with pending payment.
 * 
 * @param {Object} params - Registration details.
 */
export const sendPendingPaymentAdminEmail = ({ name, email, phone, source, registrationTime, program }) => {
    const apiKey = process.env.ZEPTO_API_KEY;
    const fromEmail = process.env.FROM_EMAIL;
    const adminEmail = process.env.ADMIN_EMAIL;
    const formattedPhone = formatPhoneNumber(phone);
    const programLabel = getProgramLabel(program);

    if (!apiKey || !fromEmail || !adminEmail) {
        console.error("❌ Email config missing: ZEPTO_API_KEY, FROM_EMAIL or ADMIN_EMAIL is not defined in .env");
        return;
    }

    const url = 'https://api.zeptomail.in/v1.1/email';
    const data = {
        from: { address: fromEmail, name: "System Notification" },
        to: [{ email_address: { address: adminEmail, name: "Admin" } }],
        subject: "⚠️ New Registration With Pending Payment",
        htmlbody: `
            <div style="font-family: 'Inter', sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e5e7eb; border-radius: 8px; background-color: #ffffff; color: #1f2937;">
                <h2 style="color: #111827; margin-bottom: 16px;">Pending Payment Alert ⚠️</h2>
                <p>A user has registered but has not yet completed the payment.</p>
                <table style="width: 100%; border-collapse: collapse; margin-top: 20px;">
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">User Name</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${name}</td></tr>
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Email</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${email}</td></tr>
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Phone Number</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${formattedPhone}</td></tr>
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Program Name</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${programLabel} Program</td></tr>
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Program</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${programLabel}</td></tr>
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Payment Status</td><td style="padding: 8px; border: 1px solid #e5e7eb; color: #d97706; font-weight: bold;">Pending</td></tr>
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Registration Time</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${registrationTime}</td></tr>
                </table>
            </div>
        `
    };

    const config = { headers: { 'Authorization': `Zoho-enczapikey ${apiKey}`, 'Content-Type': 'application/json' } };
    axios.post(url, data, config)
        .then(() => console.log(`✅ Admin alert (Pending Payment) sent successfully for: ${maskEmail(email)}`))
        .catch(error => console.error('❌ Failed to send admin alert (Pending Payment):', error.message));
};

/**
 * Sends an admin notification for a failed payment.
 * 
 * @param {Object} params - Payment details.
 */
export const sendFailedPaymentAdminEmail = ({ name, email, phone, amount, paymentMethod, registrationTime, program }) => {
    const apiKey = process.env.ZEPTO_API_KEY;
    const fromEmail = process.env.FROM_EMAIL;
    const adminEmail = process.env.ADMIN_EMAIL;
    const formattedPhone = formatPhoneNumber(phone);
    const programLabel = getProgramLabel(program);

    if (!apiKey || !fromEmail || !adminEmail) {
        console.error("❌ Email config missing: ZEPTO_API_KEY, FROM_EMAIL or ADMIN_EMAIL is not defined in .env");
        return;
    }

    const url = 'https://api.zeptomail.in/v1.1/email';
    const data = {
        from: { address: fromEmail, name: "System Notification" },
        to: [{ email_address: { address: adminEmail, name: "Admin" } }],
        subject: "❌ Payment Failed Alert",
        htmlbody: `
            <div style="font-family: 'Inter', sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e5e7eb; border-radius: 8px; background-color: #ffffff; color: #1f2937;">
                <h2 style="color: #ef4444; margin-bottom: 16px;">Payment Failed Alert ❌</h2>
                <p>A payment attempt has failed for a registration.</p>
                <table style="width: 100%; border-collapse: collapse; margin-top: 20px;">
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">User Name</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${name}</td></tr>
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Email</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${email}</td></tr>
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Phone Number</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${formattedPhone}</td></tr>
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Program Name</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${programLabel} Program</td></tr>
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Program</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${programLabel}</td></tr>
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Payment Status</td><td style="padding: 8px; border: 1px solid #e5e7eb; color: #ef4444; font-weight: bold;">Failed</td></tr>
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Payment Method</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${paymentMethod || 'Unknown'}</td></tr>
                    <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Registration Time</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${registrationTime}</td></tr>
                </table>
            </div>
        `
    };

    const config = { headers: { 'Authorization': `Zoho-enczapikey ${apiKey}`, 'Content-Type': 'application/json' } };
    axios.post(url, data, config)
        .then(() => console.log(`✅ Admin alert (Payment Failed) sent successfully for: ${maskEmail(email)}`))
        .catch(error => console.error('❌ Failed to send admin alert (Payment Failed):', error.message));
};

/**
 * Sends the second installment payment link to the student.
 */
export const sendSecondInstallmentLinkEmail = ({ name, email, program, paymentLinkUrl, dueDate }) => {
    const apiKey = process.env.ZEPTO_API_KEY;
    const fromEmail = process.env.FROM_EMAIL;

    if (!apiKey || !fromEmail) {
        console.error("❌ Email config missing: ZEPTO_API_KEY or FROM_EMAIL is not defined in .env");
        return;
    }

    const programConfig = getProgramConfig(program);
    const safeName = name || "Student";
    const url = 'https://api.zeptomail.in/v1.1/email';
    const formattedDate = new Date(dueDate).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
    });

    const data = {
        from: {
            address: fromEmail,
            name: "Smart Mate Ventures"
        },
        to: [
            {
                email_address: {
                    address: email,
                    name: safeName
                }
            }
        ],
        subject: `Installment Payment Link: ${programConfig.shortTitle} Program`,
        htmlbody: `
            <div style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 40px 20px; border: 1px solid #e5e7eb; border-radius: 16px; background-color: #ffffff; color: #1f2937;">
                <div style="text-align: center; margin-bottom: 32px;">
                    <img src="https://smven.com/Logo.1.png" alt="Smart Mate Ventures Logo" style="width: 140px; height: auto; margin-bottom: 12px;" />
                    <p style="margin: 4px 0 0; color: #6b7280; font-size: 14px;">Building the next generation of IT Engineers</p>
                </div>

                <h2 style="color: #111827; font-size: 22px; font-weight: 700; margin-bottom: 16px;">Hello ${safeName},</h2>
                
                <p style="font-size: 16px; line-height: 1.6; color: #374151; margin-bottom: 24px;">
                    Thank you for choosing the <strong>${programConfig.shortTitle}</strong> program! We have received your registration and your first installment payment of ₹8,260 (Course Fee: ₹7,000 + 18% GST: ₹1,260).
                </p>

                <div style="background-color: #f9fafb; border: 1px solid #f3f4f6; border-radius: 12px; padding: 24px; margin-bottom: 24px;">
                    <h3 style="margin-top: 0; color: #111827; font-size: 16px; font-weight: 600; margin-bottom: 16px;">Payment Schedule & Plan Details:</h3>
                    <table style="width: 100%; font-size: 14px; border-collapse: collapse;">
                        <tr>
                            <td style="padding: 6px 0; color: #6b7280;">Program:</td>
                            <td style="padding: 6px 0; font-weight: 600; text-align: right; color: #111827;">${programConfig.shortTitle}</td>
                        </tr>
                        <tr>
                            <td style="padding: 6px 0; color: #6b7280;">First Installment Paid:</td>
                            <td style="padding: 6px 0; font-weight: 600; text-align: right; color: #10b981;">₹8,260 (Course Fee: ₹7,000 + GST: ₹1,260)</td>
                        </tr>
                        <tr>
                            <td style="padding: 6px 0; color: #6b7280;">Second Installment Due:</td>
                            <td style="padding: 6px 0; font-weight: 600; text-align: right; color: #f59e0b;">₹4,720 (Course Fee: ₹4,000 + GST: ₹720)</td>
                        </tr>
                        <tr>
                            <td style="padding: 6px 0; color: #6b7280;">Due Date:</td>
                            <td style="padding: 6px 0; font-weight: 600; text-align: right; color: #ef4444;">${formattedDate} (within 30 days)</td>
                        </tr>
                    </table>
                </div>

                <p style="font-size: 16px; line-height: 1.6; color: #374151; margin-bottom: 24px;">
                    You can pay the remaining second installment at any time before the due date by clicking the link below:
                </p>

                <div style="text-align: center; margin-bottom: 32px;">
                    <a href="${paymentLinkUrl}" target="_blank" style="background: linear-gradient(135deg, #2563eb, #1d4ed8); color: #ffffff; padding: 14px 28px; border-radius: 8px; text-decoration: none; font-weight: 600; font-size: 16px; display: inline-block; box-shadow: 0 4px 12px rgba(37, 99, 235, 0.2);">
                        Pay Second Installment (₹4,720)
                    </a>
                </div>

                <p style="font-size: 14px; line-height: 1.6; color: #6b7280; margin-bottom: 0; border-top: 1px solid #f3f4f6; padding-top: 24px; text-align: center;">
                    If you have any questions or require assistance, please reply to this email or reach out to support.
                </p>
            </div>
        `
    };

    const config = {
        headers: {
            'Authorization': `Zoho-enczapikey ${apiKey}`,
            'Content-Type': 'application/json'
        }
    };

    axios.post(url, data, config)
        .then(response => {
            console.log(`✅ Second installment link email sent to: ${maskEmail(email)}`);
        })
        .catch(error => {
            console.error('❌ Failed to send second installment link email:', error.message);
        });
};

/**
 * Sends a confirmation email after full payment is received.
 */
export const sendSecondInstallmentPaidEmail = ({ name, email, program }) => {
    const apiKey = process.env.ZEPTO_API_KEY;
    const fromEmail = process.env.FROM_EMAIL;

    if (!apiKey || !fromEmail) {
        console.error("❌ Email config missing: ZEPTO_API_KEY or FROM_EMAIL is not defined in .env");
        return;
    }

    const programConfig = getProgramConfig(program);
    const safeName = name || "Student";
    const url = 'https://api.zeptomail.in/v1.1/email';

    const data = {
        from: {
            address: fromEmail,
            name: "Smart Mate Ventures"
        },
        to: [
            {
                email_address: {
                    address: email,
                    name: safeName
                }
            }
        ],
        subject: `Payment Completed: ${programConfig.shortTitle} Program`,
        htmlbody: `
            <div style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 40px 20px; border: 1px solid #e5e7eb; border-radius: 16px; background-color: #ffffff; color: #1f2937;">
                <div style="text-align: center; margin-bottom: 32px;">
                    <img src="https://smven.com/Logo.1.png" alt="Smart Mate Ventures Logo" style="width: 140px; height: auto; margin-bottom: 12px;" />
                    <p style="margin: 4px 0 0; color: #6b7280; font-size: 14px;">Building the next generation of IT Engineers</p>
                </div>

                <h2 style="color: #111827; font-size: 22px; font-weight: 700; margin-bottom: 16px;">Fee Payment Completed! 🎓</h2>
                
                <p style="font-size: 16px; line-height: 1.6; color: #374151; margin-bottom: 24px;">
                    Hello ${safeName}, we are pleased to inform you that we have received your second installment payment of ₹4,720. Your program fees are now <strong>fully paid</strong>!
                </p>

                <div style="background-color: #f9fafb; border: 1px solid #f3f4f6; border-radius: 12px; padding: 24px; margin-bottom: 24px;">
                    <h3 style="margin-top: 0; color: #111827; font-size: 16px; font-weight: 600; margin-bottom: 16px;">Billing Summary:</h3>
                    <table style="width: 100%; font-size: 14px; border-collapse: collapse;">
                        <tr>
                            <td style="padding: 6px 0; color: #6b7280;">Program:</td>
                            <td style="padding: 6px 0; font-weight: 600; text-align: right; color: #111827;">${programConfig.shortTitle}</td>
                        </tr>
                        <tr>
                            <td style="padding: 6px 0; color: #6b7280;">Total Course Fee (excl. GST):</td>
                            <td style="padding: 6px 0; font-weight: 600; text-align: right; color: #111827;">₹11,000</td>
                        </tr>
                        <tr>
                            <td style="padding: 6px 0; color: #6b7280;">GST (18%):</td>
                            <td style="padding: 6px 0; font-weight: 600; text-align: right; color: #111827;">₹1,980</td>
                        </tr>
                        <tr>
                            <td style="padding: 6px 0; color: #6b7280;">Total Amount Paid:</td>
                            <td style="padding: 6px 0; font-weight: 600; text-align: right; color: #10b981;">₹12,980</td>
                        </tr>
                        <tr>
                            <td style="padding: 6px 0; color: #6b7280;">Outstanding Balance:</td>
                            <td style="padding: 6px 0; font-weight: 600; text-align: right; color: #10b981;">₹0 (Paid in Full)</td>
                        </tr>
                    </table>
                </div>

                <p style="font-size: 16px; line-height: 1.6; color: #374151; margin-bottom: 24px;">
                    All course benefits, including eligibility to claim your training certificate upon course completion, are now fully unlocked!
                </p>

                <p style="font-size: 14px; line-height: 1.6; color: #6b7280; margin-bottom: 0; border-top: 1px solid #f3f4f6; padding-top: 24px; text-align: center;">
                    Thank you for your prompt payment. We look forward to seeing your career growth!
                </p>
            </div>
        `
    };

    const config = {
        headers: {
            'Authorization': `Zoho-enczapikey ${apiKey}`,
            'Content-Type': 'application/json'
        }
    };

    axios.post(url, data, config)
        .then(response => {
            console.log(`✅ Second installment completion email sent to: ${maskEmail(email)}`);
        })
        .catch(error => {
            console.error('❌ Failed to send second installment completion email:', error.message);
        });
};

/**
 * Sends a reminder email for the second installment.
 */
export const sendSecondInstallmentReminderEmail = ({ name, email, program, paymentLinkUrl, dueDate, daysLeft }) => {
    const apiKey = process.env.ZEPTO_API_KEY;
    const fromEmail = process.env.FROM_EMAIL;

    if (!apiKey || !fromEmail) {
        console.error("❌ Email config missing: ZEPTO_API_KEY or FROM_EMAIL is not defined in .env");
        return;
    }

    const programConfig = getProgramConfig(program);
    const safeName = name || "Student";
    const url = 'https://api.zeptomail.in/v1.1/email';
    const formattedDate = new Date(dueDate).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
    });

    const isOverdue = daysLeft < 0;
    const subject = isOverdue 
        ? `⚠️ OVERDUE: Installment Payment for ${programConfig.shortTitle}`
        : `Reminder: Second Installment Due in ${daysLeft} days for ${programConfig.shortTitle}`;

    const reminderMessage = isOverdue
        ? `This is an urgent notice that your second installment payment of ₹4,720 is overdue. It was due on <strong>${formattedDate}</strong>.`
        : `This is a friendly reminder that your second installment payment of ₹4,720 is due in <strong>${daysLeft} days</strong> (on or before <strong>${formattedDate}</strong>).`;

    const data = {
        from: {
            address: fromEmail,
            name: "Smart Mate Ventures"
        },
        to: [
            {
                email_address: {
                    address: email,
                    name: safeName
                }
            }
        ],
        subject: subject,
        htmlbody: `
            <div style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 40px 20px; border: 1px solid #e5e7eb; border-radius: 16px; background-color: #ffffff; color: #1f2937;">
                <div style="text-align: center; margin-bottom: 32px;">
                    <img src="https://smven.com/Logo.1.png" alt="Smart Mate Ventures Logo" style="width: 140px; height: auto; margin-bottom: 12px;" />
                    <p style="margin: 4px 0 0; color: #6b7280; font-size: 14px;">Building the next generation of IT Engineers</p>
                </div>

                <h2 style="color: ${isOverdue ? '#ef4444' : '#111827'}; font-size: 22px; font-weight: 700; margin-bottom: 16px;">
                    ${isOverdue ? 'Overdue Payment Notice ⚠️' : 'Payment Reminder 🗓️'}
                </h2>
                
                <p style="font-size: 16px; line-height: 1.6; color: #374151; margin-bottom: 24px;">
                    Hello ${safeName}, ${reminderMessage}
                </p>

                <div style="background-color: #f9fafb; border: 1px solid #f3f4f6; border-radius: 12px; padding: 24px; margin-bottom: 24px;">
                    <h3 style="margin-top: 0; color: #111827; font-size: 16px; font-weight: 600; margin-bottom: 16px;">Installment Details:</h3>
                    <table style="width: 100%; font-size: 14px; border-collapse: collapse;">
                        <tr>
                            <td style="padding: 6px 0; color: #6b7280;">Program:</td>
                            <td style="padding: 6px 0; font-weight: 600; text-align: right; color: #111827;">${programConfig.shortTitle}</td>
                        </tr>
                        <tr>
                            <td style="padding: 6px 0; color: #6b7280;">Course Fee Due:</td>
                            <td style="padding: 6px 0; font-weight: 600; text-align: right; color: #111827;">₹4,000</td>
                        </tr>
                        <tr>
                            <td style="padding: 6px 0; color: #6b7280;">GST (18%):</td>
                            <td style="padding: 6px 0; font-weight: 600; text-align: right; color: #111827;">₹720</td>
                        </tr>
                        <tr>
                            <td style="padding: 6px 0; color: #6b7280;">Total Due Amount:</td>
                            <td style="padding: 6px 0; font-weight: 600; text-align: right; color: #ef4444;">₹4,720</td>
                        </tr>
                        <tr>
                            <td style="padding: 6px 0; color: #6b7280;">Due Date:</td>
                            <td style="padding: 6px 0; font-weight: 600; text-align: right; color: #ef4444;">${formattedDate}</td>
                        </tr>
                    </table>
                </div>

                <p style="font-size: 16px; line-height: 1.6; color: #374151; margin-bottom: 24px;">
                    Please click the link below to complete your second installment payment:
                </p>

                <div style="text-align: center; margin-bottom: 32px;">
                    <a href="${paymentLinkUrl}" target="_blank" style="background: linear-gradient(135deg, ${isOverdue ? '#ef4444, #dc2626' : '#2563eb, #1d4ed8'}); color: #ffffff; padding: 14px 28px; border-radius: 8px; text-decoration: none; font-weight: 600; font-size: 16px; display: inline-block; box-shadow: 0 4px 12px rgba(239, 68, 68, 0.2);">
                        Pay Installment (₹4,720)
                    </a>
                </div>

                <p style="font-size: 14px; line-height: 1.6; color: #6b7280; margin-bottom: 0; border-top: 1px solid #f3f4f6; padding-top: 24px; text-align: center;">
                    If you have already paid, please ignore this email. Contact support for any billing concerns.
                </p>
            </div>
        `
    };

    const config = {
        headers: {
            'Authorization': `Zoho-enczapikey ${apiKey}`,
            'Content-Type': 'application/json'
        }
    };

    axios.post(url, data, config)
        .then(response => {
            console.log(`✅ Installment reminder email sent to: ${maskEmail(email)}`);
        })
        .catch(error => {
            console.error('❌ Failed to send installment reminder email:', error.message);
        });
};

/**
 * Sends a course access notification email to a student.
 * 
 * @param {Object} params
 * @param {string} params.studentEmail - Student email address
 * @param {string} params.studentName - Student name
 * @param {string} params.courseName - Name of course granted
 * @param {string} params.courseId - MongoDB ID or slug of course
 * @param {Date|string} [params.accessTill] - Expiry date if applicable
 */
export const sendCourseAccessEmail = async ({ studentEmail, studentName, courseName, courseId, accessTill }) => {
    const apiKey = process.env.ZEPTO_API_KEY;
    const fromEmail = process.env.FROM_EMAIL;

    if (!apiKey || !fromEmail) {
        console.error("❌ Email config missing: ZEPTO_API_KEY or FROM_EMAIL is not defined in .env");
        throw new Error("Email credentials missing");
    }

    const safeName = studentName || studentEmail.split('@')[0] || "Student";
    const portalBaseUrl = process.env.STUDENT_PORTAL_URL || "https://student.smven.com";
    const courseUrl = `${portalBaseUrl.replace(/\/$/, '')}/course/${courseId}`;
    const url = 'https://api.zeptomail.in/v1.1/email';

    let expiryText = "Your course access has lifetime availability.";
    if (accessTill) {
        const formattedDate = new Date(accessTill).toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'long',
            year: 'numeric'
        });
        expiryText = `Your course access is available until <strong>${formattedDate}</strong>.`;
    }

    const data = {
        from: {
            address: fromEmail,
            name: "Smart Mate Ventures"
        },
        to: [
            {
                email_address: {
                    address: studentEmail,
                    name: safeName
                }
            }
        ],
        subject: `You now have access to ${courseName} — SMVEN`,
        htmlbody: `
            <div style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 40px 20px; border: 1px solid #e5e7eb; border-radius: 16px; background-color: #ffffff; color: #1f2937;">
                <!-- Logo Header -->
                <div style="text-align: center; margin-bottom: 32px;">
                    <img src="https://smven.com/Logo.1.png" alt="Smart Mate Ventures Logo" style="width: 140px; height: auto; margin-bottom: 12px;" />
                    <p style="margin: 4px 0 0; color: #6b7280; font-size: 14px;">Building the next generation of IT Engineers</p>
                </div>

                <h2 style="color: #111827; font-size: 22px; font-weight: 700; margin-bottom: 16px;">
                    Hi ${safeName},
                </h2>
                
                <p style="font-size: 16px; line-height: 1.6; color: #374151; margin-bottom: 24px;">
                    You now have access to <strong>${courseName}</strong> on the SMVEN Learning Portal.
                </p>

                <div style="background-color: #f9fafb; border: 1px solid #f3f4f6; border-radius: 12px; padding: 24px; margin-bottom: 24px;">
                    <h3 style="margin-top: 0; color: #111827; font-size: 16px; font-weight: 600; margin-bottom: 12px;">If this is your first login:</h3>
                    <ol style="margin: 0; padding-left: 20px; font-size: 14px; color: #4b5563; line-height: 1.8;">
                        <li>Open the Student Portal using the button below.</li>
                        <li>Enter your registered email address (<code>${studentEmail}</code>).</li>
                        <li>Verify your email using OTP.</li>
                        <li>Create your password.</li>
                    </ol>
                </div>

                <div style="text-align: center; margin-bottom: 32px;">
                    <a href="${courseUrl}" target="_blank" style="background: linear-gradient(135deg, #ff0064, #8b5cf6); color: #ffffff; padding: 14px 28px; border-radius: 8px; text-decoration: none; font-weight: 700; font-size: 16px; display: inline-block; box-shadow: 0 4px 12px rgba(255, 0, 100, 0.25);">
                        Access My Course
                    </a>
                </div>

                <p style="font-size: 14px; line-height: 1.6; color: #6b7280; margin-bottom: 24px; text-align: center;">
                    ${expiryText}
                </p>

                <hr style="border: 0; border-top: 1px solid #f3f4f6; margin: 32px 0;" />
                
                <div style="text-align: center;">
                    <p style="margin: 0; font-size: 16px; color: #111827; font-weight: 700;">Smart Mate Ventures</p>
                    <p style="margin: 4px 0 0; font-size: 14px; color: #6b7280;">Regards,<br/>SMVEN Team</p>
                </div>
            </div>
        `
    };

    const config = {
        headers: {
            'Authorization': `Zoho-enczapikey ${apiKey}`,
            'Content-Type': 'application/json'
        }
    };

    try {
        const response = await axios.post(url, data, config);
        console.log(`✅ Course access email sent successfully to: ${maskEmail(studentEmail)}`);
        return response.data;
    } catch (error) {
        console.error('❌ Failed to send course access email:');
        if (error.response) {
            console.error('ZeptoMail Error Data:', JSON.stringify(error.response.data, null, 2));
        } else {
            console.error('Error Message:', error.message);
        }
        throw error;
    }
};

const formatEmailDate = (value) => {
    if (!value) return "N/A";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "N/A";
    return d.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Kolkata",
    });
};

let testJobAssistanceEmailSender = null;

/**
 * Optional test override for Job Assistance ZeptoMail HTTP transport in isolated automated test suites.
 */
export function setJobAssistanceEmailSenderForTesting(mockSender) {
    testJobAssistanceEmailSender = typeof mockSender === "function" ? mockSender : null;
}

/**
 * Sends a Job Assistance transactional email via ZeptoMail API and awaits provider acknowledgement.
 * HTTP 2xx confirms PROVIDER_ACCEPTED (not final inbox delivery, which requires ZeptoMail webhooks).
 */
const sendJobAssistanceZeptoEmail = async ({ toEmail, toName, fromName = "Smart Mate Ventures", subject, htmlbody, logLabel }) => {
    const apiKey = (process.env.ZEPTO_API_KEY || "").trim();
    const fromEmail = (process.env.FROM_EMAIL || "").trim();

    if (!apiKey || !fromEmail || !toEmail) {
        const errorMessage = "Email configuration missing or recipient empty";
        console.warn(`⚠️ ${errorMessage} (${logLabel})`);
        return {
            success: false,
            status: "FAILED",
            httpStatus: null,
            providerRequestId: undefined,
            providerMessage: undefined,
            errorMessage,
            submittedAt: null,
            failedAt: new Date(),
        };
    }

    const url = "https://api.zeptomail.in/v1.1/email";
    const data = {
        from: { address: fromEmail, name: fromName },
        to: [{ email_address: { address: toEmail, name: toName || "Subscriber" } }],
        subject,
        htmlbody,
    };

    const timeoutMs = Number.parseInt(process.env.ZEPTO_TIMEOUT_MS || "8000", 10);
    const config = {
        timeout: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 8000,
        headers: {
            Authorization: `Zoho-enczapikey ${apiKey}`,
            "Content-Type": "application/json",
        },
    };

    const submittedAt = new Date();
    try {
        const response = testJobAssistanceEmailSender
            ? await testJobAssistanceEmailSender(url, data, config)
            : await axios.post(url, data, config);

        const httpStatus = response?.status || 200;
        const providerRequestId =
            response?.data?.request_id ||
            response?.data?.data?.[0]?.request_id ||
            response?.headers?.["x-request-id"] ||
            undefined;
        const providerMessage = response?.data?.message || "Accepted by ZeptoMail";
        const acceptedAt = new Date();

        if (httpStatus < 200 || httpStatus >= 300) {
            const errMsg = `ZeptoMail returned unexpected status ${httpStatus}`;
            console.error(`❌ ${logLabel} rejected (${httpStatus}): ${errMsg}`);
            return {
                success: false,
                status: "FAILED",
                httpStatus,
                providerRequestId,
                providerMessage,
                errorMessage: errMsg,
                submittedAt,
                failedAt: acceptedAt,
            };
        }

        console.log(
            `✅ ${logLabel} accepted by ZeptoMail (status: ${httpStatus}, reqId: ${providerRequestId || "n/a"}, to: ${maskEmail(toEmail)})`
        );
        return {
            success: true,
            status: "PROVIDER_ACCEPTED",
            httpStatus,
            providerRequestId,
            providerMessage,
            submittedAt,
            acceptedAt,
        };
    } catch (err) {
        const httpStatus = err?.response?.status ?? null;
        const providerRequestId =
            err?.response?.data?.request_id || err?.response?.data?.error?.request_id || undefined;
        const providerDetail =
            err?.response?.data?.message ||
            err?.response?.data?.error?.message ||
            err?.response?.data?.error?.details?.[0]?.message ||
            err?.message ||
            "ZeptoMail API request failed";
        const isTimeout = err?.code === "ECONNABORTED" || /timeout/i.test(String(providerDetail));
        const errorMessage = isTimeout ? `ZeptoMail timeout: ${providerDetail}` : String(providerDetail);

        console.error(
            `❌ Failed to send ${logLabel} (status: ${httpStatus ?? "network"}, timeout: ${isTimeout}): ${errorMessage}`
        );
        return {
            success: false,
            status: "FAILED",
            httpStatus,
            providerRequestId,
            errorMessage,
            isTimeout,
            submittedAt,
            failedAt: new Date(),
        };
    }
};

const SMVEN_WEBSITE_URL = "https://smven.com/";
const SMVEN_LOGO_HTTPS_URL = "https://smven.com/Logo.1.png";

const renderJobAssistanceBrandLogo = (width = 140) => `
    <a href="${SMVEN_WEBSITE_URL}" target="_blank" style="text-decoration: none; display: inline-block;">
        <img src="${SMVEN_LOGO_HTTPS_URL}" alt="Smart Mate Ventures (SMVEN) Logo" width="${width}" style="width: ${width}px; max-width: 100%; height: auto; display: block; border: 0; margin: 0 auto;" />
    </a>
`;

const renderJobAssistanceEmailFooter = () => `
    <hr style="border: 0; border-top: 1px solid #f3f4f6; margin: 24px 0 18px;" />
    <div style="text-align: center;">
        <div style="margin-bottom: 10px;">
            ${renderJobAssistanceBrandLogo(110)}
        </div>
        <p style="font-size: 12px; color: #9ca3af; margin: 0;">
            © ${new Date().getFullYear()} Smart Mate Ventures. All rights reserved.
        </p>
    </div>
`;

const formatJobAssistanceInr = (val) => {
    const num = Number(val);
    return Number.isFinite(num) ? num.toFixed(2) : "299.00";
};

const resolveJobAssistanceEmailPricing = ({ amount = 299, baseAmount, gstRate, gstAmount } = {}) => {
    const parsedAmount = Number(amount);
    const total = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 299;
    const totalPaise = Math.round(total * 100);
    const resolvedRate = Number.isFinite(Number(gstRate)) ? Number(gstRate) : 18;
    const hasExplicitBreakdown =
        baseAmount != null &&
        gstAmount != null &&
        Math.round((Number(baseAmount) + Number(gstAmount)) * 100) === totalPaise;

    const taxablePaise = hasExplicitBreakdown
        ? Math.round(Number(baseAmount) * 100)
        : resolvedRate > 0
        ? Math.round((totalPaise * 100) / (100 + resolvedRate))
        : totalPaise;
    const gstPaise = hasExplicitBreakdown ? Math.round(Number(gstAmount) * 100) : totalPaise - taxablePaise;

    return {
        baseAmount: Number((taxablePaise / 100).toFixed(2)),
        gstRate: resolvedRate,
        gstAmount: Number((gstPaise / 100).toFixed(2)),
        totalAmount: Number((totalPaise / 100).toFixed(2)),
        formattedBase: formatJobAssistanceInr(taxablePaise / 100),
        formattedGst: formatJobAssistanceInr(gstPaise / 100),
        formattedTotal: formatJobAssistanceInr(totalPaise / 100),
        hasGst: resolvedRate > 0 && gstPaise > 0,
    };
};

const renderJobAssistancePricingSummaryRows = (pricing, totalLabel = "Total Monthly Payment") => {
    if (!pricing.hasGst) {
        return `<p style="margin: 6px 0; font-size: 14px; color: #4b5563;"><strong>${totalLabel}:</strong> ₹${pricing.formattedTotal} / month</p>`;
    }
    return `
        <p style="margin: 6px 0; font-size: 14px; color: #111827;"><strong>${totalLabel}:</strong> ₹${pricing.formattedTotal} / month (Incl. ${pricing.gstRate}% GST)</p>
        <p style="margin: 4px 0; font-size: 12px; color: #6b7280;">Taxable Value: ₹${pricing.formattedBase} &middot; GST (${pricing.gstRate}%): ₹${pricing.formattedGst}</p>
    `;
};

/**
 * Sends a Job Assistance subscription activation/authorization confirmation email to the candidate.
 */
export const sendJobAssistanceConfirmationEmail = ({
    name,
    email,
    preferredRole,
    preferredLocation,
    receiptNumber,
    baseAmount,
    gstRate,
    gstAmount,
    amount = 299,
    subscriptionId,
    subscriptionStatus = "ACTIVE",
    nextBillingAt,
    currentPeriodEnd,
}) => {
    const pricing = resolveJobAssistanceEmailPricing({ amount, baseAmount, gstRate, gstAmount });
    const statusLabel = subscriptionStatus === "AUTHENTICATED" ? "Authorized (Activation Pending)" : "Active (AutoPay Enabled)";
    const manageUrl = `${process.env.ALLOWED_ORIGINS?.split(",")[0] || "https://smven.com"}/job-assistance?manage=1`;
    const htmlbody = `
        <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px; background-color: #ffffff;">
            <div style="text-align: center; margin-bottom: 24px;">
                <div style="margin-bottom: 12px;">
                    ${renderJobAssistanceBrandLogo(140)}
                </div>
                <h2 style="color: #111827; margin: 0; font-size: 24px; font-weight: 800;">SMVEN Job Assistance</h2>
                <p style="color: #ec4899; font-weight: 600; margin: 4px 0 0;">Monthly AutoPay Subscription Confirmed</p>
            </div>

            <p style="font-size: 16px; color: #374151; line-height: 1.6;">Hello <strong>${name}</strong>,</p>

            <p style="font-size: 15px; color: #4b5563; line-height: 1.6;">
                Thank you for subscribing to <strong>SMVEN Job Assistance</strong> at <strong>₹${pricing.formattedTotal}/month</strong>${pricing.hasGst ? ` (inclusive of ${pricing.gstRate}% GST)` : ""} (Monthly AutoPay). Your subscription is currently <strong>${statusLabel}</strong>.
            </p>

            <div style="background-color: #f9fafb; border-radius: 8px; padding: 18px; margin: 20px 0; border: 1px solid #e5e7eb;">
                <h3 style="margin: 0 0 12px 0; font-size: 15px; color: #111827; font-weight: 700; border-bottom: 1px solid #e5e7eb; padding-bottom: 8px;">Subscription Summary</h3>
                ${subscriptionId ? `<p style="margin: 6px 0; font-size: 14px; color: #4b5563;"><strong>Subscription ID:</strong> ${subscriptionId}</p>` : ""}
                <p style="margin: 6px 0; font-size: 14px; color: #4b5563;"><strong>Status:</strong> ${statusLabel}</p>
                ${renderJobAssistancePricingSummaryRows(pricing, "Total Monthly Payment")}
                <p style="margin: 6px 0; font-size: 14px; color: #4b5563;"><strong>Receipt Number:</strong> ${receiptNumber || "N/A"}</p>
                ${currentPeriodEnd ? `<p style="margin: 6px 0; font-size: 14px; color: #4b5563;"><strong>Current Period Ends:</strong> ${formatEmailDate(currentPeriodEnd)}</p>` : ""}
                ${nextBillingAt ? `<p style="margin: 6px 0; font-size: 14px; color: #4b5563;"><strong>Next Billing Date:</strong> ${formatEmailDate(nextBillingAt)}</p>` : ""}
                ${preferredRole && preferredRole !== "General / Not Specified" ? `<p style="margin: 6px 0; font-size: 14px; color: #4b5563;"><strong>Target Role:</strong> ${preferredRole}</p>` : ""}
                ${preferredLocation && preferredLocation !== "Not Specified" ? `<p style="margin: 6px 0; font-size: 14px; color: #4b5563;"><strong>Target Location:</strong> ${preferredLocation}</p>` : ""}
            </div>

            <h4 style="color: #111827; font-size: 15px; margin: 20px 0 8px 0;">What happens next?</h4>
            <ol style="font-size: 14px; color: #4b5563; line-height: 1.7; padding-left: 20px; margin: 0 0 20px 0;">
                <li>Our career team reviews your profile within 24 to 48 business hours.</li>
                <li>You will receive personalized guidance and relevant IT job opportunities via WhatsApp/Email.</li>
                <li>Your subscription renews automatically at ₹${pricing.formattedTotal}/month until you choose to cancel. <a href="${manageUrl}" style="color: #ec4899; font-weight: 600;">Manage / Cancel AutoPay</a> anytime.</li>
            </ol>

            <p style="font-size: 14px; color: #6b7280; line-height: 1.5; margin-bottom: 24px;">
                Questions? Contact us at <a href="mailto:notify@smven.com" style="color: #ec4899; text-decoration: none;">notify@smven.com</a> or message our WhatsApp support.
            </p>

            ${renderJobAssistanceEmailFooter()}
        </div>
    `;

    return sendJobAssistanceZeptoEmail({
        toEmail: email,
        toName: name,
        subject: `Your SMVEN Job Assistance Subscription is Confirmed! (₹${pricing.formattedTotal}/month)`,
        htmlbody,
        logLabel: "Job assistance confirmation email",
    });
};

/**
 * Sends a monthly recurring renewal confirmation email.
 */
export const sendJobAssistanceRenewalEmail = ({
    name,
    email,
    subscriptionId,
    paymentId,
    baseAmount,
    gstRate,
    gstAmount,
    amount = 299,
    paidCyclesCount,
    currentPeriodEnd,
    nextBillingAt,
}) => {
    const pricing = resolveJobAssistanceEmailPricing({ amount, baseAmount, gstRate, gstAmount });
    const manageUrl = `${process.env.ALLOWED_ORIGINS?.split(",")[0] || "https://smven.com"}/job-assistance?manage=1`;
    const htmlbody = `
        <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px; background-color: #ffffff;">
            <div style="text-align: center; margin-bottom: 20px;">
                <div style="margin-bottom: 12px;">
                    ${renderJobAssistanceBrandLogo(140)}
                </div>
                <h2 style="color: #111827; margin: 0; font-size: 22px; font-weight: 800;">SMVEN Job Assistance Renewal</h2>
                <p style="color: #10b981; font-weight: 600; margin: 4px 0 0;">Monthly AutoPay Payment Successful</p>
            </div>
            <p style="font-size: 15px; color: #374151;">Hello <strong>${name}</strong>,</p>
            <p style="font-size: 14px; color: #4b5563; line-height: 1.6;">
                Your monthly AutoPay payment of <strong>₹${pricing.formattedTotal}</strong>${pricing.hasGst ? ` (inclusive of ${pricing.gstRate}% GST)` : ""} for <strong>SMVEN Job Assistance</strong> has been successfully processed. Your subscription remains <strong>Active</strong>.
            </p>
            <div style="background-color: #f9fafb; border-radius: 8px; padding: 16px; margin: 18px 0; border: 1px solid #e5e7eb;">
                <p style="margin: 6px 0; font-size: 14px; color: #4b5563;"><strong>Subscription ID:</strong> ${subscriptionId || "N/A"}</p>
                <p style="margin: 6px 0; font-size: 14px; color: #4b5563;"><strong>Payment ID:</strong> ${paymentId || "N/A"}</p>
                ${renderJobAssistancePricingSummaryRows(pricing, "Total Monthly Charged")}
                ${paidCyclesCount ? `<p style="margin: 6px 0; font-size: 14px; color: #4b5563;"><strong>Billing Cycle:</strong> Month #${paidCyclesCount}</p>` : ""}
                <p style="margin: 6px 0; font-size: 14px; color: #4b5563;"><strong>Subscription Status:</strong> Active</p>
                ${currentPeriodEnd ? `<p style="margin: 6px 0; font-size: 14px; color: #4b5563;"><strong>Current Period Ends:</strong> ${formatEmailDate(currentPeriodEnd)}</p>` : ""}
                ${nextBillingAt ? `<p style="margin: 6px 0; font-size: 14px; color: #4b5563;"><strong>Next Renewal Date:</strong> ${formatEmailDate(nextBillingAt)}</p>` : ""}
            </div>
            <p style="font-size: 13px; color: #6b7280;">
                Need to view billing cycles or cancel? <a href="${manageUrl}" style="color: #ec4899; font-weight: 600;">Manage / Cancel AutoPay</a>
            </p>
            ${renderJobAssistanceEmailFooter()}
        </div>
    `;

    return sendJobAssistanceZeptoEmail({
        toEmail: email,
        toName: name,
        subject: `SMVEN Job Assistance Renewed — ₹${pricing.formattedTotal} Charged`,
        htmlbody,
        logLabel: "Job assistance renewal email",
    });
};

/**
 * Sends a notification when a recurring payment fails or subscription is pending/halted.
 */
export const sendJobAssistancePaymentFailedEmail = ({
    name,
    email,
    subscriptionId,
    subscriptionStatus = "PENDING",
    baseAmount,
    gstRate,
    gstAmount,
    amount = 299,
    failureReason,
    shortUrl,
}) => {
    const pricing = resolveJobAssistanceEmailPricing({ amount, baseAmount, gstRate, gstAmount });
    const isHalted = subscriptionStatus === "HALTED";
    const manageUrl = `${process.env.ALLOWED_ORIGINS?.split(",")[0] || "https://smven.com"}/job-assistance?manage=1`;
    const htmlbody = `
        <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #fecaca; border-radius: 12px; background-color: #ffffff;">
            <div style="text-align: center; margin-bottom: 20px;">
                <div style="margin-bottom: 12px;">
                    ${renderJobAssistanceBrandLogo(140)}
                </div>
                <h2 style="color: #111827; margin: 0; font-size: 22px; font-weight: 800;">Action Required: Payment Issue</h2>
                <p style="color: #dc2626; font-weight: 600; margin: 4px 0 0;">SMVEN Job Assistance (₹${pricing.formattedTotal}/month)</p>
            </div>
            <p style="font-size: 15px; color: #374151;">Hello <strong>${name}</strong>,</p>
            <p style="font-size: 14px; color: #4b5563; line-height: 1.6;">
                We could not collect your recurring monthly payment of <strong>₹${pricing.formattedTotal}</strong>${pricing.hasGst ? ` (inclusive of ${pricing.gstRate}% GST)` : ""} for SMVEN Job Assistance.
                ${isHalted
                    ? "Automatic retry attempts have been exhausted and your subscription is now <strong>Halted</strong>. Job assistance services are temporarily paused until the due invoice is cleared."
                    : "Your subscription is currently in <strong>Pending</strong> state while Razorpay automatically retries the collection."}
            </p>
            <div style="background-color: #fef2f2; border-radius: 8px; padding: 16px; margin: 18px 0; border: 1px solid #fecaca;">
                <p style="margin: 6px 0; font-size: 14px; color: #4b5563;"><strong>Subscription ID:</strong> ${subscriptionId || "N/A"}</p>
                ${renderJobAssistancePricingSummaryRows(pricing, "Total Monthly Plan")}
                <p style="margin: 6px 0; font-size: 14px; color: #4b5563;"><strong>Subscription Status:</strong> ${subscriptionStatus}</p>
                ${failureReason ? `<p style="margin: 6px 0; font-size: 14px; color: #991b1b;"><strong>Reason:</strong> ${failureReason}</p>` : ""}
            </div>
            ${shortUrl ? `
            <div style="text-align: center; margin: 22px 0;">
                <a href="${shortUrl}" target="_blank" style="background: linear-gradient(135deg, #ec4899, #f97316); color: #ffffff; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: 700; display: inline-block;">
                    Update Payment Method / Resolve Payment
                </a>
            </div>` : ""}
            <p style="font-size: 13px; color: #6b7280;">
                You can also <a href="${manageUrl}" style="color: #ec4899; font-weight: 600;">Manage / Cancel AutoPay</a> anytime on SMVEN.
            </p>
            ${renderJobAssistanceEmailFooter()}
        </div>
    `;

    return sendJobAssistanceZeptoEmail({
        toEmail: email,
        toName: name,
        subject: isHalted
            ? "SMVEN Job Assistance Halted — Payment Failed"
            : `Payment Failed for SMVEN Job Assistance (₹${pricing.formattedTotal}/month)`,
        htmlbody,
        logLabel: "Job assistance failed payment email",
    });
};

/**
 * Sends a confirmation email when a Job Assistance subscription is cancelled or scheduled for cancellation.
 */
export const sendJobAssistanceCancelledEmail = ({
    name,
    email,
    subscriptionId,
    subscriptionStatus = "CANCELLED",
    cancelAtCycleEnd = false,
    currentPeriodEnd,
    cancelledAt,
    baseAmount,
    gstRate,
    gstAmount,
    amount = 299,
}) => {
    const pricing = resolveJobAssistanceEmailPricing({ amount, baseAmount, gstRate, gstAmount });
    const isScheduled = cancelAtCycleEnd && subscriptionStatus !== "CANCELLED";
    const manageUrl = `${process.env.ALLOWED_ORIGINS?.split(",")[0] || "https://smven.com"}/job-assistance?manage=1`;
    const statusText = isScheduled
        ? `Cancellation Scheduled (Active until ${formatEmailDate(currentPeriodEnd)})`
        : "Cancelled";
    const htmlbody = `
        <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px; background-color: #ffffff;">
            <div style="text-align: center; margin-bottom: 20px;">
                <div style="margin-bottom: 12px;">
                    ${renderJobAssistanceBrandLogo(140)}
                </div>
                <h2 style="color: #111827; margin: 0; font-size: 22px; font-weight: 800;">SMVEN Job Assistance</h2>
                <p style="color: #6b7280; font-weight: 600; margin: 4px 0 0;">Subscription Cancellation Confirmation</p>
            </div>
            <p style="font-size: 15px; color: #374151;">Hello <strong>${name}</strong>,</p>
            <p style="font-size: 14px; color: #4b5563; line-height: 1.6;">
                ${isScheduled
                    ? `We have confirmed your cancellation request for SMVEN Job Assistance (₹${pricing.formattedTotal}/month). You will retain access until the end of your current billing period on <strong>${formatEmailDate(currentPeriodEnd)}</strong>, and no further charges will be made.`
                    : `Your SMVEN Job Assistance (₹${pricing.formattedTotal}/month) subscription has been <strong>cancelled</strong>. No further recurring charges will be collected.`}
            </p>
            <div style="background-color: #f9fafb; border-radius: 8px; padding: 16px; margin: 18px 0; border: 1px solid #e5e7eb;">
                <p style="margin: 6px 0; font-size: 14px; color: #4b5563;"><strong>Subscription ID:</strong> ${subscriptionId || "N/A"}</p>
                ${renderJobAssistancePricingSummaryRows(pricing, "Billing Plan")}
                <p style="margin: 6px 0; font-size: 14px; color: #4b5563;"><strong>Status:</strong> ${statusText}</p>
                ${currentPeriodEnd ? `<p style="margin: 6px 0; font-size: 14px; color: #4b5563;"><strong>Access Valid Until:</strong> ${formatEmailDate(currentPeriodEnd)}</p>` : ""}
                ${cancelledAt ? `<p style="margin: 6px 0; font-size: 14px; color: #4b5563;"><strong>Cancelled On:</strong> ${formatEmailDate(cancelledAt)}</p>` : ""}
            </div>
            <p style="font-size: 13px; color: #6b7280;">
                Need to inspect your subscription history or re-subscribe? Visit <a href="${manageUrl}" style="color: #ec4899; font-weight: 600;">Manage / Cancel AutoPay</a>.
            </p>
            ${renderJobAssistanceEmailFooter()}
        </div>
    `;

    return sendJobAssistanceZeptoEmail({
        toEmail: email,
        toName: name,
        subject: isScheduled
            ? "SMVEN Job Assistance Cancellation Scheduled"
            : "SMVEN Job Assistance Subscription Cancelled",
        htmlbody,
        logLabel: "Job assistance cancellation email",
    });
};

/**
 * Sends a one-time Email OTP for accountless Job Assistance AutoPay subscription management via ZeptoMail.
 */
export const sendJobAssistanceManageOtpEmail = ({ email, otp }) => {
    const htmlbody = `
        <div style="font-family: 'Inter', 'Segoe UI', sans-serif; max-width: 600px; margin: 0 auto; padding: 32px 24px; border: 1px solid #e5e7eb; border-radius: 14px; background-color: #ffffff; color: #1f2937;">
            <div style="text-align: center; margin-bottom: 16px;">
                ${renderJobAssistanceBrandLogo(140)}
            </div>
            <h2 style="color: #111827; font-size: 20px; font-weight: 800; margin: 0 0 12px 0;">SMVEN Job Assistance — Manage / Cancel AutoPay</h2>
            <p style="font-size: 14px; line-height: 1.6; color: #4b5563; margin-bottom: 20px;">
                Use the one-time verification code below to access and manage your ₹299/month (including 18% GST) AutoPay subscription:
            </p>
            <div style="background-color: #f9fafb; border: 1px solid #e5e7eb; border-radius: 10px; padding: 18px; text-align: center; margin-bottom: 20px;">
                <span style="font-family: monospace; font-size: 28px; font-weight: 800; letter-spacing: 6px; color: #ec4899;">${otp}</span>
            </div>
            <p style="font-size: 13px; color: #6b7280; margin: 0;">
                This OTP expires in 5 minutes and is single-use. Never share this code with anyone.
            </p>
            ${renderJobAssistanceEmailFooter()}
        </div>
    `;

    return sendJobAssistanceZeptoEmail({
        toEmail: email,
        toName: "Subscriber",
        subject: `${otp} is your SMVEN Job Assistance verification code`,
        htmlbody,
        logLabel: "Job assistance management Email OTP",
    });
};

/**
 * Sends an admin alert email when a new Job Assistance registration is paid/activated.
 */
export const sendJobAssistanceAdminEmail = ({ name, email, phone, workingProfile, experience, preferredRole, preferredLocation, receiptNumber, baseAmount, gstRate, gstAmount, amount = 299, resumeKey, subscriptionId, subscriptionStatus }) => {
    const adminEmail = (process.env.ADMIN_EMAIL || "").trim();

    if (!adminEmail) {
        console.warn("⚠️ Email config missing for admin notification");
        return Promise.resolve({
            success: false,
            status: "FAILED",
            httpStatus: null,
            errorMessage: "ADMIN_EMAIL is not configured",
            failedAt: new Date(),
        });
    }

    const pricing = resolveJobAssistanceEmailPricing({ amount, baseAmount, gstRate, gstAmount });
    const htmlbody = `
        <div style="font-family: sans-serif; max-width: 600px; padding: 20px; border: 1px solid #e5e7eb; border-radius: 8px;">
            <h3 style="color: #111827; margin-top: 0;">New Job Assistance Monthly AutoPay (₹${pricing.formattedTotal}/month)</h3>
            <p><strong>Candidate:</strong> ${name}</p>
            <p><strong>Email:</strong> ${email}</p>
            <p><strong>Phone:</strong> ${phone}</p>
            <p><strong>Working Profile:</strong> ${workingProfile}</p>
            <p><strong>Experience:</strong> ${experience}</p>
            <p><strong>Preferred Role:</strong> ${preferredRole}</p>
            <p><strong>Preferred Location:</strong> ${preferredLocation}</p>
            ${pricing.hasGst ? `<p><strong>Fee Breakdown:</strong> ₹${pricing.formattedTotal}/month (Taxable ₹${pricing.formattedBase} + ${pricing.gstRate}% GST ₹${pricing.formattedGst})</p>` : `<p><strong>Amount:</strong> ₹${pricing.formattedTotal}/month</p>`}
            ${subscriptionId ? `<p><strong>Subscription ID:</strong> ${subscriptionId}</p>` : ""}
            ${subscriptionStatus ? `<p><strong>Subscription Status:</strong> ${subscriptionStatus}</p>` : ""}
            <p><strong>Receipt:</strong> ${receiptNumber || 'N/A'}</p>
            <p><strong>Resume Key:</strong> ${resumeKey || 'Not uploaded / Optional'}</p>
            <p><strong>Time:</strong> ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</p>
        </div>
    `;

    return sendJobAssistanceZeptoEmail({
        toEmail: adminEmail,
        toName: "SMVEN Admin",
        fromName: "SMVEN System",
        subject: `🚨 New Job Assistance Subscription (${subscriptionStatus || "ACTIVE"}): ${name}`,
        htmlbody,
        logLabel: "Admin Job Assistance alert",
    });
};
