import React from 'react';
import { Clock, Mail, MessageCircle, PhoneCall } from 'lucide-react';
import type { BookingChannel, LegalDocSlug, SiteSettings } from '../Services/types.ts';

interface SupportPageProps {
  settings: SiteSettings;
  t: (key: string, fallback?: string) => string;
  onOpenSupport: (channel: BookingChannel) => void;
  onNavigateLegal: (slug: LegalDocSlug) => void;
}

export const SupportPage: React.FC<SupportPageProps> = ({
  settings,
  t,
  onOpenSupport,
  onNavigateLegal,
}) => {
  return (
    <section className="jt-container jt-support-page py-6 sm:py-8">
      <div className="jt-support-hero">
        <span className="jt-kicker !text-[#FFC400]">We're Here To Help</span>
        <h1 className="mt-2">
          {t('supportTitle', 'Passenger Support Desk')}
        </h1>
        <p>
          {t('supportSubtitle', 'Book or get help via WhatsApp, direct phone call, or official email.')}
        </p>
        <div className="jt-support-hours">
          <Clock className="h-3.5 w-3.5" />
          Operating Hours: {settings.supportHours}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="jt-support-card">
          <span className="jt-support-card-icon is-green">
            <MessageCircle className="h-5 w-5" />
          </span>
          <h2>WhatsApp Booking</h2>
          <p className="font-mono">+{settings.whatsappNumber}</p>
          <button
            type="button"
            onClick={() => onOpenSupport('whatsapp')}
            className="jt-btn jt-btn-blue mt-5 w-full"
          >
            Message on WhatsApp
          </button>
        </div>
        <div className="jt-support-card">
          <span className="jt-support-card-icon">
            <PhoneCall className="h-5 w-5" />
          </span>
          <h2>Phone Helpline</h2>
          <p className="font-mono">{settings.supportPhone}</p>
          <a
            href={`tel:${settings.supportPhone.replace(/\s+/g, '')}`}
            className="jt-btn jt-btn-yellow mt-5 w-full"
          >
            Call Operator Now
          </a>
        </div>
        <div className="jt-support-card">
          <span className="jt-support-card-icon is-yellow">
            <Mail className="h-5 w-5" />
          </span>
          <h2>Email Support</h2>
          <p className="break-all">{settings.supportEmail}</p>
          <button
            type="button"
            onClick={() => onOpenSupport('email')}
            className="jt-btn jt-btn-outline mt-5 w-full"
          >
            Send Email Inquiry
          </button>
        </div>
      </div>

      <div className="jt-card p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <span className="jt-kicker">Head Office &amp; Counter</span>
            <p className="mt-2 max-w-xl text-sm font-semibold leading-relaxed text-[#041D42]">
              {settings.officeAddress}
            </p>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs font-bold">
            <button
              type="button"
              onClick={() => onNavigateLegal('grievance-redressal')}
              className="text-[#0756C9] hover:underline"
            >
              Grievance Officer &amp; Escalation →
            </button>
            <button
              type="button"
              onClick={() => onNavigateLegal('cancellation')}
              className="text-[#0756C9] hover:underline"
            >
              Cancellation Policy →
            </button>
            <button
              type="button"
              onClick={() => onNavigateLegal('refund')}
              className="text-[#0756C9] hover:underline"
            >
              Refund Timelines →
            </button>
            <button
              type="button"
              onClick={() => onNavigateLegal('faq')}
              className="text-[#0756C9] hover:underline"
            >
              FAQs →
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
