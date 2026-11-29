import { Link, useLocation } from 'react-router-dom'
import AnimatedText from '../ui/AnimatedText'
import { openLeadModal } from '../../utils/modalEvents'

function Navbar() {
  const location = useLocation()

  const scrollToSection = (sectionId) => {
    const element = document.getElementById(sectionId)
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' })
    }
  }

  const handleLogoClick = (e) => {
    if (location.pathname === '/') {
      e.preventDefault()
      scrollToSection('hero')
    }
  }

  return (
    <nav className="bg-black border-b border-gray-800 shadow-md relative z-20 w-full">
      <div className="max-w-[1600px] mx-auto px-4 md:px-12 py-3">
        <div className="flex justify-between items-center gap-4">
          {/* Logo & Brand */}
          <Link to="/" className="flex items-center gap-2 cursor-pointer flex-shrink-0" onClick={handleLogoClick}>
            <img src="/logo2.png" alt="Smart Mate Ventures" style={{ height: '50px', width: 'auto', maxWidth: '300px', objectFit: 'contain' }} />
          </Link>

          {/* Action Area */}
          <div className="flex items-center gap-1.5 sm:gap-2 md:gap-3 flex-shrink-0">
            {/* Find Jobs Button */}
            <Link
              to="/job-assistance"
              className="relative p-[1px] md:p-[1.5px] rounded-full bg-gradient-to-r from-pink-500 via-rose-500 to-orange-500 transition-all duration-300 group flex-shrink-0 hover:shadow-[0_0_20px_rgba(255,43,133,0.35)] hover:scale-[1.02] active:scale-[0.98]"
              aria-label="Find Jobs with SMVEN Job Assistance"
            >
              <div className="px-2.5 sm:px-3.5 md:px-5 py-1.5 sm:py-2 md:py-2.5 bg-gradient-to-r from-pink-500/10 to-orange-500/10 hover:from-pink-500/20 hover:to-orange-500/20 border border-pink-500/30 rounded-full h-full w-full flex items-center gap-1 sm:gap-1.5 transition-all">
                <span className="text-white text-[11px] sm:text-xs md:text-sm font-bold tracking-wide whitespace-nowrap">
                  Find Jobs
                </span>
                <span className="hidden sm:inline-flex items-center text-[9px] md:text-[11px] font-extrabold px-1.5 py-0.5 rounded-full bg-gradient-to-r from-pink-500 to-orange-500 text-white leading-none shadow-sm">
                  ₹299
                </span>
              </div>
            </Link>

            {/* Call Button */}
            <a 
              href="tel:+917307765051"
              className="relative flex items-center justify-center w-9 h-9 md:w-12 md:h-12 rounded-full border border-gray-800 hover:border-gray-600 text-gray-300 hover:text-white transition-all duration-300 group flex-shrink-0"
              aria-label="Call us now"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 md:h-5 md:w-5 transition-transform duration-300 group-hover:scale-110" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
              </svg>
            </a>

            {/* Request a Call Button */}
            <button 
              onClick={() => openLeadModal('call')}
              className="relative p-[1px] md:p-[1.5px] rounded-full bg-gradient-to-r from-pink-500 to-orange-500 transition-all duration-300 group flex-shrink-0"
            >
              <div className="px-3 sm:px-4 md:px-7 py-1.5 sm:py-2 md:py-2.5 bg-black rounded-full h-full w-full flex items-center justify-center transition-colors group-hover:bg-opacity-90">
                <span className="text-white text-[10px] sm:text-xs md:text-base font-bold tracking-wide whitespace-nowrap">
                  <AnimatedText text="Request a Call" />
                </span>
              </div>
            </button>
          </div>
        </div>
      </div>
    </nav>
  )
}

export default Navbar