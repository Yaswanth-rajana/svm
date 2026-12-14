import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import Navbar from '../components/layout/Navbar';
import AnnouncementBar from '../components/layout/AnnouncementBar';
import Footer from '../components/layout/Footer';
import LeadModal from '../components/ui/LeadModal';
import WhatsAppFloat from '../components/ui/WhatsAppFloat';

const PAGE_TITLE = 'Privacy Policy | SMVEN';
const PAGE_DESCRIPTION =
  'Read the Privacy Policy of SMVEN (Smart Mate Ventures), detailing how personal, career, training, payment, and usage information is collected, used, and protected.';

export default function PrivacyPolicy() {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    document.title = PAGE_TITLE;

    let metaDescription = document.querySelector('meta[name="description"]');
    if (!metaDescription) {
      metaDescription = document.createElement('meta');
      metaDescription.name = 'description';
      document.head.appendChild(metaDescription);
    }
    metaDescription.content = PAGE_DESCRIPTION;
  }, []);

  const linkClass =
    'text-pink-400 hover:text-pink-300 underline underline-offset-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-500 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0f14] rounded transition-colors';

  return (
    <div className="min-h-screen bg-black text-white flex flex-col font-sans selection:bg-pink-500 selection:text-white">
      <header className="fixed top-0 left-0 right-0 z-[100] flex flex-col w-full">
        <Navbar />
        <AnnouncementBar />
      </header>

      <main className="flex-grow pt-[112px] md:pt-[116px] flex flex-col justify-between relative overflow-hidden">
        {/* Subtle ambient background accents */}
        <div className="absolute top-0 left-0 w-full h-full pointer-events-none">
          <div className="absolute top-[-5%] left-[-10%] w-[420px] h-[420px] bg-purple-900/15 blur-[140px] rounded-full" />
          <div className="absolute bottom-[10%] right-[-10%] w-[420px] h-[420px] bg-orange-900/10 blur-[140px] rounded-full" />
        </div>

        <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 lg:py-16 relative z-10">
          {/* Back to Home navigation */}
          <div className="mb-6 sm:mb-8">
            <Link
              to="/"
              aria-label="Back to SMVEN Home"
              className="inline-flex items-center gap-2 text-sm font-semibold text-gray-300 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 hover:border-pink-500/40 px-4 py-2 rounded-full transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-500 focus-visible:ring-offset-2 focus-visible:ring-offset-black"
            >
              <ArrowLeft className="w-4 h-4 text-pink-400" aria-hidden="true" />
              <span>Back to Home</span>
            </Link>
          </div>

          <article
            aria-labelledby="privacy-policy-heading"
            className="bg-[#0b0f14]/95 border border-white/10 rounded-2xl sm:rounded-3xl p-6 sm:p-10 lg:p-12 shadow-2xl"
          >
            {/* Document Header */}
            <header className="border-b border-white/10 pb-6 sm:pb-8 mb-8 sm:mb-10">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-pink-500/10 border border-pink-500/30 text-pink-300 text-xs font-semibold tracking-wider uppercase mb-4">
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>PRIVACY POLICY OF SMVEN</span>
              </div>

              <h1
                id="privacy-policy-heading"
                className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold tracking-tight text-white leading-tight mb-5"
              >
                Privacy Policy
              </h1>

              <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm text-gray-300">
                <div className="flex items-center gap-2">
                  <dt className="font-semibold text-white">Effective Date:</dt>
                  <dd>01 December 2026</dd>
                </div>
                <div className="flex items-center gap-2">
                  <dt className="font-semibold text-white">Last Updated:</dt>
                  <dd>14 December 2026</dd>
                </div>
              </dl>
            </header>

            {/* Legal Sections */}
            <div className="space-y-9 sm:space-y-11 text-[15px] sm:text-base text-gray-200 leading-relaxed">
              {/* 1. Introduction */}
              <section aria-labelledby="section-1" className="space-y-4">
                <h2 id="section-1" className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                  1. Introduction
                </h2>
                <p>
                  Welcome to <strong className="text-white font-semibold">SMVEN (Smart Mate Ventures)</strong>.
                </p>
                <p>
                  At SMVEN, we respect your privacy and are committed to protecting your personal information. This
                  Privacy Policy explains how we collect, use, store, process, disclose and protect information when you
                  visit our website, use our services, participate in our training programs or interact with our team.
                </p>
                <p>
                  SMVEN aims to create an ecosystem that connects individuals with learning, practical skills, career
                  guidance, mentorship and professional opportunities, while helping organizations’ identify and engage
                  with capable professionals.
                </p>
                <p>
                  This policy applies to visitors, students, learners, job seekers, trainers, mentors, employers,
                  corporate clients and other individuals who interact with SMVEN.
                </p>
                <div className="pt-1 space-y-1 text-gray-200">
                  <p>
                    <strong className="text-white font-semibold">Website:</strong>{' '}
                    <a
                      href="https://smven.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className={linkClass}
                    >
                      https://smven.com
                    </a>
                  </p>
                  <p>
                    <strong className="text-white font-semibold">Contact:</strong>{' '}
                    <a href="mailto:hello@smven.com" className={linkClass}>
                      hello@smven.com
                    </a>
                  </p>
                </div>
              </section>

              {/* 2. Information We Collect */}
              <section aria-labelledby="section-2" className="space-y-5 pt-6 border-t border-white/10">
                <h2 id="section-2" className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                  2. Information We Collect
                </h2>
                <p>
                  Depending on how you interact with SMVEN, we may collect the following categories of information.
                </p>

                <div className="space-y-3">
                  <h3 className="text-lg font-semibold text-white">A. Personal Information</h3>
                  <ul className="list-disc pl-6 space-y-1.5 text-gray-200 marker:text-pink-400">
                    <li>Full name</li>
                    <li>Email address</li>
                    <li>Mobile number</li>
                    <li>City, state and country</li>
                    <li>Professional or educational background</li>
                    <li>Other information you voluntarily provide through our forms or communications</li>
                  </ul>
                </div>

                <div className="space-y-3">
                  <h3 className="text-lg font-semibold text-white">B. Professional and Career Information</h3>
                  <ul className="list-disc pl-6 space-y-1.5 text-gray-200 marker:text-pink-400">
                    <li>Resume or CV</li>
                    <li>Educational qualifications</li>
                    <li>Work experience</li>
                    <li>Technical skills and certifications</li>
                    <li>Career interests and job preferences</li>
                    <li>Employment history</li>
                    <li>Portfolio, projects and professional achievements</li>
                    <li>Interview preparation and assessment information</li>
                  </ul>
                </div>

                <div className="space-y-3">
                  <h3 className="text-lg font-semibold text-white">C. Training and Learning Information</h3>
                  <ul className="list-disc pl-6 space-y-1.5 text-gray-200 marker:text-pink-400">
                    <li>Course registrations and enrolments</li>
                    <li>Training attendance and participation</li>
                    <li>Assessment and examination results</li>
                    <li>Lab activities and practical performance</li>
                    <li>Learning progress and feedback</li>
                    <li>Training completion records and certificates</li>
                  </ul>
                </div>

                <div className="space-y-3">
                  <h3 className="text-lg font-semibold text-white">D. Payment and Transaction Information</h3>
                  <p>When you purchase a course, training program or other service, we may collect:</p>
                  <ul className="list-disc pl-6 space-y-1.5 text-gray-200 marker:text-pink-400">
                    <li>Payment transaction references</li>
                    <li>Billing information</li>
                    <li>Invoice details</li>
                    <li>Payment status and transaction history</li>
                  </ul>
                  <p>
                    Payments may be processed through third-party payment service providers. SMVEN does not intend to
                    store complete card numbers, CVV codes or banking passwords on its systems.
                  </p>
                </div>

                <div className="space-y-3">
                  <h3 className="text-lg font-semibold text-white">E. Technical and Usage Information</h3>
                  <p>When you access our website, certain information may be collected automatically, including:</p>
                  <ul className="list-disc pl-6 space-y-1.5 text-gray-200 marker:text-pink-400">
                    <li>IP address</li>
                    <li>Browser and device information</li>
                    <li>Operating system</li>
                    <li>Pages visited</li>
                    <li>Website interaction and navigation data</li>
                    <li>Approximate location derived from technical information</li>
                    <li>Cookies and similar technologies</li>
                  </ul>
                </div>
              </section>

              {/* 3. How We Use Your Information */}
              <section aria-labelledby="section-3" className="space-y-4 pt-6 border-t border-white/10">
                <h2 id="section-3" className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                  3. How We Use Your Information
                </h2>
                <p>SMVEN may use your information for the following purposes:</p>
                <ol className="list-decimal pl-6 space-y-2 text-gray-200 marker:text-pink-400 marker:font-semibold">
                  <li>To register users and manage accounts.</li>
                  <li>To provide IT training, courses, workshops and learning resources.</li>
                  <li>To deliver mentorship, counselling and career guidance.</li>
                  <li>To evaluate learning progress, assessments and practical skills.</li>
                  <li>To create and maintain professional or learner profiles.</li>
                  <li>To communicate relevant career opportunities, vacancies and recruitment information.</li>
                  <li>
                    To connect suitable professionals with employers or recruitment partners, where applicable and
                    authorized.
                  </li>
                  <li>To respond to enquiries and provide customer support.</li>
                  <li>To process payments, registrations and invoices.</li>
                  <li>To improve our website, services and user experience.</li>
                  <li>To send service updates, announcements and promotional communications where permitted.</li>
                  <li>To prevent fraud, misuse, unauthorized access and security incidents.</li>
                  <li>To comply with applicable legal and regulatory requirements.</li>
                </ol>
                <p>
                  We will use personal information only for specified, lawful purposes and in accordance with applicable
                  requirements.
                </p>
              </section>

              {/* 4. Sharing of Personal Information */}
              <section aria-labelledby="section-4" className="space-y-5 pt-6 border-t border-white/10">
                <h2 id="section-4" className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                  4. Sharing of Personal Information
                </h2>
                <p>SMVEN does not sell personal information to third parties.</p>
                <p>
                  We may share relevant information with the following categories of recipients when necessary for the
                  purposes described in this policy:
                </p>

                <div className="space-y-2">
                  <h3 className="text-lg font-semibold text-white">A. Training and Technology Partners</h3>
                  <p>
                    We may work with trainers, mentors, instructors, laboratory providers and technology partners to
                    deliver training and related services.
                  </p>
                </div>

                <div className="space-y-2">
                  <h3 className="text-lg font-semibold text-white">B. Employers and Recruitment Partners</h3>
                  <p>
                    Where a user chooses to participate in career or recruitment opportunities, relevant professional
                    information may be shared with prospective employers, recruiters or hiring partners with appropriate
                    authorization.
                  </p>
                </div>

                <div className="space-y-3">
                  <h3 className="text-lg font-semibold text-white">C. Service Providers</h3>
                  <p>We may use third-party providers for:</p>
                  <ul className="list-disc pl-6 space-y-1.5 text-gray-200 marker:text-pink-400">
                    <li>Website hosting and infrastructure</li>
                    <li>Payment processing</li>
                    <li>Email and communication services</li>
                    <li>Learning management systems</li>
                    <li>Video conferencing</li>
                    <li>Analytics and website performance</li>
                    <li>Customer relationship management</li>
                    <li>Cloud storage and security</li>
                  </ul>
                </div>

                <div className="space-y-2">
                  <h3 className="text-lg font-semibold text-white">D. Legal and Regulatory Authorities</h3>
                  <p>
                    We may disclose information when required by applicable law, a valid legal process or a lawful
                    request from an authorized authority.
                  </p>
                </div>

                <p>
                  Where third parties process personal information on our behalf, we will seek to ensure that appropriate
                  contractual and security safeguards are in place.
                </p>
              </section>

              {/* 5. Cookies and Tracking Technologies */}
              <section aria-labelledby="section-5" className="space-y-4 pt-6 border-t border-white/10">
                <h2 id="section-5" className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                  5. Cookies and Tracking Technologies
                </h2>
                <p>Our website may use cookies and similar technologies to:</p>
                <ul className="list-disc pl-6 space-y-1.5 text-gray-200 marker:text-pink-400">
                  <li>Maintain website functionality</li>
                  <li>Remember user preferences</li>
                  <li>Understand website traffic and usage</li>
                  <li>Improve website performance</li>
                  <li>Measure marketing and advertising effectiveness</li>
                </ul>
                <p>
                  You may control cookies through your browser settings. Disabling certain cookies may affect some
                  website features.
                </p>
                <p>
                  Where required, we will obtain appropriate consent before using non-essential cookies or tracking
                  technologies.
                </p>
              </section>

              {/* 6. Data Security */}
              <section aria-labelledby="section-6" className="space-y-4 pt-6 border-t border-white/10">
                <h2 id="section-6" className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                  6. Data Security
                </h2>
                <p>
                  SMVEN takes reasonable technical and organizational measures to protect personal information against:
                </p>
                <ul className="list-disc pl-6 space-y-1.5 text-gray-200 marker:text-pink-400">
                  <li>Unauthorized access</li>
                  <li>Accidental loss</li>
                  <li>Misuse</li>
                  <li>Disclosure</li>
                  <li>Alteration</li>
                  <li>Destruction</li>
                </ul>
                <p>
                  These measures may include access controls, authentication, secure hosting, restricted permissions and
                  other appropriate safeguards.
                </p>
                <p>
                  However, no internet transmission or electronic storage method can be guaranteed to be completely
                  secure.
                </p>
              </section>

              {/* 7. Data Retention */}
              <section aria-labelledby="section-7" className="space-y-4 pt-6 border-t border-white/10">
                <h2 id="section-7" className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                  7. Data Retention
                </h2>
                <p>
                  We retain personal information only for as long as reasonably necessary to fulfil the purposes for
                  which it was collected, provide our services, maintain relevant records and comply with applicable legal
                  obligations.
                </p>
                <p>Retention periods may vary depending on:</p>
                <ul className="list-disc pl-6 space-y-1.5 text-gray-200 marker:text-pink-400">
                  <li>Training and enrolment requirements</li>
                  <li>Account activity</li>
                  <li>Financial and tax record requirements</li>
                  <li>Recruitment and employment-related requirements</li>
                  <li>Legal obligations</li>
                  <li>Dispute resolution and security requirements</li>
                </ul>
                <p>
                  When information is no longer required, we will take appropriate steps to delete or anonymize it,
                  subject to applicable legal retention requirements.
                </p>
              </section>

              {/* 8. Your Privacy Rights */}
              <section aria-labelledby="section-8" className="space-y-4 pt-6 border-t border-white/10">
                <h2 id="section-8" className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                  8. Your Privacy Rights
                </h2>
                <p>Subject to applicable law, you may have the right to:</p>
                <ul className="list-disc pl-6 space-y-1.5 text-gray-200 marker:text-pink-400">
                  <li>Request information about personal data processed by SMVEN.</li>
                  <li>Request correction of inaccurate or incomplete personal information.</li>
                  <li>Request deletion of personal information where applicable.</li>
                  <li>Withdraw consent for processing where processing is based on consent.</li>
                  <li>Raise a grievance regarding the handling of your personal information.</li>
                  <li>Exercise other rights available under applicable data protection laws.</li>
                </ul>
                <p>
                  To submit a request, contact us at{' '}
                  <a href="mailto:hello@smven.com" className={linkClass}>
                    hello@smven.com
                  </a>
                  .
                </p>
                <p>We may request reasonable information to verify your identity before processing a request.</p>
                <p>
                  Withdrawal of consent does not affect the lawfulness of processing carried out before withdrawal.
                  Certain information may need to be retained where required by law.
                </p>
              </section>

              {/* 9. Third-Party Websites and Services */}
              <section aria-labelledby="section-9" className="space-y-4 pt-6 border-t border-white/10">
                <h2 id="section-9" className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                  9. Third-Party Websites and Services
                </h2>
                <p>Our website may contain links to external websites, platforms or services.</p>
                <p>
                  These third-party services operate under their own privacy policies and terms. SMVEN is not
                  responsible for the privacy practices, content or security of external websites.
                </p>
                <p>
                  We encourage users to review the privacy policies of third-party services before sharing personal
                  information with them.
                </p>
              </section>

              {/* 10. Marketing and Communication */}
              <section aria-labelledby="section-10" className="space-y-4 pt-6 border-t border-white/10">
                <h2 id="section-10" className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                  10. Marketing and Communication
                </h2>
                <p>SMVEN may contact users regarding:</p>
                <ul className="list-disc pl-6 space-y-1.5 text-gray-200 marker:text-pink-400">
                  <li>Training programs and course updates</li>
                  <li>Webinars and workshops</li>
                  <li>Career opportunities</li>
                  <li>Mentorship programs</li>
                  <li>Industry updates</li>
                  <li>Relevant services and promotional offers</li>
                </ul>
                <p>
                  You may opt out of promotional communications by using the unsubscribe facility where available or
                  contacting{' '}
                  <a href="mailto:hello@smven.com" className={linkClass}>
                    hello@smven.com
                  </a>
                  .
                </p>
                <p>
                  Important service-related communications, such as enrolment confirmations, payment updates and course
                  notifications, may still be sent where necessary.
                </p>
              </section>

              {/* 11. Children's Privacy */}
              <section aria-labelledby="section-11" className="space-y-4 pt-6 border-t border-white/10">
                <h2 id="section-11" className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                  11. Children&apos;s Privacy
                </h2>
                <p>
                  SMVEN&apos;s services are primarily intended for individuals who are eligible to use the relevant
                  services under applicable law.
                </p>
                <p>
                  We do not knowingly process children&apos;s personal data without obtaining the consent and
                  implementing the safeguards required by applicable law.
                </p>
                <p>
                  If you believe that a child has provided personal information to us without the required
                  authorization, please contact us so that we can review the matter and take appropriate action.
                </p>
              </section>

              {/* 12. International Data Transfers */}
              <section aria-labelledby="section-12" className="space-y-4 pt-6 border-t border-white/10">
                <h2 id="section-12" className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                  12. International Data Transfers
                </h2>
                <p>Some of our technology, hosting, communication or service providers may operate outside India.</p>
                <p>
                  Where personal information is transferred or processed outside India, SMVEN will take steps to comply
                  with applicable Indian data protection requirements and any relevant restrictions imposed by law.
                </p>
              </section>

              {/* 13. Changes to This Privacy Policy */}
              <section aria-labelledby="section-13" className="space-y-4 pt-6 border-t border-white/10">
                <h2 id="section-13" className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                  13. Changes to This Privacy Policy
                </h2>
                <p>
                  SMVEN may update this Privacy Policy from time to time to reflect changes in our services,
                  technology, business operations or applicable laws.
                </p>
                <p>Any revised version will be published on this page with an updated &quot;Last Updated&quot; date.</p>
                <p>We encourage users to review this page periodically.</p>
              </section>

              {/* 14. Contact Information and Grievances */}
              <section aria-labelledby="section-14" className="space-y-4 pt-6 border-t border-white/10">
                <h2 id="section-14" className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                  14. Contact Information and Grievances
                </h2>
                <p>For privacy-related questions, requests, concerns or complaints, please contact:</p>
                <div className="bg-white/[0.03] border border-white/10 rounded-xl p-4 sm:p-5 space-y-2 text-gray-200">
                  <p className="font-bold text-white">SMVEN – Smart Mate Ventures</p>
                  <p>
                    Email:{' '}
                    <a href="mailto:hello@smven.com" className={linkClass}>
                      hello@smven.com
                    </a>
                  </p>
                  <p>
                    Website:{' '}
                    <a
                      href="https://smven.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className={linkClass}
                    >
                      https://smven.com
                    </a>
                  </p>
                  <p>Address: Sec-16B, Greater Noida West, UP-201318</p>
                  <p>
                    Privacy Contact / Grievance Contact:{' '}
                    <a href="mailto:admin@smven.com" className={linkClass}>
                      admin@smven.com
                    </a>
                  </p>
                </div>
                <p>
                  We will review and respond to privacy-related requests within the time required under applicable law.
                </p>
              </section>

              {/* 15. Governing Law */}
              <section aria-labelledby="section-15" className="space-y-4 pt-6 border-t border-white/10">
                <h2 id="section-15" className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                  15. Governing Law
                </h2>
                <p>
                  This Privacy Policy shall be governed by the laws of India, including applicable data protection and
                  information technology laws.
                </p>
                <p>
                  Any disputes arising in connection with this policy shall be subject to the jurisdiction of the
                  competent courts in India, subject to applicable law.
                </p>
              </section>

              {/* Closing Brand Signature */}
              <div className="pt-8 border-t border-white/15 space-y-1">
                <p className="font-bold text-white">SMVEN – Smart Mate Ventures</p>
                <p className="italic text-gray-300">
                  Building Skills. Creating Opportunities. Enabling Growth.
                </p>
              </div>
            </div>
          </article>
        </div>

        <Footer />
      </main>

      <LeadModal />
      <WhatsAppFloat />
    </div>
  );
}
