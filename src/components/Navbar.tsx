import React from 'react';
import { LayoutDashboard, LogIn, Pencil } from 'lucide-react';

interface NavbarProps {
  studioName: string;
  studioLogoUrl?: string;
  studioLoggedIn?: boolean;
  canEdit: boolean;
  showFamily?: boolean;
  showEvents?: boolean;
  showGallery?: boolean;
  showRsvp?: boolean;
  showSupport?: boolean;
  showNewWedding?: boolean;
  onOpenEditor: () => void;
  onOpenStudio: () => void;
  onOpenStudioAccount: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  studioName,
  studioLogoUrl,
  studioLoggedIn = false,
  canEdit,
  showFamily = true,
  showEvents = true,
  showGallery = true,
  showRsvp = true,
  showNewWedding = true,
  onOpenEditor,
  onOpenStudio,
  onOpenStudioAccount,
}) => {
  return (
    <header className="sticky top-0 z-40 border-b border-[#D6B26C]/25 bg-[#0B152B]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1380px] items-center justify-between gap-6 lg:gap-8 px-6 py-3.5">
        {/* Left Zone: Brand Wordmark + Optional Studio Logo */}
        <a
          href="#home"
          className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#D6B26C]"
        >
          {studioLogoUrl && (
            <img
              src={studioLogoUrl}
              alt={studioName}
              className="h-8 w-8 rounded-lg border border-[#D6B26C]/45 object-cover bg-[#101E3A] shrink-0"
            />
          )}
          <span className="font-display text-2xl font-semibold tracking-tight text-[#FBE6B2]">
            {studioName}
          </span>
        </a>

        {/* Center Zone: Clean Single-Line Navigation (max 6 links) */}
        <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#DCE2EE]">
          <a
            href="#home"
            className="hover:text-[#FBE6B2] hover:underline underline-offset-8 decoration-[#D6B26C] transition-colors whitespace-nowrap shrink-0"
          >
            मुख्य पृष्ठ
          </a>
          {showFamily && (
            <a
              href="#family"
              className="hover:text-[#FBE6B2] hover:underline underline-offset-8 decoration-[#D6B26C] transition-colors whitespace-nowrap shrink-0"
            >
              परिवारजन
            </a>
          )}
          {showEvents && (
            <a
              href="#events"
              className="hover:text-[#FBE6B2] hover:underline underline-offset-8 decoration-[#D6B26C] transition-colors whitespace-nowrap shrink-0"
            >
              कार्यक्रम
            </a>
          )}
          {showGallery && (
            <a
              href="#gallery"
              className="hover:text-[#FBE6B2] hover:underline underline-offset-8 decoration-[#D6B26C] transition-colors whitespace-nowrap shrink-0"
            >
              गैलरी
            </a>
          )}
          <a
            href="#downloads"
            className="hover:text-[#FBE6B2] hover:underline underline-offset-8 decoration-[#D6B26C] transition-colors whitespace-nowrap shrink-0"
          >
            डाउनलोड
          </a>
          {showRsvp && (
            <a
              href="#rsvp"
              className="hover:text-[#FBE6B2] hover:underline underline-offset-8 decoration-[#D6B26C] transition-colors whitespace-nowrap shrink-0"
            >
              RSVP
            </a>
          )}
        </nav>

        {/* Right Zone: Focused Actions */}
        <div className="flex items-center gap-2.5 shrink-0">
          {canEdit && (
            <button
              type="button"
              onClick={onOpenEditor}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/45 bg-[#101E3A] px-3 py-2 text-xs sm:text-sm font-medium text-[#FBE6B2] hover:border-[#D6B26C] hover:bg-[#16274B] transition-colors whitespace-nowrap shrink-0"
            >
              <Pencil className="h-3.5 w-3.5 text-[#D6B26C]" />
              <span className="hidden sm:inline">एडिट करें</span>
            </button>
          )}

          {showNewWedding && !studioLoggedIn && (
            <button
              type="button"
              onClick={onOpenStudio}
              className="hidden sm:inline-flex items-center rounded-lg border border-[#D6B26C]/45 bg-[#101E3A] px-3.5 py-2 text-xs sm:text-sm font-medium text-[#DCE2EE] hover:border-[#D6B26C] hover:text-[#FBE6B2] transition-colors whitespace-nowrap shrink-0"
            >
              कार्ड स्कैन
            </button>
          )}

          <button
            type="button"
            onClick={onOpenStudioAccount}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#D6B26C] px-4 py-2 text-xs sm:text-sm font-semibold text-[#070E1D] hover:bg-[#E5C787] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D6B26C]"
          >
            {studioLoggedIn ? (
              <>
                <LayoutDashboard className="h-3.5 w-3.5 shrink-0" />
                <span>मेरा डैशबोर्ड</span>
              </>
            ) : (
              <>
                <LogIn className="h-3.5 w-3.5 shrink-0" />
                <span>स्टूडियो लॉगिन</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
