import React, { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { Compass, Menu, X } from 'lucide-react';
import { buttonClasses } from '../components/ui/Primitives';
import { ServiceStatusNotice } from '../components/ui/States';
import type { ServiceStatus } from '@shared/types';

export function PublicLayout({ status }: { status: ServiceStatus | null }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `text-sm font-medium transition-colors ${
      isActive
        ? 'text-[#172C43] underline underline-offset-8 decoration-[#3E6358] decoration-2'
        : 'text-[#3E5266] hover:text-[#172C43]'
    }`;

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F6F4]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-2 focus:bg-[#172C43] focus:text-white focus:rounded-md focus:text-xs"
      >
        Skip to main content
      </a>
      <header className="bg-white border-b border-[#E1E5E2] sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md bg-[#172C43] text-white flex items-center justify-center">
              <Compass className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <span className="text-base font-semibold text-[#172C43] tracking-tight">CareerOS</span>
              <span className="hidden sm:inline-block ml-2 text-xs text-[#3E5266] border-l border-[#E1E5E2] pl-2">
                Student Career Guidance
              </span>
            </div>
          </Link>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7">
            <NavLink to="/" end className={navLinkClass}>
              Overview
            </NavLink>
            <NavLink to="/how-it-works" className={navLinkClass}>
              How It Works
            </NavLink>
            <NavLink to="/explore" className={navLinkClass}>
              Explore Careers
            </NavLink>
          </nav>

          <div className="hidden md:flex items-center gap-2.5">
            <Link to="/login" className={buttonClasses({ variant: 'outline', size: 'sm' })}>
              Sign In
            </Link>
            <Link to="/register" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
              Start Guided Assessment
            </Link>
          </div>

          <button
            type="button"
            className="md:hidden p-2 text-[#172C43] rounded-md hover:bg-[#F5F6F4]"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="w-5 h-5" aria-hidden="true" /> : <Menu className="w-5 h-5" aria-hidden="true" />}
          </button>
        </div>

        {mobileOpen && (
          <nav
            aria-label="Mobile navigation"
            className="md:hidden border-t border-[#E1E5E2] bg-white px-4 py-4 space-y-3"
          >
            <div className="flex flex-col space-y-2">
              <Link to="/" onClick={() => setMobileOpen(false)} className="text-sm font-medium text-[#172C43] py-1">
                Overview
              </Link>
              <Link to="/how-it-works" onClick={() => setMobileOpen(false)} className="text-sm font-medium text-[#172C43] py-1">
                How It Works
              </Link>
              <Link to="/explore" onClick={() => setMobileOpen(false)} className="text-sm font-medium text-[#172C43] py-1">
                Explore Careers
              </Link>
            </div>
            <div className="pt-2 border-t border-[#E1E5E2] flex gap-2">
              <Link
                to="/login"
                onClick={() => setMobileOpen(false)}
                className={buttonClasses({ variant: 'outline', size: 'sm', className: 'flex-1' })}
              >
                Sign In
              </Link>
              <Link
                to="/register"
                onClick={() => setMobileOpen(false)}
                className={buttonClasses({ variant: 'secondary', size: 'sm', className: 'flex-1' })}
              >
                Get Started
              </Link>
            </div>
          </nav>
        )}
      </header>

      <main id="main-content" className="flex-1">
        <Outlet />
      </main>

      <footer className="bg-white border-t border-[#E1E5E2] mt-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-4 text-xs text-[#3E5266]">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <p className="font-semibold text-[#172C43]">CareerOS — Personal Career Operating System</p>
              <p className="mt-1">
                Structured career guidance for undergraduate engineering students. Recommendations are advisory guidance, not guarantees.
              </p>
            </div>
            <div className="flex items-center gap-4">
              <Link to="/explore" className="hover:text-[#172C43]">
                Career Directory
              </Link>
              <Link to="/how-it-works" className="hover:text-[#172C43]">
                Methodology
              </Link>
              <Link to="/admin" className="hover:text-[#172C43]">
                Dataset Admin
              </Link>
            </div>
          </div>
          {status && (!status.firebaseConfigured || !status.geminiConfigured) && (
            <div className="pt-4 border-t border-[#E1E5E2]">
              <ServiceStatusNotice status={status} />
            </div>
          )}
        </div>
      </footer>
    </div>
  );
}
