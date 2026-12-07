import React from 'react';
import { motion } from 'motion/react';
import { Clock, ExternalLink, Mail, MessageCircle, Phone } from 'lucide-react';
import type { CustomerSupportConfig } from '../types/admin.ts';
import { buildSafeSupportLinks } from '../utils/supportLinks.ts';

interface CustomerSupportSectionProps {
  support?: CustomerSupportConfig;
  studioName?: string;
}

export const CustomerSupportSection: React.FC<CustomerSupportSectionProps> = ({
  support,
  studioName = 'RK Studio',
}) => {
  const links = buildSafeSupportLinks(support);

  return (
    <section
      id="support"
      className="border-t border-[#D6B26C]/20 bg-[#0B152B] py-20"
    >
      <div className="mx-auto max-w-[1380px] px-6 space-y-10">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <motion.p
              initial={{ opacity: 0, y: 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 'some' }}
              transition={{ duration: 0.45 }}
              className="text-xs font-medium tracking-wide text-[#D6B26C]"
            >
              06. सहायता एवं सीधा संपर्क · {studioName}
            </motion.p>
            <motion.h2
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 'some' }}
              transition={{ duration: 0.55, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-[#FBE6B2] animate-headline-glow"
              style={{ textWrap: 'balance' }}
            >
              {links.headline}
            </motion.h2>
            <p className="text-sm sm:text-base leading-relaxed text-[#DCE2EE]/85">
              {links.subtext}
            </p>
          </div>

          <div className="inline-flex items-center gap-2 rounded-xl border border-[#D6B26C]/30 bg-[#101E3A] px-4 py-2.5 text-xs font-medium text-[#DCE2EE] self-start md:self-auto shrink-0">
            <Clock className="h-4 w-4 text-[#D6B26C] shrink-0" />
            <span>{links.supportHours}</span>
          </div>
        </div>

        {/* 3 Direct Wedding-Themed Support Cards (No login or payment required) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
          {/* Direct Phone Call Card */}
          <div className="flex flex-col justify-between rounded-2xl border border-[#D6B26C]/30 bg-[#101E3A] p-7 space-y-6 hover:border-[#D6B26C]/65 transition-colors">
            <div className="space-y-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#D6B26C]/45 bg-[#16274B] text-[#D6B26C]">
                <Phone className="h-5 w-5" />
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#D6B26C]">
                  सीधी फ़ोन कॉल · Phone Support
                </p>
                <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#FBE6B2] tabular-nums">
                  {links.mobileDisplay}
                </h3>
                <p className="text-sm leading-relaxed text-[#9EB0CE]">
                  तुरंत बातचीत, विवाह कार्ड सेटअप या किसी भी प्रश्न के लिए सीधे कॉल करें।
                </p>
              </div>
            </div>

            <a
              href={links.callHref}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#D6B26C] px-5 py-3 text-sm font-semibold text-[#101E3A] hover:bg-[#E5C787] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D6B26C]"
            >
              <Phone className="h-4 w-4 shrink-0" />
              <span>कॉल करें · Call Now</span>
            </a>
          </div>

          {/* Direct WhatsApp Chat Card */}
          <div className="flex flex-col justify-between rounded-2xl border border-[#D6B26C]/30 bg-[#101E3A] p-7 space-y-6 hover:border-[#D6B26C]/65 transition-colors">
            <div className="space-y-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#D6B26C]/45 bg-[#16274B] text-[#D6B26C]">
                <MessageCircle className="h-5 w-5" />
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#D6B26C]">
                  WhatsApp चैट · Direct Message
                </p>
                <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#FBE6B2] tabular-nums">
                  +{links.whatsappDisplay}
                </h3>
                <p className="text-sm leading-relaxed text-[#9EB0CE]">
                  अपनी शादी का कार्ड, फोटो या बदलाव का संदेश सीधे WhatsApp पर भेजें।
                </p>
              </div>
            </div>

            <a
              href={links.whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#D6B26C] bg-[#1B3466] px-5 py-3 text-sm font-semibold text-[#FBE6B2] hover:bg-[#22407A] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D6B26C]"
            >
              <MessageCircle className="h-4 w-4 text-[#D6B26C] shrink-0" />
              <span>WhatsApp चैट खोलें</span>
              <ExternalLink className="h-3.5 w-3.5 text-[#D6B26C] shrink-0" />
            </a>
          </div>

          {/* Direct Gmail / Email Card */}
          <div className="flex flex-col justify-between rounded-2xl border border-[#D6B26C]/30 bg-[#101E3A] p-7 space-y-6 hover:border-[#D6B26C]/65 transition-colors">
            <div className="space-y-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#D6B26C]/45 bg-[#16274B] text-[#D6B26C]">
                <Mail className="h-5 w-5" />
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#D6B26C]">
                  Gmail / ईमेल सहायता · Email Support
                </p>
                <h3 className="font-display text-xl sm:text-2xl font-semibold text-[#FBE6B2] break-all">
                  {links.emailDisplay}
                </h3>
                <p className="text-sm leading-relaxed text-[#9EB0CE]">
                  विस्तृत जानकारी, कस्टम अनुरोध या सहयोग के लिए हमें ईमेल लिखें।
                </p>
              </div>
            </div>

            <a
              href={links.emailHref}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#D6B26C]/55 bg-[#0B152B] px-5 py-3 text-sm font-semibold text-[#FBE6B2] hover:border-[#D6B26C] hover:bg-[#16274B] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D6B26C]"
            >
              <Mail className="h-4 w-4 text-[#D6B26C] shrink-0" />
              <span>Gmail से ईमेल भेजें</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  );
};
