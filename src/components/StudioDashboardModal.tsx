import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  LayoutDashboard,
  Heart,
  Users,
  Crown,
  UserCog,
  LogOut,
  Plus,
  Search,
  Upload,
  Video,
  Image as ImageIcon,
  FileText,
  FolderArchive,
  QrCode,
  ExternalLink,
  Trash2,
  Edit3,
  Copy,
  Check,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  Receipt,
  CreditCard,
  Smartphone,
  MessageCircle,
  Menu,
  RefreshCw,
  ShieldCheck,
  Download,
} from 'lucide-react';
import type {
  PaymentMethodType,
  PaymentRecord,
  StudioCustomerRecord,
  StudioDashboardPayload,
  StudioUserPublic,
  SubscriptionPlan,
} from '../types/studio.ts';
import type { WeddingProject } from '../types/wedding.ts';
import type { CustomerSupportConfig } from '../types/admin.ts';
import {
  buildWeddingShareUrl,
  downloadQrShareCard,
  generateQrDataUrl,
} from '../utils/qrCode.ts';
import {
  downloadFullAlbumPdf,
  downloadAllPhotosZip,
} from '../utils/weddingDownloads.ts';
import { downloadPaymentReceiptPng } from '../utils/receiptDownload.ts';

export type StudioDashboardTab =
  | 'overview'
  | 'projects'
  | 'customers'
  | 'subscription'
  | 'profile';

interface StudioDashboardModalProps {
  token: string;
  initialTab?: StudioDashboardTab;
  supportConfig?: Partial<CustomerSupportConfig>;
  onClose: () => void;
  onLogout: () => void;
  onUserUpdated: (user: StudioUserPublic) => void;
  onOpenProjectLive: (slug: string) => void;
  onOpenVisualEditor?: (slug: string) => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}

function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

interface RazorpayPopupResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open: () => void;
  on: (event: string, cb: () => void) => void;
}

type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayInstance;

function loadRazorpayCheckoutScript(): Promise<RazorpayConstructor | null> {
  return new Promise((resolve) => {
    const win = window as unknown as { Razorpay?: RazorpayConstructor };
    if (win.Razorpay) {
      resolve(win.Razorpay);
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(win.Razorpay ?? null), { once: true });
      existing.addEventListener('error', () => resolve(null), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(win.Razorpay ?? null);
    script.onerror = () => resolve(null);
    document.body.appendChild(script);
  });
}

export const StudioDashboardModal: React.FC<StudioDashboardModalProps> = ({
  token,
  initialTab = 'overview',
  supportConfig,
  onClose,
  onLogout,
  onUserUpdated,
  onOpenProjectLive,
  onOpenVisualEditor,
}) => {
  const [tab, setTab] = useState<StudioDashboardTab>(initialTab);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [dashboard, setDashboard] = useState<StudioDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Projects state
  const [projectSearch, setProjectSearch] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newProj, setNewProj] = useState({
    groomName: '',
    brideName: '',
    weddingDateDisplay: '25 नवम्बर 2026',
    weddingDateISO: '2026-11-25T19:00:00',
    weddingDay: 'बुधवार',
    weddingTimeDisplay: 'शाम 07:00 बजे से',
    venueName: '',
    venueCity: '',
    groomFather: '',
    groomMother: '',
    brideFather: '',
    brideMother: '',
  });
  const [confirmDeleteSlug, setConfirmDeleteSlug] = useState<string | null>(null);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [selectedProject, setSelectedProject] = useState<WeddingProject | null>(null);
  const [loadingProject, setLoadingProject] = useState(false);
  const [editMeta, setEditMeta] = useState({
    groomName: '',
    brideName: '',
    weddingDateDisplay: '',
    weddingDay: '',
    venueName: '',
    venueCity: '',
  });
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [videoTitle, setVideoTitle] = useState('');
  const [videoCategory, setVideoCategory] = useState('हाइलाइट फ़िल्म');
  const [videoCaption, setVideoCaption] = useState('');
  const [photoCategory, setPhotoCategory] = useState('एल्बम');
  const [dlBusy, setDlBusy] = useState<string | null>(null);

  // QR preview modal
  const [qrModal, setQrModal] = useState<{
    slug: string;
    title: string;
    date: string;
    venueName: string;
    venueCity: string;
    studioName: string;
    url: string;
    dataUrl: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Customers CRM state
  const [custSearch, setCustSearch] = useState('');
  const [showCustForm, setShowCustForm] = useState(false);
  const [editingCustId, setEditingCustId] = useState<string | null>(null);
  const [custForm, setCustForm] = useState({
    coupleTitle: '',
    contactName: '',
    mobile: '',
    whatsapp: '',
    email: '',
    city: '',
    weddingDate: '',
    linkedProjectSlug: '',
    notes: '',
  });
  const [confirmDeleteCustId, setConfirmDeleteCustId] = useState<string | null>(null);

  // Subscription checkout state
  const [checkoutPlan, setCheckoutPlan] = useState<SubscriptionPlan | null>(null);
  const [payMethod, setPayMethod] = useState<PaymentMethodType>('qr');
  const [activeOrder, setActiveOrder] = useState<{
    payment: PaymentRecord;
    upiDeepLink: string;
    upiQrDataUrl: string;
  } | null>(null);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [utrInput, setUtrInput] = useState('');
  const [payerUpiInput, setPayerUpiInput] = useState('');
  const [submittingUtr, setSubmittingUtr] = useState(false);

  // Profile state
  const [profileForm, setProfileForm] = useState({
    studioName: '',
    ownerName: '',
    mobile: '',
    whatsapp: '',
    city: '',
    address: '',
    bio: '',
    syncToProjects: true,
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [pwdForm, setPwdForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [savingPwd, setSavingPwd] = useState(false);

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  const authHeaders = useMemo(
    () => ({ Authorization: `Bearer ${token}` }),
    [token]
  );

  const flash = (type: 'ok' | 'err', text: string) => {
    setBanner({ type, text });
  };

  const applyDashboard = (data: StudioDashboardPayload) => {
    setDashboard(data);
    onUserUpdated(data.user);
    setProfileForm({
      studioName: data.user.studioName,
      ownerName: data.user.ownerName,
      mobile: data.user.mobile,
      whatsapp: data.user.whatsapp,
      city: data.user.city,
      address: data.user.address,
      bio: data.user.bio,
      syncToProjects: true,
    });
  };

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/studio/dashboard', { headers: authHeaders });
      const data = await res.json();
      if (res.status === 401) {
        onLogout();
        return;
      }
      if (!res.ok) {
        flash('err', data.error || 'डैशबोर्ड लोड नहीं हो सका।');
        return;
      }
      applyDashboard(data);
    } catch {
      flash('err', 'सर्वर से डेटा प्राप्त नहीं हो सका।');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, [token]);

  const loadProjectDetail = async (slug: string) => {
    setSelectedSlug(slug);
    setLoadingProject(true);
    try {
      const res = await fetch(`/api/studio/projects/${encodeURIComponent(slug)}`, {
        headers: authHeaders,
      });
      const data = await res.json();
      if (!res.ok) {
        flash('err', data.error || 'प्रोजेक्ट विवरण नहीं मिल सका।');
        setSelectedSlug(null);
        return;
      }
      const p: WeddingProject = data.project;
      setSelectedProject(p);
      setEditMeta({
        groomName: p.groomName,
        brideName: p.brideName,
        weddingDateDisplay: p.weddingDateDisplay,
        weddingDay: p.weddingDay,
        venueName: p.venueName,
        venueCity: p.venueCity,
      });
    } catch {
      flash('err', 'प्रोजेक्ट लोड करने में त्रुटि हुई।');
    } finally {
      setLoadingProject(false);
    }
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      flash('err', 'कॉपी नहीं हो सका, कृपया मैन्युअल कॉपी करें।');
    }
  };

  const openQrForProject = async (p: {
    slug: string;
    groomName: string;
    brideName: string;
    coupleConnector?: string;
    weddingDateDisplay: string;
    venueName: string;
    venueCity: string;
    studioName: string;
  }) => {
    const url = buildWeddingShareUrl(p.slug);
    const dataUrl = await generateQrDataUrl(url, { width: 340 });
    setQrModal({
      slug: p.slug,
      title: `${p.groomName} ${p.coupleConnector || 'संग'} ${p.brideName}`,
      date: p.weddingDateDisplay,
      venueName: p.venueName,
      venueCity: p.venueCity,
      studioName: p.studioName,
      url,
      dataUrl,
    });
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await fetch('/api/studio/projects', {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify(newProj),
      });
      const data = await res.json();
      if (!res.ok) {
        flash('err', data.error || 'नया प्रोजेक्ट नहीं बन सका।');
        return;
      }
      if (data.dashboard) applyDashboard(data.dashboard);
      setShowCreateForm(false);
      setNewProj({
        groomName: '',
        brideName: '',
        weddingDateDisplay: '25 नवम्बर 2026',
        weddingDateISO: '2026-11-25T19:00:00',
        weddingDay: 'बुधवार',
        weddingTimeDisplay: 'शाम 07:00 बजे से',
        venueName: '',
        venueCity: dashboard?.user.city || '',
        groomFather: '',
        groomMother: '',
        brideFather: '',
        brideMother: '',
      });
      flash('ok', `नई वेडिंग वेबसाइट "${data.project?.groomName} संग ${data.project?.brideName}" बन गई!`);
      if (data.project?.slug) {
        loadProjectDetail(data.project.slug);
      }
    } catch {
      flash('err', 'प्रोजेक्ट बनाने में त्रुटि हुई।');
    } finally {
      setCreating(false);
    }
  };

  const handleSaveProjectMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSlug) return;
    try {
      const res = await fetch(`/api/studio/projects/${encodeURIComponent(selectedSlug)}`, {
        method: 'PATCH',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify(editMeta),
      });
      const data = await res.json();
      if (!res.ok) {
        flash('err', data.error || 'बदलाव सेव नहीं हो सके।');
        return;
      }
      setSelectedProject(data.project);
      if (data.dashboard) applyDashboard(data.dashboard);
      flash('ok', 'वेडिंग विवरण अपडेट हो गया।');
    } catch {
      flash('err', 'नेटवर्क त्रुटि।');
    }
  };

  const handleDeleteProject = async (slug: string) => {
    try {
      const res = await fetch(`/api/studio/projects/${encodeURIComponent(slug)}`, {
        method: 'DELETE',
        headers: authHeaders,
      });
      const data = await res.json();
      if (!res.ok) {
        flash('err', data.error || 'प्रोजेक्ट नहीं हटाया जा सका।');
        return;
      }
      if (selectedSlug === slug) {
        setSelectedSlug(null);
        setSelectedProject(null);
      }
      setConfirmDeleteSlug(null);
      if (data.dashboard) applyDashboard(data.dashboard);
      flash('ok', 'वेडिंग प्रोजेक्ट हटा दिया गया।');
    } catch {
      flash('err', 'नेटवर्क त्रुटि।');
    }
  };

  const handleUploadPhotos = async (files: FileList | null) => {
    if (!files || files.length === 0 || !selectedSlug) return;
    setUploadingPhotos(true);
    try {
      const fd = new FormData();
      Array.from(files).slice(0, 16).forEach((f) => fd.append('photos', f));
      fd.append('category', photoCategory || 'एल्बम');
      const res = await fetch(
        `/api/studio/projects/${encodeURIComponent(selectedSlug)}/photos`,
        {
          method: 'POST',
          headers: authHeaders,
          body: fd,
        }
      );
      const data = await res.json();
      if (!res.ok) {
        flash('err', data.error || 'फ़ोटो अपलोड असफल रहा।');
        return;
      }
      setSelectedProject(data.project);
      if (data.dashboard) applyDashboard(data.dashboard);
      flash('ok', `${data.addedCount || 1} नई फ़ोटो सफलतापूर्वक अपलोड हुईं।`);
    } catch {
      flash('err', 'फ़ोटो अपलोड में त्रुटि हुई।');
    } finally {
      setUploadingPhotos(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const handleDeletePhoto = async (photoId: string) => {
    if (!selectedSlug) return;
    try {
      const res = await fetch(
        `/api/studio/projects/${encodeURIComponent(selectedSlug)}/photos/${encodeURIComponent(photoId)}`,
        { method: 'DELETE', headers: authHeaders }
      );
      const data = await res.json();
      if (!res.ok) {
        flash('err', data.error || 'फ़ोटो नहीं हट सकी।');
        return;
      }
      setSelectedProject(data.project);
      if (data.dashboard) applyDashboard(data.dashboard);
    } catch {
      flash('err', 'नेटवर्क त्रुटि।');
    }
  };

  const handleUploadVideo = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file || !selectedSlug) return;
    if (file.size > 60 * 1024 * 1024) {
      flash('err', 'वीडियो फ़ाइल 60 MB से छोटी होनी चाहिए।');
      return;
    }
    setUploadingVideo(true);
    try {
      const fd = new FormData();
      fd.append('video', file);
      if (videoTitle.trim()) fd.append('title', videoTitle.trim());
      fd.append('category', videoCategory || 'हाइलाइट फ़िल्म');
      if (videoCaption.trim()) fd.append('caption', videoCaption.trim());
      const res = await fetch(
        `/api/studio/projects/${encodeURIComponent(selectedSlug)}/videos`,
        {
          method: 'POST',
          headers: authHeaders,
          body: fd,
        }
      );
      const data = await res.json();
      if (!res.ok) {
        flash('err', data.error || 'वीडियो अपलोड असफल रहा।');
        return;
      }
      setSelectedProject(data.project);
      if (data.dashboard) applyDashboard(data.dashboard);
      setVideoTitle('');
      setVideoCaption('');
      flash('ok', 'वेडिंग वीडियो सफलतापूर्वक अपलोड हो गया।');
    } catch {
      flash('err', 'वीडियो अपलोड में त्रुटि हुई।');
    } finally {
      setUploadingVideo(false);
      if (videoInputRef.current) videoInputRef.current.value = '';
    }
  };

  const handleDeleteVideo = async (videoId: string) => {
    if (!selectedSlug) return;
    try {
      const res = await fetch(
        `/api/studio/projects/${encodeURIComponent(selectedSlug)}/videos/${encodeURIComponent(videoId)}`,
        { method: 'DELETE', headers: authHeaders }
      );
      const data = await res.json();
      if (!res.ok) {
        flash('err', data.error || 'वीडियो नहीं हट सका।');
        return;
      }
      setSelectedProject(data.project);
      if (data.dashboard) applyDashboard(data.dashboard);
    } catch {
      flash('err', 'नेटवर्क त्रुटि।');
    }
  };

  const triggerProjectDownload = async (slug: string, kind: 'pdf' | 'zip') => {
    if (!dashboard?.subscription.isPremiumActive) {
      flash(
        'err',
        'संपूर्ण एल्बम PDF और हाई-रेज़ ZIP डाउनलोड के लिए सक्रिय प्रीमियम सब्सक्रिप्शन आवश्यक है। आपका पूरा डेटा सुरक्षित है!'
      );
      setTab('subscription');
      return;
    }
    setDlBusy(`${slug}-${kind}`);
    try {
      const res = await fetch(`/api/studio/projects/${encodeURIComponent(slug)}`, {
        headers: authHeaders,
      });
      const data = await res.json();
      if (!res.ok || !data.project) {
        flash('err', 'प्रोजेक्ट डेटा लोड नहीं हो सका।');
        return;
      }
      if (kind === 'pdf') {
        await downloadFullAlbumPdf(data.project, supportConfig as CustomerSupportConfig | undefined);
      } else {
        await downloadAllPhotosZip(data.project, supportConfig as CustomerSupportConfig | undefined);
      }
      await fetch(`/api/projects/${encodeURIComponent(slug)}/track-download`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: kind }),
      });
      loadDashboard();
      flash('ok', kind === 'pdf' ? 'एल्बम PDF डाउनलोड शुरू हुआ!' : 'हाई-रेज़ फ़ोटो ZIP डाउनलोड शुरू हुआ!');
    } catch {
      flash('err', 'डाउनलोड तैयार करने में त्रुटि हुई।');
    } finally {
      setDlBusy(null);
    }
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    const isEdit = Boolean(editingCustId);
    const url = isEdit
      ? `/api/studio/customers/${encodeURIComponent(editingCustId!)}`
      : '/api/studio/customers';
    try {
      const res = await fetch(url, {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify(custForm),
      });
      const data = await res.json();
      if (!res.ok) {
        flash('err', data.error || 'ग्राहक सेव नहीं हो सका।');
        return;
      }
      if (data.dashboard) applyDashboard(data.dashboard);
      setShowCustForm(false);
      setEditingCustId(null);
      setCustForm({
        coupleTitle: '',
        contactName: '',
        mobile: '',
        whatsapp: '',
        email: '',
        city: '',
        weddingDate: '',
        linkedProjectSlug: '',
        notes: '',
      });
      flash('ok', isEdit ? 'ग्राहक विवरण अपडेट हुआ।' : 'नया ग्राहक जोड़ा गया।');
    } catch {
      flash('err', 'नेटवर्क त्रुटि।');
    }
  };

  const handleDeleteCustomer = async (id: string) => {
    try {
      const res = await fetch(`/api/studio/customers/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: authHeaders,
      });
      const data = await res.json();
      if (!res.ok) {
        flash('err', data.error || 'ग्राहक नहीं हटाया जा सका।');
        return;
      }
      setConfirmDeleteCustId(null);
      if (data.dashboard) applyDashboard(data.dashboard);
      flash('ok', 'ग्राहक रिकॉर्ड हटाया गया।');
    } catch {
      flash('err', 'नेटवर्क त्रुटि।');
    }
  };

  const handleStartCheckout = async (
    plan: SubscriptionPlan,
    method: PaymentMethodType = 'qr'
  ) => {
    setCheckoutPlan(plan);
    setPayMethod(method);
    setUtrInput('');
    setPayerUpiInput('');
    setActiveOrder(null);
    setCreatingOrder(true);
    try {
      const res = await fetch('/api/studio/payments/create-order', {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId: plan.id, method }),
      });
      const data = await res.json();
      if (!res.ok) {
        flash('err', data.error || 'पेमेंट ऑर्डर नहीं बन सका।');
        return;
      }
      if (method === 'razorpay') {
        const keyId = dashboard?.paymentConfig.razorpayKeyId;
        const gwOrderId = data.payment?.gatewayOrderId;
        if (!keyId || !gwOrderId) {
          flash('err', 'Razorpay ऑर्डर तैयार नहीं हो सका। कृपया UPI/QR विकल्प उपयोग करें।');
          return;
        }
        const RazorpayCtor = await loadRazorpayCheckoutScript();
        if (!RazorpayCtor) {
          flash('err', 'Razorpay चेकआउट स्क्रिप्ट लोड नहीं हो सकी। कृपया UPI/QR से भुगतान करें।');
          return;
        }
        const rzp = new RazorpayCtor({
          key: keyId,
          amount: Math.round(plan.priceInr * 100),
          currency: 'INR',
          name: dashboard?.paymentConfig.upiDisplayName || 'RK STUDIO',
          description: `${plan.name} (${plan.durationDays} दिन प्रीमियम)`,
          order_id: gwOrderId,
          prefill: {
            name: dashboard?.user.ownerName || '',
            email: dashboard?.user.email || '',
            contact: dashboard?.user.mobile || '',
          },
          theme: { color: '#0B152B' },
          handler: async (resp: RazorpayPopupResponse) => {
            try {
              const vRes = await fetch('/api/studio/payments/verify-razorpay', {
                method: 'POST',
                headers: { ...authHeaders, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  razorpay_order_id: resp.razorpay_order_id,
                  razorpay_payment_id: resp.razorpay_payment_id,
                  razorpay_signature: resp.razorpay_signature,
                }),
              });
              const vData = await vRes.json();
              if (!vRes.ok) {
                flash('err', vData.error || 'भुगतान सत्यापन असफल रहा।');
                return;
              }
              if (vData.dashboard) applyDashboard(vData.dashboard);
              setCheckoutPlan(null);
              setActiveOrder(null);
              flash('ok', 'Razorpay भुगतान सत्यापित! आपका प्रीमियम सब्सक्रिप्शन तुरंत सक्रिय हो गया।');
            } catch {
              flash('err', 'भुगतान सत्यापन में नेटवर्क त्रुटि हुई।');
            }
          },
        });
        rzp.on('payment.failed', () => {
          flash('err', 'ऑनलाइन भुगतान पूरा नहीं हो सका। आप पुनः प्रयास या UPI/QR चुन सकते हैं।');
        });
        rzp.open();
        if (data.dashboard) applyDashboard(data.dashboard);
        return;
      }

      const qrDataUrl = await generateQrDataUrl(data.upiDeepLink, { width: 320 });
      setActiveOrder({
        payment: data.payment,
        upiDeepLink: data.upiDeepLink,
        upiQrDataUrl: qrDataUrl,
      });
      if (data.dashboard) applyDashboard(data.dashboard);
    } catch {
      flash('err', 'सर्वर से पेमेंट ऑर्डर नहीं बन सका।');
    } finally {
      setCreatingOrder(false);
    }
  };

  const handleSubmitUtr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrder) return;
    setSubmittingUtr(true);
    try {
      const res = await fetch('/api/studio/payments/submit-upi', {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: activeOrder.payment.orderId,
          utrNumber: utrInput.trim(),
          payerUpiId: payerUpiInput.trim(),
          method: payMethod === 'qr' ? 'qr' : 'upi',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        flash('err', data.error || 'UTR सबमिट नहीं हो सका।');
        return;
      }
      if (data.dashboard) applyDashboard(data.dashboard);
      setActiveOrder(null);
      setCheckoutPlan(null);
      setUtrInput('');
      setPayerUpiInput('');
      flash(
        'ok',
        data.message ||
          'UTR सुरक्षित रूप से दर्ज हुआ (Pending Verification)। Admin सत्यापन के तुरंत बाद प्रीमियम प्लान सक्रिय होगा।'
      );
    } catch {
      flash('err', 'नेटवर्क त्रुटि।');
    } finally {
      setSubmittingUtr(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await fetch('/api/studio/profile', {
        method: 'PATCH',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify(profileForm),
      });
      const data = await res.json();
      if (!res.ok) {
        flash('err', data.error || 'प्रोफ़ाइल सेव नहीं हो सकी।');
        return;
      }
      if (data.dashboard) applyDashboard(data.dashboard);
      flash('ok', 'स्टूडियो प्रोफ़ाइल सफलतापूर्वक अपडेट हुई।');
    } catch {
      flash('err', 'नेटवर्क त्रुटि।');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleLogoFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      flash('err', 'लोगो इमेज 3 MB से छोटी होनी चाहिए।');
      return;
    }
    setUploadingLogo(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Read error'));
        reader.readAsDataURL(file);
      });
      const res = await fetch('/api/studio/profile/logo', {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: base64 }),
      });
      const data = await res.json();
      if (!res.ok) {
        flash('err', data.error || 'लोगो अपलोड नहीं हो सका।');
        return;
      }
      if (data.dashboard) applyDashboard(data.dashboard);
      flash('ok', 'स्टूडियो लोगो अपडेट हो गया।');
    } catch {
      flash('err', 'लोगो अपलोड में त्रुटि हुई।');
    } finally {
      setUploadingLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = '';
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pwdForm.newPassword !== pwdForm.confirmPassword) {
      flash('err', 'नया पासवर्ड और कन्फर्म पासवर्ड मेल नहीं खाते।');
      return;
    }
    setSavingPwd(true);
    try {
      const res = await fetch('/api/studio/auth/change-password', {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify(pwdForm),
      });
      const data = await res.json();
      if (!res.ok) {
        flash('err', data.error || 'पासवर्ड नहीं बदला जा सका।');
        return;
      }
      setPwdForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      flash('ok', 'पासवर्ड सफलतापूर्वक बदल दिया गया।');
    } catch {
      flash('err', 'नेटवर्क त्रुटि।');
    } finally {
      setSavingPwd(false);
    }
  };

  const handleLogoutClick = async () => {
    try {
      await fetch('/api/studio/auth/logout', { method: 'POST', headers: authHeaders });
    } catch {
      // ignore network failure on logout
    }
    onLogout();
  };

  const filteredProjects = useMemo(() => {
    const list = dashboard?.projects || [];
    const q = projectSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (p) =>
        p.groomName.toLowerCase().includes(q) ||
        p.brideName.toLowerCase().includes(q) ||
        p.venueCity.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q)
    );
  }, [dashboard, projectSearch]);

  const filteredCustomers = useMemo(() => {
    const list = dashboard?.customers || [];
    const q = custSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.coupleTitle.toLowerCase().includes(q) ||
        c.contactName.toLowerCase().includes(q) ||
        c.mobile.includes(q) ||
        c.city.toLowerCase().includes(q)
    );
  }, [dashboard, custSearch]);

  const storagePct = dashboard
    ? Math.min(
        100,
        Math.round(
          (dashboard.stats.storageUsedBytes /
            Math.max(1, dashboard.stats.storageLimitBytes)) *
            100
        )
      )
    : 0;

  const navItems: Array<{
    id: StudioDashboardTab;
    label: string;
    icon: React.ReactNode;
    count?: number;
  }> = [
    { id: 'overview', label: 'ओवरव्यू', icon: <LayoutDashboard className="h-4 w-4" /> },
    {
      id: 'projects',
      label: 'मेरी वेडिंग वेबसाइट्स',
      icon: <Heart className="h-4 w-4" />,
      count: dashboard?.stats.projectsCount,
    },
    {
      id: 'customers',
      label: 'ग्राहक (CRM)',
      icon: <Users className="h-4 w-4" />,
      count: dashboard?.stats.customersCount,
    },
    { id: 'subscription', label: 'सब्सक्रिप्शन व बिलिंग', icon: <Crown className="h-4 w-4" /> },
    { id: 'profile', label: 'प्रोफ़ाइल व ब्रांडिंग', icon: <UserCog className="h-4 w-4" /> },
  ];

  const inputCls =
    'w-full rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-3 py-2 text-sm text-[#F4F1EA] placeholder-[#7B8EAD] focus:border-[#D6B26C] focus:outline-none';

  const sub = dashboard?.subscription;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#070E1D] text-[#F4F1EA]"
      role="dialog"
      aria-modal="true"
      aria-label="Studio User Dashboard"
    >
      {/* Top Bar */}
      <header className="flex h-16 shrink-0 items-center justify-between border-b border-[#D6B26C]/20 bg-[#0B152B] px-4 sm:px-6">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileNavOpen((v) => !v)}
            className="rounded-lg border border-[#D6B26C]/25 p-2 text-[#DCE2EE] lg:hidden cursor-pointer"
            aria-label="मेनू"
          >
            <Menu className="h-4 w-4" />
          </button>
          {dashboard?.user.logoUrl ? (
            <img
              src={dashboard.user.logoUrl}
              alt={dashboard.user.studioName}
              className="h-9 w-9 rounded-lg object-cover border border-[#D6B26C]/40"
            />
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#D6B26C]/40 bg-[#101E3A] font-display text-lg font-bold text-[#FBE6B2]">
              {(dashboard?.user.studioName || 'RK').slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <h1 className="truncate text-sm sm:text-base font-bold text-[#FBE6B2]">
              {dashboard?.user.studioName || 'Studio Dashboard'}
            </h1>
            <p className="truncate text-[11px] text-[#9EB0CE]">
              {dashboard?.user.ownerName} ·{' '}
              <span
                className={
                  sub?.isPremiumActive ? 'text-emerald-300 font-semibold' : 'text-[#D6B26C]'
                }
              >
                {sub?.isPremiumActive
                  ? `${sub.planName} (${sub.remainingDays} दिन शेष)`
                  : sub?.status === 'expired'
                    ? 'प्लान समाप्त (डेटा सुरक्षित)'
                    : 'Free Studio Account'}
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadDashboard}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/25 px-3 py-1.5 text-xs font-medium text-[#DCE2EE] hover:border-[#D6B26C] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            रिफ्रेश
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/30 bg-[#101E3A] px-3 py-1.5 text-xs font-semibold text-[#FBE6B2] hover:border-[#D6B26C] cursor-pointer"
          >
            <X className="h-4 w-4" />
            <span className="hidden sm:inline">वेबसाइट पर लौटें</span>
          </button>
        </div>
      </header>

      <div className="relative flex flex-1 overflow-hidden">
        {/* Desktop Sidebar & Mobile Drawer */}
        <aside
          className={`${
            mobileNavOpen ? 'fixed inset-y-16 left-0 z-40 flex' : 'hidden'
          } lg:static lg:flex w-64 shrink-0 flex-col justify-between border-r border-[#D6B26C]/20 bg-[#0B152B] p-4`}
        >
          <nav className="space-y-1">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#D6B26C] text-[#070E1D] font-bold'
                      : 'text-[#DCE2EE] hover:bg-[#101E3A] hover:text-[#FBE6B2]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {item.icon}
                    {item.label}
                  </span>
                  {item.count !== undefined && (
                    <span
                      className={`text-xs tabular-nums ${
                        active ? 'text-[#070E1D]/80 font-bold' : 'text-[#9EB0CE]'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="space-y-3 border-t border-[#D6B26C]/15 pt-4">
            {/* Storage Meter */}
            <div className="rounded-xl border border-[#D6B26C]/20 bg-[#101E3A] p-3">
              <div className="flex items-center justify-between text-[11px] text-[#9EB0CE]">
                <span>स्टोरेज उपयोग</span>
                <span className="tabular-nums text-[#FBE6B2] font-semibold">
                  {storagePct}%
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#070E1D]">
                <div
                  className="h-full bg-[#D6B26C] transition-all"
                  style={{ width: `${storagePct}%` }}
                />
              </div>
              <p className="mt-1.5 text-[11px] text-[#9EB0CE] tabular-nums">
                {formatBytes(dashboard?.stats.storageUsedBytes || 0)} /{' '}
                {formatBytes(dashboard?.stats.storageLimitBytes || 0)}
              </p>
            </div>

            <button
              type="button"
              onClick={handleLogoutClick}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/35 bg-rose-950/30 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-950/60 transition-colors cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              सुरक्षित लॉगआउट
            </button>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-6xl space-y-6">
            {banner && (
              <div
                className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
                  banner.type === 'ok'
                    ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
                    : 'border-rose-500/40 bg-rose-950/40 text-rose-200'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {banner.type === 'ok' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" />
                  )}
                  <span>{banner.text}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setBanner(null)}
                  className="text-xs opacity-75 hover:opacity-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* Expiry / Suspension Warning */}
            {sub?.expiryWarning && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#D6B26C]/45 bg-[#16274B] px-4 py-3.5">
                <div className="flex items-start gap-2.5 text-xs sm:text-sm text-[#FBE6B2]">
                  <Clock className="h-4 w-4 shrink-0 mt-0.5 text-[#D6B26C]" />
                  <span>{sub.expiryWarning}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('subscription')}
                  className="shrink-0 rounded-lg bg-[#D6B26C] px-3.5 py-2 text-xs font-bold text-[#070E1D] hover:bg-[#E5C787] cursor-pointer"
                >
                  प्लान रिन्यू करें
                </button>
              </div>
            )}

            {loading && !dashboard ? (
              <div className="rounded-2xl border border-[#D6B26C]/20 bg-[#101E3A] p-12 text-center text-sm text-[#9EB0CE]">
                आपका स्टूडियो डैशबोर्ड लोड हो रहा है...
              </div>
            ) : dashboard ? (
              <>
                {/* OVERVIEW TAB */}
                {tab === 'overview' && (
                  <div className="space-y-6">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#FBE6B2]">
                          नमस्ते, {dashboard.user.ownerName}
                        </h2>
                        <p className="mt-1 text-sm text-[#9EB0CE]">
                          अपनी सभी वेडिंग वेबसाइट्स, फ़ोटो, वीडियो, ग्राहक और सब्सक्रिप्शन एक ही स्थान से मैनेज करें।
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setTab('projects');
                          setShowCreateForm(true);
                          setSelectedSlug(null);
                        }}
                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#D6B26C] px-4 py-2.5 text-sm font-bold text-[#070E1D] hover:bg-[#E5C787] cursor-pointer"
                      >
                        <Plus className="h-4 w-4" />
                        नई वेडिंग वेबसाइट बनाएं
                      </button>
                    </div>

                    {/* KPI Strip */}
                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
                      {[
                        { label: 'वेडिंग प्रोजेक्ट्स', value: dashboard.stats.projectsCount, sub: 'असीमित मुफ़्त' },
                        { label: 'अपलोडेड फ़ोटो', value: dashboard.stats.photosCount, sub: 'हाई-रेज़ गैलरी' },
                        { label: 'अपलोडेड वीडियो', value: dashboard.stats.videosCount, sub: 'MP4 / WebM' },
                        { label: 'कुल ग्राहक', value: dashboard.stats.customersCount, sub: 'CRM रिकॉर्ड' },
                        { label: 'कुल डाउनलोड्स', value: dashboard.stats.totalDownloads, sub: `PDF: ${dashboard.stats.pdfDownloads} · ZIP: ${dashboard.stats.zipDownloads}` },
                        { label: 'RSVP अतिथि', value: dashboard.stats.totalGuests, sub: `${dashboard.stats.rsvpsCount} प्रविष्टियाँ` },
                      ].map((kpi) => (
                        <div
                          key={kpi.label}
                          className="rounded-xl border border-[#D6B26C]/20 bg-[#101E3A] p-4"
                        >
                          <p className="text-[11px] font-medium text-[#9EB0CE]">{kpi.label}</p>
                          <p className="mt-1.5 text-2xl font-bold text-[#FBE6B2] tabular-nums">
                            {kpi.value}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#7B8EAD] truncate">{kpi.sub}</p>
                        </div>
                      ))}
                    </div>

                    {/* Subscription Summary Card */}
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                      <div className="lg:col-span-2 rounded-2xl border border-[#D6B26C]/25 bg-[#101E3A] p-5">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#D6B26C]">
                              SUBSCRIPTION STATUS
                            </p>
                            <h3 className="mt-1 text-xl font-bold text-[#F4F1EA]">
                              {dashboard.subscription.planName}
                            </h3>
                            <p className="mt-1 text-xs text-[#9EB0CE]">
                              {dashboard.subscription.isPremiumActive
                                ? `प्रारंभ: ${formatDateShort(dashboard.subscription.startDate)} · समाप्ति: ${formatDateShort(dashboard.subscription.expiryDate)}`
                                : 'मुफ़्त में असीमित वेडिंग वेबसाइट्स बनाएं व सेव करें। PDF व हाई-रेज़ ZIP डाउनलोड के लिए ₹700 (7 दिन) या ₹1,500 (1 माह) प्लान लें।'}
                            </p>
                          </div>
                          <span
                            className={`rounded-md border px-2.5 py-1 text-xs font-bold uppercase ${
                              dashboard.subscription.isPremiumActive
                                ? 'border-emerald-400/40 bg-emerald-950/50 text-emerald-300'
                                : dashboard.subscription.status === 'expired'
                                  ? 'border-amber-400/40 bg-amber-950/50 text-amber-300'
                                  : 'border-[#D6B26C]/35 bg-[#070E1D] text-[#D6B26C]'
                            }`}
                          >
                            {dashboard.subscription.isPremiumActive
                              ? `${dashboard.subscription.remainingDays} दिन शेष`
                              : dashboard.subscription.status === 'expired'
                                ? 'EXPIRED'
                                : 'FREE TIER'}
                          </span>
                        </div>
                        <div className="mt-4 flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setTab('subscription')}
                            className="rounded-lg bg-[#D6B26C] px-4 py-2 text-xs font-bold text-[#070E1D] hover:bg-[#E5C787] cursor-pointer"
                          >
                            {dashboard.subscription.isPremiumActive
                              ? 'प्लान रिन्यू / बढ़ाएं'
                              : 'प्रीमियम प्लान अपग्रेड करें (₹700 से)'}
                          </button>
                          <span className="text-xs text-[#9EB0CE] inline-flex items-center gap-1.5">
                            <ShieldCheck className="h-3.5 w-3.5 text-[#D6B26C]" />
                            प्लान समाप्त होने पर भी आपका डेटा कभी डिलीट नहीं होता।
                          </span>
                        </div>
                      </div>

                      <div className="rounded-2xl border border-[#D6B26C]/20 bg-[#101E3A] p-5 flex flex-col justify-between">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#D6B26C]">
                            STORAGE QUOTA
                          </p>
                          <p className="mt-2 text-2xl font-bold text-[#FBE6B2] tabular-nums">
                            {formatBytes(dashboard.stats.storageUsedBytes)}
                          </p>
                          <p className="text-xs text-[#9EB0CE] tabular-nums">
                            कुल सीमा: {formatBytes(dashboard.stats.storageLimitBytes)}
                          </p>
                        </div>
                        <div className="mt-4">
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[#070E1D]">
                            <div
                              className="h-full bg-[#D6B26C]"
                              style={{ width: `${storagePct}%` }}
                            />
                          </div>
                          <p className="mt-1.5 text-[11px] text-[#9EB0CE]">
                            {storagePct}% उपयोग किया गया
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Recent Websites */}
                    <div className="rounded-2xl border border-[#D6B26C]/20 bg-[#101E3A] p-5">
                      <div className="mb-4 flex items-center justify-between">
                        <h3 className="text-base font-bold text-[#FBE6B2]">
                          हाल की वेडिंग वेबसाइट्स
                        </h3>
                        <button
                          type="button"
                          onClick={() => setTab('projects')}
                          className="text-xs font-semibold text-[#D6B26C] hover:text-[#FBE6B2] cursor-pointer"
                        >
                          सभी देखें →
                        </button>
                      </div>
                      {dashboard.projects.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-[#D6B26C]/25 bg-[#070E1D]/60 p-8 text-center">
                          <p className="text-sm text-[#DCE2EE]">
                            अभी तक आपने कोई वेडिंग वेबसाइट नहीं बनाई है।
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setTab('projects');
                              setShowCreateForm(true);
                            }}
                            className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#D6B26C] px-4 py-2 text-xs font-bold text-[#070E1D] cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            पहली वेबसाइट मुफ़्त बनाएं
                          </button>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                          {dashboard.projects.slice(0, 6).map((p) => (
                            <div
                              key={p.slug}
                              className="overflow-hidden rounded-xl border border-[#D6B26C]/20 bg-[#0B152B]"
                            >
                              <div className="aspect-[16/9] bg-[#040914] overflow-hidden">
                                <img
                                  src={p.heroImageUrl}
                                  alt={`${p.groomName} & ${p.brideName}`}
                                  className="h-full w-full object-cover"
                                />
                              </div>
                              <div className="p-3.5">
                                <h4 className="font-semibold text-[#FBE6B2] truncate">
                                  {p.groomName} {p.coupleConnector || 'संग'} {p.brideName}
                                </h4>
                                <p className="mt-0.5 text-xs text-[#9EB0CE] truncate">
                                  {p.weddingDateDisplay} · {p.venueCity}
                                </p>
                                <p className="mt-2 text-[11px] text-[#7B8EAD] tabular-nums">
                                  {p.photosCount} फ़ोटो · {p.videosCount} वीडियो · {p.downloads.total} डाउनलोड
                                </p>
                                <div className="mt-3 flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setTab('projects');
                                      loadProjectDetail(p.slug);
                                    }}
                                    className="flex-1 rounded-lg border border-[#D6B26C]/35 bg-[#101E3A] px-2.5 py-1.5 text-xs font-semibold text-[#FBE6B2] hover:border-[#D6B26C] cursor-pointer"
                                  >
                                    मैनेज करें
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openQrForProject(p)}
                                    className="rounded-lg border border-[#D6B26C]/25 p-1.5 text-[#D6B26C] hover:border-[#D6B26C] cursor-pointer"
                                    aria-label="QR Code"
                                  >
                                    <QrCode className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onOpenProjectLive(p.slug)}
                                    className="rounded-lg border border-[#D6B26C]/25 p-1.5 text-[#DCE2EE] hover:border-[#D6B26C] cursor-pointer"
                                    aria-label="लाइव देखें"
                                  >
                                    <ExternalLink className="h-4 w-4" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* PROJECTS TAB */}
                {tab === 'projects' && (
                  <div className="space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#FBE6B2]">
                          मेरी वेडिंग वेबसाइट्स ({dashboard.projects.length})
                        </h2>
                        <p className="text-xs text-[#9EB0CE]">
                          असीमित वेडिंग वेबसाइट्स बनाएं, फ़ोटो-वीडियो अपलोड करें, PDF/ZIP डाउनलोड व QR कोड शेयर करें।
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setShowCreateForm((v) => !v);
                          setSelectedSlug(null);
                        }}
                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#D6B26C] px-4 py-2.5 text-xs sm:text-sm font-bold text-[#070E1D] hover:bg-[#E5C787] cursor-pointer"
                      >
                        <Plus className="h-4 w-4" />
                        {showCreateForm ? 'फॉर्म बंद करें' : 'नई वेडिंग वेबसाइट बनाएं'}
                      </button>
                    </div>

                    {showCreateForm && (
                      <form
                        onSubmit={handleCreateProject}
                        className="rounded-2xl border border-[#D6B26C]/35 bg-[#101E3A] p-5 space-y-4"
                      >
                        <h3 className="text-base font-bold text-[#FBE6B2]">
                          नया वेडिंग प्रोजेक्ट जोड़ें (मुफ़्त व असीमित)
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          <div>
                            <label className="mb-1 block text-xs text-[#DCE2EE]">वर का नाम *</label>
                            <input
                              type="text"
                              required
                              value={newProj.groomName}
                              onChange={(e) => setNewProj({ ...newProj, groomName: e.target.value })}
                              placeholder="जैसे: Rajaram"
                              className={inputCls}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs text-[#DCE2EE]">वधू का नाम *</label>
                            <input
                              type="text"
                              required
                              value={newProj.brideName}
                              onChange={(e) => setNewProj({ ...newProj, brideName: e.target.value })}
                              placeholder="जैसे: Pooja"
                              className={inputCls}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs text-[#DCE2EE]">विवाह दिनांक</label>
                            <input
                              type="text"
                              value={newProj.weddingDateDisplay}
                              onChange={(e) =>
                                setNewProj({ ...newProj, weddingDateDisplay: e.target.value })
                              }
                              placeholder="25 नवम्बर 2026"
                              className={inputCls}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs text-[#DCE2EE]">दिन</label>
                            <input
                              type="text"
                              value={newProj.weddingDay}
                              onChange={(e) => setNewProj({ ...newProj, weddingDay: e.target.value })}
                              placeholder="बुधवार"
                              className={inputCls}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs text-[#DCE2EE]">वर के पिता (ऊपर)</label>
                            <input
                              type="text"
                              value={newProj.groomFather}
                              onChange={(e) => setNewProj({ ...newProj, groomFather: e.target.value })}
                              placeholder="श्री ..."
                              className={inputCls}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs text-[#DCE2EE]">वर की माता (नीचे)</label>
                            <input
                              type="text"
                              value={newProj.groomMother}
                              onChange={(e) => setNewProj({ ...newProj, groomMother: e.target.value })}
                              placeholder="श्रीमती ..."
                              className={inputCls}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs text-[#DCE2EE]">वधू के पिता (ऊपर)</label>
                            <input
                              type="text"
                              value={newProj.brideFather}
                              onChange={(e) => setNewProj({ ...newProj, brideFather: e.target.value })}
                              placeholder="श्री ..."
                              className={inputCls}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs text-[#DCE2EE]">वधू की माता (नीचे)</label>
                            <input
                              type="text"
                              value={newProj.brideMother}
                              onChange={(e) => setNewProj({ ...newProj, brideMother: e.target.value })}
                              placeholder="श्रीमती ..."
                              className={inputCls}
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="mb-1 block text-xs text-[#DCE2EE]">विवाह स्थल (Venue)</label>
                            <input
                              type="text"
                              value={newProj.venueName}
                              onChange={(e) => setNewProj({ ...newProj, venueName: e.target.value })}
                              placeholder="रॉयल पैलेस गार्डन"
                              className={inputCls}
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="mb-1 block text-xs text-[#DCE2EE]">शहर (City)</label>
                            <input
                              type="text"
                              value={newProj.venueCity}
                              onChange={(e) => setNewProj({ ...newProj, venueCity: e.target.value })}
                              placeholder="रायपुर, छत्तीसगढ़"
                              className={inputCls}
                            />
                          </div>
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setShowCreateForm(false)}
                            className="rounded-lg border border-[#D6B26C]/25 px-4 py-2 text-xs font-semibold text-[#DCE2EE] cursor-pointer"
                          >
                            रद्द करें
                          </button>
                          <button
                            type="submit"
                            disabled={creating}
                            className="rounded-lg bg-[#D6B26C] px-5 py-2 text-xs font-bold text-[#070E1D] hover:bg-[#E5C787] disabled:opacity-60 cursor-pointer"
                          >
                            {creating ? 'बन रहा है...' : 'वेबसाइट बनाएं'}
                          </button>
                        </div>
                      </form>
                    )}

                    {/* Project Detail Editor & Media Uploader */}
                    {selectedSlug && (
                      <div className="rounded-2xl border border-[#D6B26C]/35 bg-[#101E3A] p-5 space-y-6">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D6B26C]/15 pb-4">
                          <div>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedSlug(null);
                                setSelectedProject(null);
                              }}
                              className="text-xs font-semibold text-[#D6B26C] hover:text-[#FBE6B2] cursor-pointer"
                            >
                              ← सभी प्रोजेक्ट्स पर लौटें
                            </button>
                            <h3 className="mt-1 text-xl font-bold text-[#FBE6B2]">
                              {selectedProject
                                ? `${selectedProject.groomName} संग ${selectedProject.brideName}`
                                : 'लोड हो रहा है...'}
                            </h3>
                          </div>
                          {selectedProject && (
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => onOpenProjectLive(selectedProject.slug)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/35 bg-[#0B152B] px-3 py-1.5 text-xs font-semibold text-[#FBE6B2] cursor-pointer"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                लाइव वेबसाइट
                              </button>
                              {onOpenVisualEditor && (
                                <button
                                  type="button"
                                  onClick={() => onOpenVisualEditor(selectedProject.slug)}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/35 bg-[#0B152B] px-3 py-1.5 text-xs font-semibold text-[#DCE2EE] cursor-pointer"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                  पूरा पत्रिका एडिटर
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openQrForProject(selectedProject)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/35 bg-[#0B152B] px-3 py-1.5 text-xs font-semibold text-[#D6B26C] cursor-pointer"
                              >
                                <QrCode className="h-3.5 w-3.5" />
                                लिंक व QR कोड
                              </button>
                              <button
                                type="button"
                                disabled={dlBusy !== null}
                                onClick={() => triggerProjectDownload(selectedProject.slug, 'pdf')}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[#D6B26C] px-3 py-1.5 text-xs font-bold text-[#070E1D] cursor-pointer"
                              >
                                {!dashboard.subscription.isPremiumActive && (
                                  <Lock className="h-3 w-3" />
                                )}
                                <FileText className="h-3.5 w-3.5" />
                                {dlBusy === `${selectedProject.slug}-pdf` ? 'PDF बन रहा...' : 'PDF'}
                              </button>
                              <button
                                type="button"
                                disabled={dlBusy !== null}
                                onClick={() => triggerProjectDownload(selectedProject.slug, 'zip')}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C] px-3 py-1.5 text-xs font-bold text-[#FBE6B2] cursor-pointer"
                              >
                                {!dashboard.subscription.isPremiumActive && (
                                  <Lock className="h-3 w-3" />
                                )}
                                <FolderArchive className="h-3.5 w-3.5" />
                                {dlBusy === `${selectedProject.slug}-zip` ? 'ZIP बन रहा...' : 'ZIP'}
                              </button>
                            </div>
                          )}
                        </div>

                        {loadingProject || !selectedProject ? (
                          <p className="text-sm text-[#9EB0CE]">लोड हो रहा है...</p>
                        ) : (
                          <>
                            {/* Quick Edit Details */}
                            <form
                              onSubmit={handleSaveProjectMeta}
                              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 rounded-xl border border-[#D6B26C]/15 bg-[#0B152B] p-4"
                            >
                              <div>
                                <label className="mb-1 block text-[11px] text-[#9EB0CE]">वर का नाम</label>
                                <input
                                  type="text"
                                  value={editMeta.groomName}
                                  onChange={(e) =>
                                    setEditMeta({ ...editMeta, groomName: e.target.value })
                                  }
                                  className={inputCls}
                                />
                              </div>
                              <div>
                                <label className="mb-1 block text-[11px] text-[#9EB0CE]">वधू का नाम</label>
                                <input
                                  type="text"
                                  value={editMeta.brideName}
                                  onChange={(e) =>
                                    setEditMeta({ ...editMeta, brideName: e.target.value })
                                  }
                                  className={inputCls}
                                />
                              </div>
                              <div>
                                <label className="mb-1 block text-[11px] text-[#9EB0CE]">विवाह दिनांक</label>
                                <input
                                  type="text"
                                  value={editMeta.weddingDateDisplay}
                                  onChange={(e) =>
                                    setEditMeta({
                                      ...editMeta,
                                      weddingDateDisplay: e.target.value,
                                    })
                                  }
                                  className={inputCls}
                                />
                              </div>
                              <div>
                                <label className="mb-1 block text-[11px] text-[#9EB0CE]">दिन</label>
                                <input
                                  type="text"
                                  value={editMeta.weddingDay}
                                  onChange={(e) =>
                                    setEditMeta({ ...editMeta, weddingDay: e.target.value })
                                  }
                                  className={inputCls}
                                />
                              </div>
                              <div>
                                <label className="mb-1 block text-[11px] text-[#9EB0CE]">स्थान</label>
                                <input
                                  type="text"
                                  value={editMeta.venueName}
                                  onChange={(e) =>
                                    setEditMeta({ ...editMeta, venueName: e.target.value })
                                  }
                                  className={inputCls}
                                />
                              </div>
                              <div className="flex items-end gap-2">
                                <div className="flex-1">
                                  <label className="mb-1 block text-[11px] text-[#9EB0CE]">शहर</label>
                                  <input
                                    type="text"
                                    value={editMeta.venueCity}
                                    onChange={(e) =>
                                      setEditMeta({ ...editMeta, venueCity: e.target.value })
                                    }
                                    className={inputCls}
                                  />
                                </div>
                                <button
                                  type="submit"
                                  className="rounded-lg bg-[#D6B26C] px-4 py-2 text-xs font-bold text-[#070E1D] cursor-pointer shrink-0"
                                >
                                  सेव
                                </button>
                              </div>
                            </form>

                            {/* Photo Upload & Gallery */}
                            <div className="space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <h4 className="flex items-center gap-2 text-sm font-bold text-[#FBE6B2]">
                                  <ImageIcon className="h-4 w-4 text-[#D6B26C]" />
                                  वेडिंग फ़ोटो गैलरी ({selectedProject.gallery.length})
                                </h4>
                                <div className="flex items-center gap-2">
                                  <input
                                    type="text"
                                    value={photoCategory}
                                    onChange={(e) => setPhotoCategory(e.target.value)}
                                    placeholder="श्रेणी (जैसे हल्दी)"
                                    className="w-32 rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-2.5 py-1.5 text-xs text-[#F4F1EA]"
                                  />
                                  <input
                                    ref={photoInputRef}
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    multiple
                                    className="hidden"
                                    onChange={(e) => handleUploadPhotos(e.target.files)}
                                  />
                                  <button
                                    type="button"
                                    disabled={uploadingPhotos}
                                    onClick={() => photoInputRef.current?.click()}
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#16274B] border border-[#D6B26C]/40 px-3 py-1.5 text-xs font-semibold text-[#FBE6B2] hover:border-[#D6B26C] cursor-pointer"
                                  >
                                    <Upload className="h-3.5 w-3.5" />
                                    {uploadingPhotos ? 'अपलोड हो रहा...' : 'फ़ोटो अपलोड करें (16 तक)'}
                                  </button>
                                </div>
                              </div>

                              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3">
                                {selectedProject.gallery.map((g) => (
                                  <div
                                    key={g.id}
                                    className="group relative overflow-hidden rounded-xl border border-[#D6B26C]/20 bg-[#070E1D]"
                                  >
                                    <img
                                      src={g.imageUrl}
                                      alt={g.title}
                                      className="aspect-square w-full object-cover"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleDeletePhoto(g.id)}
                                      className="absolute right-1.5 top-1.5 rounded-md bg-[#040914]/85 p-1 text-rose-300 opacity-90 hover:text-rose-200 cursor-pointer"
                                      aria-label="फ़ोटो हटाएं"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                    <p className="truncate px-2 py-1 text-[10px] text-[#DCE2EE]">
                                      {g.title}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            </div>

                            {/* Video Upload & List */}
                            <div className="space-y-3 border-t border-[#D6B26C]/15 pt-5">
                              <h4 className="flex items-center gap-2 text-sm font-bold text-[#FBE6B2]">
                                <Video className="h-4 w-4 text-[#D6B26C]" />
                                वेडिंग वीडियो ({selectedProject.videos?.length || 0})
                              </h4>
                              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 rounded-xl border border-[#D6B26C]/15 bg-[#0B152B] p-3.5">
                                <input
                                  type="text"
                                  value={videoTitle}
                                  onChange={(e) => setVideoTitle(e.target.value)}
                                  placeholder="वीडियो शीर्षक (जैसे Pre-Wedding Teaser)"
                                  className={inputCls}
                                />
                                <input
                                  type="text"
                                  value={videoCategory}
                                  onChange={(e) => setVideoCategory(e.target.value)}
                                  placeholder="श्रेणी (हाइलाइट फ़िल्म)"
                                  className={inputCls}
                                />
                                <input
                                  type="text"
                                  value={videoCaption}
                                  onChange={(e) => setVideoCaption(e.target.value)}
                                  placeholder="संक्षिप्त विवरण"
                                  className={inputCls}
                                />
                                <div>
                                  <input
                                    ref={videoInputRef}
                                    type="file"
                                    accept="video/mp4,video/webm,video/quicktime"
                                    className="hidden"
                                    onChange={(e) => handleUploadVideo(e.target.files)}
                                  />
                                  <button
                                    type="button"
                                    disabled={uploadingVideo}
                                    onClick={() => videoInputRef.current?.click()}
                                    className="flex h-full w-full items-center justify-center gap-1.5 rounded-lg bg-[#D6B26C] px-3 py-2 text-xs font-bold text-[#070E1D] hover:bg-[#E5C787] disabled:opacity-60 cursor-pointer"
                                  >
                                    <Upload className="h-3.5 w-3.5" />
                                    {uploadingVideo ? 'अपलोड हो रहा...' : 'वीडियो चुनें (60MB)'}
                                  </button>
                                </div>
                              </div>

                              {selectedProject.videos && selectedProject.videos.length > 0 && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                  {selectedProject.videos.map((v) => (
                                    <div
                                      key={v.id}
                                      className="overflow-hidden rounded-xl border border-[#D6B26C]/20 bg-[#070E1D]"
                                    >
                                      <video
                                        controls
                                        preload="metadata"
                                        className="aspect-video w-full bg-black"
                                      >
                                        <source src={v.videoUrl} type={v.mimeType || 'video/mp4'} />
                                      </video>
                                      <div className="flex items-center justify-between gap-2 p-3">
                                        <div className="min-w-0">
                                          <p className="truncate text-xs font-semibold text-[#FBE6B2]">
                                            {v.title}
                                          </p>
                                          <p className="truncate text-[11px] text-[#9EB0CE]">
                                            {v.category} · {formatBytes(v.sizeBytes || 0)}
                                          </p>
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteVideo(v.id)}
                                          className="rounded-lg border border-rose-500/35 p-1.5 text-rose-300 hover:bg-rose-950/50 cursor-pointer"
                                          aria-label="वीडियो हटाएं"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    {/* Projects Search & List */}
                    {!selectedSlug && (
                      <>
                        <div className="relative max-w-sm">
                          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#9EB0CE]" />
                          <input
                            type="text"
                            value={projectSearch}
                            onChange={(e) => setProjectSearch(e.target.value)}
                            placeholder="वर/वधू नाम या शहर से खोजें..."
                            className="w-full rounded-xl border border-[#D6B26C]/25 bg-[#101E3A] pl-9 pr-3 py-2 text-sm text-[#F4F1EA] placeholder-[#7B8EAD] focus:border-[#D6B26C] focus:outline-none"
                          />
                        </div>

                        {filteredProjects.length === 0 ? (
                          <div className="rounded-2xl border border-dashed border-[#D6B26C]/25 bg-[#101E3A]/50 p-10 text-center text-sm text-[#9EB0CE]">
                            कोई वेडिंग प्रोजेक्ट नहीं मिला।
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {filteredProjects.map((p) => (
                              <div
                                key={p.slug}
                                className="flex flex-col sm:flex-row gap-4 rounded-2xl border border-[#D6B26C]/20 bg-[#101E3A] p-4"
                              >
                                <img
                                  src={p.heroImageUrl}
                                  alt={`${p.groomName} & ${p.brideName}`}
                                  className="h-36 sm:h-28 sm:w-28 shrink-0 rounded-xl object-cover border border-[#D6B26C]/25"
                                />
                                <div className="flex-1 min-w-0 flex flex-col justify-between">
                                  <div>
                                    <h4 className="font-bold text-[#FBE6B2] truncate">
                                      {p.groomName} {p.coupleConnector || 'संग'} {p.brideName}
                                    </h4>
                                    <p className="text-xs text-[#9EB0CE] truncate">
                                      {p.weddingDateDisplay} · {p.venueName}, {p.venueCity}
                                    </p>
                                    <p className="mt-1.5 text-[11px] text-[#DCE2EE] tabular-nums">
                                      {p.photosCount} फ़ोटो · {p.videosCount} वीडियो ·{' '}
                                      {formatBytes(p.storageBytes)} · {p.downloads.total} डाउनलोड
                                    </p>
                                  </div>
                                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => loadProjectDetail(p.slug)}
                                      className="rounded-lg bg-[#D6B26C] px-3 py-1.5 text-xs font-bold text-[#070E1D] cursor-pointer"
                                    >
                                      फ़ोटो / वीडियो / एडिट
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openQrForProject(p)}
                                      className="rounded-lg border border-[#D6B26C]/30 px-2.5 py-1.5 text-xs text-[#FBE6B2] cursor-pointer inline-flex items-center gap-1"
                                    >
                                      <QrCode className="h-3.5 w-3.5" />
                                      QR
                                    </button>
                                    <button
                                      type="button"
                                      disabled={dlBusy !== null}
                                      onClick={() => triggerProjectDownload(p.slug, 'pdf')}
                                      className="rounded-lg border border-[#D6B26C]/25 px-2.5 py-1.5 text-xs text-[#DCE2EE] cursor-pointer inline-flex items-center gap-1"
                                    >
                                      {!dashboard.subscription.isPremiumActive && (
                                        <Lock className="h-3 w-3 text-[#D6B26C]" />
                                      )}
                                      PDF
                                    </button>
                                    <button
                                      type="button"
                                      disabled={dlBusy !== null}
                                      onClick={() => triggerProjectDownload(p.slug, 'zip')}
                                      className="rounded-lg border border-[#D6B26C]/25 px-2.5 py-1.5 text-xs text-[#DCE2EE] cursor-pointer inline-flex items-center gap-1"
                                    >
                                      {!dashboard.subscription.isPremiumActive && (
                                        <Lock className="h-3 w-3 text-[#D6B26C]" />
                                      )}
                                      ZIP
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onOpenProjectLive(p.slug)}
                                      className="rounded-lg border border-[#D6B26C]/25 p-1.5 text-[#DCE2EE] cursor-pointer"
                                      aria-label="खोलें"
                                    >
                                      <ExternalLink className="h-3.5 w-3.5" />
                                    </button>
                                    {confirmDeleteSlug === p.slug ? (
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteProject(p.slug)}
                                          className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-bold text-white cursor-pointer"
                                        >
                                          हाँ, हटाएं
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteSlug(null)}
                                          className="rounded-lg border border-[#D6B26C]/25 px-2 py-1 text-[11px] text-[#9EB0CE] cursor-pointer"
                                        >
                                          नहीं
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteSlug(p.slug)}
                                        className="rounded-lg border border-rose-500/30 p-1.5 text-rose-300 hover:bg-rose-950/50 cursor-pointer"
                                        aria-label="हटाएं"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* CUSTOMERS CRM TAB */}
                {tab === 'customers' && (
                  <div className="space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#FBE6B2]">
                          ग्राहक प्रबंधन (Customer CRM)
                        </h2>
                        <p className="text-xs text-[#9EB0CE]">
                          केवल आपके स्टूडियो के ग्राहक — पूरी तरह निजी और सुरक्षित।
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCustId(null);
                          setCustForm({
                            coupleTitle: '',
                            contactName: '',
                            mobile: '',
                            whatsapp: '',
                            email: '',
                            city: '',
                            weddingDate: '',
                            linkedProjectSlug: '',
                            notes: '',
                          });
                          setShowCustForm((v) => !v);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#D6B26C] px-4 py-2.5 text-xs font-bold text-[#070E1D] cursor-pointer"
                      >
                        <Plus className="h-4 w-4" />
                        नया ग्राहक जोड़ें
                      </button>
                    </div>

                    {showCustForm && (
                      <form
                        onSubmit={handleSaveCustomer}
                        className="rounded-2xl border border-[#D6B26C]/35 bg-[#101E3A] p-5 space-y-3"
                      >
                        <h3 className="text-sm font-bold text-[#FBE6B2]">
                          {editingCustId ? 'ग्राहक विवरण एडिट करें' : 'नया ग्राहक रिकॉर्ड'}
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          <input
                            type="text"
                            required
                            value={custForm.coupleTitle}
                            onChange={(e) =>
                              setCustForm({ ...custForm, coupleTitle: e.target.value })
                            }
                            placeholder="कपल नाम (जैसे राहुल संग प्रिया) *"
                            className={inputCls}
                          />
                          <input
                            type="text"
                            required
                            value={custForm.contactName}
                            onChange={(e) =>
                              setCustForm({ ...custForm, contactName: e.target.value })
                            }
                            placeholder="संपर्क व्यक्ति *"
                            className={inputCls}
                          />
                          <input
                            type="tel"
                            required
                            value={custForm.mobile}
                            onChange={(e) => setCustForm({ ...custForm, mobile: e.target.value })}
                            placeholder="मोबाइल नंबर *"
                            className={inputCls}
                          />
                          <input
                            type="tel"
                            value={custForm.whatsapp}
                            onChange={(e) => setCustForm({ ...custForm, whatsapp: e.target.value })}
                            placeholder="WhatsApp (वैकल्पिक)"
                            className={inputCls}
                          />
                          <input
                            type="email"
                            value={custForm.email}
                            onChange={(e) => setCustForm({ ...custForm, email: e.target.value })}
                            placeholder="ईमेल (वैकल्पिक)"
                            className={inputCls}
                          />
                          <input
                            type="text"
                            value={custForm.city}
                            onChange={(e) => setCustForm({ ...custForm, city: e.target.value })}
                            placeholder="शहर"
                            className={inputCls}
                          />
                          <input
                            type="text"
                            value={custForm.weddingDate}
                            onChange={(e) =>
                              setCustForm({ ...custForm, weddingDate: e.target.value })
                            }
                            placeholder="विवाह दिनांक"
                            className={inputCls}
                          />
                          <select
                            value={custForm.linkedProjectSlug}
                            onChange={(e) =>
                              setCustForm({ ...custForm, linkedProjectSlug: e.target.value })
                            }
                            className={inputCls}
                          >
                            <option value="">लिंक्ड वेबसाइट (वैकल्पिक)</option>
                            {dashboard.projects.map((p) => (
                              <option key={p.slug} value={p.slug}>
                                {p.groomName} संग {p.brideName}
                              </option>
                            ))}
                          </select>
                        </div>
                        <textarea
                          rows={2}
                          value={custForm.notes}
                          onChange={(e) => setCustForm({ ...custForm, notes: e.target.value })}
                          placeholder="पैकेज / डिलीवरी नोट्स..."
                          className={inputCls}
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setShowCustForm(false)}
                            className="rounded-lg border border-[#D6B26C]/25 px-3 py-1.5 text-xs text-[#DCE2EE] cursor-pointer"
                          >
                            रद्द करें
                          </button>
                          <button
                            type="submit"
                            className="rounded-lg bg-[#D6B26C] px-4 py-1.5 text-xs font-bold text-[#070E1D] cursor-pointer"
                          >
                            सेव करें
                          </button>
                        </div>
                      </form>
                    )}

                    <div className="relative max-w-sm">
                      <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#9EB0CE]" />
                      <input
                        type="text"
                        value={custSearch}
                        onChange={(e) => setCustSearch(e.target.value)}
                        placeholder="ग्राहक, मोबाइल या शहर खोजें..."
                        className="w-full rounded-xl border border-[#D6B26C]/25 bg-[#101E3A] pl-9 pr-3 py-2 text-sm text-[#F4F1EA]"
                      />
                    </div>

                    <div className="overflow-x-auto rounded-2xl border border-[#D6B26C]/20 bg-[#101E3A]">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[#D6B26C]/20 bg-[#0B152B] text-[#D6B26C] uppercase tracking-wider text-[11px]">
                          <tr>
                            <th className="px-4 py-3">कपल / संपर्क</th>
                            <th className="px-4 py-3">मोबाइल / WhatsApp</th>
                            <th className="px-4 py-3">दिनांक / शहर</th>
                            <th className="px-4 py-3">नोट्स</th>
                            <th className="px-4 py-3 text-right">एक्शन</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#D6B26C]/10">
                          {filteredCustomers.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="px-4 py-8 text-center text-[#9EB0CE]">
                                अभी कोई ग्राहक रिकॉर्ड नहीं है।
                              </td>
                            </tr>
                          ) : (
                            filteredCustomers.map((c: StudioCustomerRecord) => {
                              const waDigits = (c.whatsapp || c.mobile).replace(/\D/g, '');
                              const waNum = waDigits.length === 10 ? `91${waDigits}` : waDigits;
                              return (
                                <tr key={c.id} className="hover:bg-[#16274B]/50">
                                  <td className="px-4 py-3">
                                    <p className="font-semibold text-[#FBE6B2]">{c.coupleTitle}</p>
                                    <p className="text-[#9EB0CE]">{c.contactName}</p>
                                  </td>
                                  <td className="px-4 py-3 tabular-nums text-[#DCE2EE]">
                                    <p>{c.mobile}</p>
                                    {waNum && (
                                      <a
                                        href={`https://wa.me/${waNum}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 text-[11px] text-emerald-300 hover:underline mt-0.5"
                                      >
                                        <MessageCircle className="h-3 w-3" />
                                        WhatsApp
                                      </a>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 text-[#DCE2EE]">
                                    <p>{c.weddingDate || '—'}</p>
                                    <p className="text-[#9EB0CE]">{c.city || '—'}</p>
                                  </td>
                                  <td className="px-4 py-3 text-[#9EB0CE] max-w-xs truncate">
                                    {c.notes || '—'}
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    <div className="inline-flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingCustId(c.id);
                                          setCustForm({
                                            coupleTitle: c.coupleTitle,
                                            contactName: c.contactName,
                                            mobile: c.mobile,
                                            whatsapp: c.whatsapp,
                                            email: c.email,
                                            city: c.city,
                                            weddingDate: c.weddingDate,
                                            linkedProjectSlug: c.linkedProjectSlug,
                                            notes: c.notes,
                                          });
                                          setShowCustForm(true);
                                        }}
                                        className="rounded-md border border-[#D6B26C]/25 p-1.5 text-[#DCE2EE] cursor-pointer"
                                      >
                                        <Edit3 className="h-3.5 w-3.5" />
                                      </button>
                                      {confirmDeleteCustId === c.id ? (
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteCustomer(c.id)}
                                          className="rounded-md bg-rose-600 px-2 py-1 text-[11px] font-bold text-white cursor-pointer"
                                        >
                                          हटाएं
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteCustId(c.id)}
                                          className="rounded-md border border-rose-500/30 p-1.5 text-rose-300 cursor-pointer"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* SUBSCRIPTION & BILLING TAB */}
                {tab === 'subscription' && (
                  <div className="space-y-6">
                    <div>
                      <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#FBE6B2]">
                        सब्सक्रिप्शन व सुरक्षित भुगतान
                      </h2>
                      <p className="mt-1 text-xs sm:text-sm text-[#9EB0CE]">
                        रजिस्ट्रेशन व असीमित प्रोजेक्ट्स हमेशा मुफ़्त हैं। प्रीमियम PDF/ZIP/QR कार्ड डाउनलोड के लिए अपना प्लान चुनें।
                      </p>
                    </div>

                    {/* Active Status Bar */}
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5 rounded-2xl border border-[#D6B26C]/30 bg-[#101E3A] p-5">
                      <div>
                        <p className="text-[11px] text-[#9EB0CE]">वर्तमान स्थिति</p>
                        <p className="mt-1 text-base font-bold text-[#FBE6B2]">
                          {dashboard.subscription.planName}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#9EB0CE]">प्रारंभ दिनांक</p>
                        <p className="mt-1 text-sm font-semibold text-[#F4F1EA] tabular-nums">
                          {formatDateShort(dashboard.subscription.startDate)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#9EB0CE]">समाप्ति दिनांक</p>
                        <p className="mt-1 text-sm font-semibold text-[#F4F1EA] tabular-nums">
                          {formatDateShort(dashboard.subscription.expiryDate)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#9EB0CE]">शेष वैधता</p>
                        <p className="mt-1 text-base font-bold text-emerald-300 tabular-nums">
                          {dashboard.subscription.isPremiumActive
                            ? `${dashboard.subscription.remainingDays} दिन (${dashboard.subscription.remainingHours} घंटे)`
                            : '0 दिन (Free Mode)'}
                        </p>
                      </div>
                    </div>

                    {/* Plans Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      {dashboard.allPlans.map((plan) => (
                        <div
                          key={plan.id}
                          className={`flex flex-col justify-between rounded-2xl border p-6 ${
                            plan.durationDays >= 30
                              ? 'border-[#D6B26C] bg-[#16274B]'
                              : 'border-[#D6B26C]/30 bg-[#101E3A]'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D6B26C]">
                                {plan.badge || `${plan.durationDays} DAYS PASS`}
                              </span>
                              <span className="text-xs text-[#9EB0CE] tabular-nums">
                                वैधता: {plan.durationDays} दिन
                              </span>
                            </div>
                            <h3 className="mt-2 font-display text-2xl font-bold text-[#FBE6B2]">
                              {plan.name}
                            </h3>
                            <p className="mt-1 text-xs text-[#DCE2EE]">{plan.tagline}</p>
                            <div className="mt-4 flex items-baseline gap-2">
                              <span className="text-4xl font-bold text-[#F4F1EA] tabular-nums">
                                ₹{plan.priceInr.toLocaleString('en-IN')}
                              </span>
                              <span className="text-xs text-[#9EB0CE]">
                                / {plan.durationDays} दिन (कोई ऑटो-डेबिट नहीं)
                              </span>
                            </div>

                            <ul className="mt-5 space-y-2 text-xs text-[#DCE2EE]">
                              {(plan.highlights || []).map((h, i) => (
                                <li key={i} className="flex items-start gap-2">
                                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#D6B26C] mt-0.5" />
                                  <span>{h}</span>
                                </li>
                              ))}
                            </ul>
                          </div>

                          <div className="mt-6 space-y-2">
                            {dashboard.paymentConfig.razorpayReady ? (
                              <button
                                type="button"
                                disabled={creatingOrder}
                                onClick={() => handleStartCheckout(plan, 'razorpay')}
                                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#D6B26C] px-3 py-2.5 text-xs font-bold text-[#070E1D] hover:bg-[#E5C787] disabled:opacity-60 cursor-pointer"
                              >
                                <CreditCard className="h-4 w-4" />
                                {dashboard.subscription.isPremiumActive
                                  ? 'तुरंत रिन्यू (Razorpay · Card/UPI)'
                                  : 'Online Pay (Razorpay · तुरंत सक्रिय)'}
                              </button>
                            ) : null}

                            {(!dashboard.paymentConfig.razorpayReady ||
                              dashboard.paymentConfig.razorpayAutoFallbackToUpi) && (
                              <div className="grid grid-cols-2 gap-2">
                                <button
                                  type="button"
                                  disabled={creatingOrder}
                                  onClick={() => handleStartCheckout(plan, 'qr')}
                                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-bold cursor-pointer ${
                                    dashboard.paymentConfig.razorpayReady
                                      ? 'border border-[#D6B26C]/50 bg-[#0B152B] text-[#FBE6B2] hover:border-[#D6B26C]'
                                      : 'bg-[#D6B26C] text-[#070E1D] hover:bg-[#E5C787]'
                                  }`}
                                >
                                  <QrCode className="h-4 w-4" />
                                  {dashboard.subscription.isPremiumActive ? 'रिन्यू (QR)' : 'QR से भुगतान'}
                                </button>
                                <button
                                  type="button"
                                  disabled={creatingOrder}
                                  onClick={() => handleStartCheckout(plan, 'upi')}
                                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D6B26C]/50 bg-[#0B152B] px-3 py-2.5 text-xs font-bold text-[#FBE6B2] hover:border-[#D6B26C] cursor-pointer"
                                >
                                  <Smartphone className="h-4 w-4" />
                                  UPI ऐप से दें
                                </button>
                              </div>
                            )}

                            {!dashboard.paymentConfig.razorpayReady && (
                              <p className="text-center text-[10px] text-[#9EB0CE]">
                                Card / NetBanking (Razorpay) जल्द सक्रिय होगा
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Checkout Panel */}
                    {checkoutPlan && activeOrder && (
                      <div className="rounded-2xl border border-[#D6B26C] bg-[#0B152B] p-6 space-y-5">
                        <div className="flex items-start justify-between gap-3 border-b border-[#D6B26C]/20 pb-4">
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#D6B26C]">
                              SECURE PAYMENT CHECKOUT · {activeOrder.payment.orderId}
                            </p>
                            <h3 className="mt-1 text-xl font-bold text-[#FBE6B2]">
                              {checkoutPlan.name} — ₹{checkoutPlan.priceInr.toLocaleString('en-IN')} ({checkoutPlan.durationDays} दिन)
                            </h3>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveOrder(null);
                              setCheckoutPlan(null);
                            }}
                            className="rounded-lg border border-[#D6B26C]/25 p-1.5 text-[#9EB0CE] cursor-pointer"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                          <div className="flex flex-col items-center rounded-xl border border-[#D6B26C]/25 bg-[#101E3A] p-5 text-center">
                            <div className="rounded-xl bg-white p-3">
                              <img
                                src={activeOrder.upiQrDataUrl}
                                alt="UPI Payment QR"
                                className="h-52 w-52"
                              />
                            </div>
                            <p className="mt-3 text-xs font-semibold text-[#FBE6B2]">
                              PhonePe · Google Pay · Paytm · BHIM से स्कैन करें
                            </p>
                            <div className="mt-2 flex items-center gap-2 rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-3 py-1.5 text-xs">
                              <span className="font-mono text-[#DCE2EE]">
                                {dashboard.paymentConfig.upiId}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  copyText('upi', dashboard.paymentConfig.upiId)
                                }
                                className="text-[#D6B26C] cursor-pointer"
                              >
                                {copiedKey === 'upi' ? (
                                  <Check className="h-3.5 w-3.5" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                            <a
                              href={activeOrder.upiDeepLink}
                              className="mt-3 inline-flex items-center gap-2 rounded-lg bg-[#D6B26C] px-4 py-2 text-xs font-bold text-[#070E1D] hover:bg-[#E5C787]"
                            >
                              <CreditCard className="h-3.5 w-3.5" />
                              सीधा UPI ऐप खोलें (₹{checkoutPlan.priceInr})
                            </a>
                            <p className="mt-3 text-[11px] leading-relaxed text-[#9EB0CE]">
                              {dashboard.paymentConfig.paymentInstructions}
                            </p>
                          </div>

                          <form onSubmit={handleSubmitUtr} className="space-y-4">
                            <div className="rounded-xl border border-[#D6B26C]/20 bg-[#101E3A] p-4 text-xs text-[#DCE2EE] space-y-1">
                              <p className="font-bold text-[#FBE6B2]">
                                चरण 2: भुगतान सत्यापन (UTR दर्ज करें)
                              </p>
                              <p className="text-[#9EB0CE]">
                                फ़र्ज़ी भुगतान रोकने हेतु हर UTR सर्वर पर सुरक्षित रूप से जांचा जाता है। डुप्लिकेट UTR स्वतः अस्वीकार हो जाता है और Admin सत्यापन के बाद ही प्लान सक्रिय होता है।
                              </p>
                            </div>

                            <div>
                              <label className="mb-1 block text-xs font-medium text-[#DCE2EE]">
                                12-अंकीय UTR / Transaction Reference नंबर *
                              </label>
                              <input
                                type="text"
                                required
                                minLength={8}
                                maxLength={30}
                                value={utrInput}
                                onChange={(e) => setUtrInput(e.target.value.toUpperCase())}
                                placeholder="जैसे: 434218905612"
                                className={`${inputCls} font-mono uppercase tracking-wider`}
                              />
                            </div>

                            <div>
                              <label className="mb-1 block text-xs font-medium text-[#DCE2EE]">
                                आपकी UPI ID (वैकल्पिक)
                              </label>
                              <input
                                type="text"
                                value={payerUpiInput}
                                onChange={(e) => setPayerUpiInput(e.target.value)}
                                placeholder="yourname@okaxis"
                                className={inputCls}
                              />
                            </div>

                            <button
                              type="submit"
                              disabled={submittingUtr}
                              className="w-full rounded-xl bg-[#D6B26C] px-4 py-3 text-sm font-bold text-[#070E1D] hover:bg-[#E5C787] disabled:opacity-60 cursor-pointer"
                            >
                              {submittingUtr
                                ? 'सबमिट हो रहा है...'
                                : 'UTR सत्यापन हेतु सबमिट करें'}
                            </button>

                            <p className="text-[11px] text-[#9EB0CE]">
                              {dashboard.paymentConfig.razorpayReady
                                ? 'ऑनलाइन गेटवे (Razorpay) सक्रिय है — ऊपर प्लान कार्ड से तुरंत Card/UPI भुगतान भी कर सकते हैं।'
                                : 'ऑनलाइन कार्ड/नेटबैंकिंग गेटवे (Razorpay) वेबसाइट पब्लिक होने के बाद सक्रिय किया जाएगा। अभी UPI / QR से सुरक्षित भुगतान करें।'}
                            </p>
                          </form>
                        </div>
                      </div>
                    )}

                    {/* Free vs Premium Matrix */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="rounded-xl border border-[#D6B26C]/20 bg-[#101E3A] p-4">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-[#D6B26C]">
                          मुफ़्त अकाउंट (हमेशा फ्री)
                        </h4>
                        <ul className="mt-2.5 space-y-1.5 text-xs text-[#DCE2EE]">
                          <li>• मुफ़्त रजिस्ट्रेशन व सुरक्षित लॉगिन</li>
                          <li>• असीमित वेडिंग प्रोजेक्ट्स बनाना व सेव करना</li>
                          <li>• सभी विवरण, फ़ोटो व वीडियो एडिट करना</li>
                          <li>• ग्राहक प्रोफ़ाइल (CRM) प्रबंधन</li>
                          <li>• कॉन्टैक्ट कार्ड व डिजिटल पत्रिका</li>
                        </ul>
                      </div>
                      <div className="rounded-xl border border-[#D6B26C]/35 bg-[#16274B]/70 p-4">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-[#FBE6B2]">
                          प्रीमियम सब्सक्रिप्शन फ़ीचर्स
                        </h4>
                        <ul className="mt-2.5 space-y-1.5 text-xs text-[#DCE2EE]">
                          <li>• संपूर्ण वेडिंग एल्बम A4 PDF डाउनलोड</li>
                          <li>• सभी हाई-रेज़ोल्यूशन फ़ोटो ZIP डाउनलोड</li>
                          <li>• सोशल मीडिया रीसाइज़्ड पैक ZIP</li>
                          <li>• एडवांस्ड Royal QR शेयर कार्ड PNG</li>
                          <li>• प्रीमियम टेम्पलेट्स व कस्टम ब्रांडिंग (बिना डाउनलोड सीमा)</li>
                        </ul>
                      </div>
                    </div>

                    {/* Payment History & Receipts */}
                    <div className="rounded-2xl border border-[#D6B26C]/20 bg-[#101E3A] p-5">
                      <h3 className="mb-3 flex items-center gap-2 text-base font-bold text-[#FBE6B2]">
                        <Receipt className="h-4 w-4 text-[#D6B26C]" />
                        भुगतान इतिहास एवं रसीदें ({dashboard.payments.length})
                      </h3>
                      {dashboard.payments.length === 0 ? (
                        <p className="text-xs text-[#9EB0CE]">अभी तक कोई भुगतान रिकॉर्ड नहीं है।</p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-[#D6B26C]/15 text-[#9EB0CE] text-[11px] uppercase">
                              <tr>
                                <th className="py-2.5 pr-3">ऑर्डर / रसीद</th>
                                <th className="py-2.5 pr-3">प्लान</th>
                                <th className="py-2.5 pr-3">राशि</th>
                                <th className="py-2.5 pr-3">UTR / रेफ़रेंस</th>
                                <th className="py-2.5 pr-3">स्थिति</th>
                                <th className="py-2.5 text-right">रसीद</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#D6B26C]/10">
                              {dashboard.payments.map((pay) => (
                                <tr key={pay.id}>
                                  <td className="py-2.5 pr-3">
                                    <p className="font-mono font-semibold text-[#F4F1EA]">
                                      {pay.receiptNumber || pay.orderId}
                                    </p>
                                    <p className="text-[10px] text-[#9EB0CE]">
                                      {formatDateShort(pay.createdAt)}
                                    </p>
                                  </td>
                                  <td className="py-2.5 pr-3 text-[#DCE2EE]">
                                    {pay.planName} ({pay.durationDays}d)
                                  </td>
                                  <td className="py-2.5 pr-3 font-bold text-[#FBE6B2] tabular-nums">
                                    ₹{pay.amountInr.toLocaleString('en-IN')}
                                  </td>
                                  <td className="py-2.5 pr-3 font-mono text-[#9EB0CE]">
                                    {pay.utrNumber || '—'}
                                  </td>
                                  <td className="py-2.5 pr-3">
                                    <span
                                      className={`font-semibold ${
                                        pay.status === 'verified'
                                          ? 'text-emerald-300'
                                          : pay.status === 'pending_verification'
                                            ? 'text-amber-300'
                                            : pay.status === 'rejected'
                                              ? 'text-rose-300'
                                              : 'text-[#9EB0CE]'
                                      }`}
                                    >
                                      {pay.status === 'verified'
                                        ? 'Verified ✓'
                                        : pay.status === 'pending_verification'
                                          ? 'Pending Check'
                                          : pay.status === 'rejected'
                                            ? 'Rejected'
                                            : 'Initiated'}
                                    </span>
                                    {pay.adminNote && (
                                      <p className="text-[10px] text-[#9EB0CE] max-w-[160px] truncate">
                                        {pay.adminNote}
                                      </p>
                                    )}
                                  </td>
                                  <td className="py-2.5 text-right">
                                    {pay.status === 'verified' ? (
                                      <button
                                        type="button"
                                        onClick={() => downloadPaymentReceiptPng(pay)}
                                        className="inline-flex items-center gap-1 rounded-md border border-[#D6B26C]/40 px-2.5 py-1 text-[11px] font-semibold text-[#FBE6B2] hover:border-[#D6B26C] cursor-pointer"
                                      >
                                        <Download className="h-3 w-3" />
                                        PNG रसीद
                                      </button>
                                    ) : (
                                      <span className="text-[11px] text-[#7B8EAD]">—</span>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* PROFILE & BRANDING TAB */}
                {tab === 'profile' && (
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    <form
                      onSubmit={handleSaveProfile}
                      className="lg:col-span-2 rounded-2xl border border-[#D6B26C]/25 bg-[#101E3A] p-6 space-y-4"
                    >
                      <h2 className="font-display text-2xl font-semibold text-[#FBE6B2]">
                        स्टूडियो प्रोफ़ाइल व संपर्क विवरण
                      </h2>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <label className="mb-1 block text-xs text-[#DCE2EE]">स्टूडियो नाम</label>
                          <input
                            type="text"
                            required
                            value={profileForm.studioName}
                            onChange={(e) =>
                              setProfileForm({ ...profileForm, studioName: e.target.value })
                            }
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs text-[#DCE2EE]">ओनर का नाम</label>
                          <input
                            type="text"
                            required
                            value={profileForm.ownerName}
                            onChange={(e) =>
                              setProfileForm({ ...profileForm, ownerName: e.target.value })
                            }
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs text-[#DCE2EE]">मोबाइल नंबर</label>
                          <input
                            type="tel"
                            required
                            value={profileForm.mobile}
                            onChange={(e) =>
                              setProfileForm({ ...profileForm, mobile: e.target.value })
                            }
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs text-[#DCE2EE]">WhatsApp नंबर</label>
                          <input
                            type="tel"
                            value={profileForm.whatsapp}
                            onChange={(e) =>
                              setProfileForm({ ...profileForm, whatsapp: e.target.value })
                            }
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs text-[#DCE2EE]">शहर</label>
                          <input
                            type="text"
                            value={profileForm.city}
                            onChange={(e) =>
                              setProfileForm({ ...profileForm, city: e.target.value })
                            }
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs text-[#DCE2EE]">ईमेल (लॉगिन)</label>
                          <input
                            type="email"
                            disabled
                            value={dashboard.user.email}
                            className={`${inputCls} opacity-60 cursor-not-allowed`}
                          />
                        </div>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs text-[#DCE2EE]">स्टूडियो पता</label>
                        <input
                          type="text"
                          value={profileForm.address}
                          onChange={(e) =>
                            setProfileForm({ ...profileForm, address: e.target.value })
                          }
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs text-[#DCE2EE]">स्टूडियो परिचय (Bio)</label>
                        <textarea
                          rows={2}
                          value={profileForm.bio}
                          onChange={(e) =>
                            setProfileForm({ ...profileForm, bio: e.target.value })
                          }
                          className={inputCls}
                        />
                      </div>
                      <label className="flex items-center gap-2 text-xs text-[#DCE2EE] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={profileForm.syncToProjects}
                          onChange={(e) =>
                            setProfileForm({ ...profileForm, syncToProjects: e.target.checked })
                          }
                          className="accent-[#D6B26C]"
                        />
                        स्टूडियो नाम व WhatsApp मेरी सभी वेडिंग वेबसाइट्स पर स्वतः अपडेट करें
                      </label>
                      <button
                        type="submit"
                        disabled={savingProfile}
                        className="rounded-xl bg-[#D6B26C] px-5 py-2.5 text-sm font-bold text-[#070E1D] hover:bg-[#E5C787] disabled:opacity-60 cursor-pointer"
                      >
                        {savingProfile ? 'सेव हो रहा है...' : 'प्रोफ़ाइल सेव करें'}
                      </button>
                    </form>

                    <div className="space-y-5">
                      {/* Logo Upload */}
                      <div className="rounded-2xl border border-[#D6B26C]/25 bg-[#101E3A] p-5 text-center">
                        <h3 className="text-sm font-bold text-[#FBE6B2]">स्टूडियो लोगो</h3>
                        <div className="mx-auto mt-3 flex h-24 w-24 items-center justify-center overflow-hidden rounded-2xl border border-[#D6B26C]/40 bg-[#070E1D]">
                          {dashboard.user.logoUrl ? (
                            <img
                              src={dashboard.user.logoUrl}
                              alt="Studio Logo"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <span className="font-display text-3xl font-bold text-[#D6B26C]">
                              {dashboard.user.studioName.slice(0, 2).toUpperCase()}
                            </span>
                          )}
                        </div>
                        <input
                          ref={logoInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => handleLogoFile(e.target.files)}
                        />
                        <button
                          type="button"
                          disabled={uploadingLogo}
                          onClick={() => logoInputRef.current?.click()}
                          className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/40 bg-[#0B152B] px-4 py-2 text-xs font-semibold text-[#FBE6B2] hover:border-[#D6B26C] cursor-pointer"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          {uploadingLogo ? 'अपलोड हो रहा...' : 'नया लोगो अपलोड करें'}
                        </button>
                        <p className="mt-2 text-[10px] text-[#9EB0CE]">PNG / JPG / WEBP (अधिकतम 3 MB)</p>
                      </div>

                      {/* Change Password */}
                      <form
                        onSubmit={handleChangePassword}
                        className="rounded-2xl border border-[#D6B26C]/25 bg-[#101E3A] p-5 space-y-3"
                      >
                        <h3 className="text-sm font-bold text-[#FBE6B2]">पासवर्ड बदलें</h3>
                        <input
                          type="password"
                          required
                          value={pwdForm.currentPassword}
                          onChange={(e) =>
                            setPwdForm({ ...pwdForm, currentPassword: e.target.value })
                          }
                          placeholder="वर्तमान पासवर्ड"
                          className={inputCls}
                        />
                        <input
                          type="password"
                          required
                          minLength={8}
                          value={pwdForm.newPassword}
                          onChange={(e) =>
                            setPwdForm({ ...pwdForm, newPassword: e.target.value })
                          }
                          placeholder="नया पासवर्ड (8+ अक्षर)"
                          className={inputCls}
                        />
                        <input
                          type="password"
                          required
                          minLength={8}
                          value={pwdForm.confirmPassword}
                          onChange={(e) =>
                            setPwdForm({ ...pwdForm, confirmPassword: e.target.value })
                          }
                          placeholder="कन्फर्म नया पासवर्ड"
                          className={inputCls}
                        />
                        <button
                          type="submit"
                          disabled={savingPwd}
                          className="w-full rounded-lg border border-[#D6B26C]/50 bg-[#0B152B] py-2 text-xs font-bold text-[#FBE6B2] hover:border-[#D6B26C] cursor-pointer"
                        >
                          {savingPwd ? 'बदल रहा है...' : 'पासवर्ड अपडेट करें'}
                        </button>
                      </form>
                    </div>
                  </div>
                )}
              </>
            ) : null}
          </div>
        </main>
      </div>

      {/* QR Code Share Modal */}
      {qrModal && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-[#040914]/85 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#D6B26C]/45 bg-[#0B152B] p-6 text-center space-y-4">
            <div className="flex items-start justify-between">
              <div className="text-left">
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#D6B26C]">
                  WEBSITE LINK & QR CODE
                </p>
                <h4 className="font-display text-xl font-bold text-[#FBE6B2]">
                  {qrModal.title}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setQrModal(null)}
                className="rounded-lg border border-[#D6B26C]/25 p-1 text-[#9EB0CE] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mx-auto inline-block rounded-2xl bg-white p-3">
              <img src={qrModal.dataUrl} alt="Wedding QR Code" className="h-52 w-52" />
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-3 py-2 text-xs">
              <span className="truncate flex-1 text-left text-[#DCE2EE]">{qrModal.url}</span>
              <button
                type="button"
                onClick={() => copyText('qr-url', qrModal.url)}
                className="text-[#D6B26C] cursor-pointer shrink-0"
              >
                {copiedKey === 'qr-url' ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
              </button>
            </div>
            <button
              type="button"
              onClick={async () => {
                if (!dashboard?.subscription.isPremiumActive) {
                  setQrModal(null);
                  setTab('subscription');
                  flash('err', 'प्रिंट-रेडी Royal QR शेयर कार्ड PNG प्रीमियम प्लान में उपलब्ध है।');
                  return;
                }
                const [groomName, brideName] = qrModal.title.split(' संग ');
                await downloadQrShareCard(
                  {
                    slug: qrModal.slug,
                    studioName: qrModal.studioName,
                    groomName: groomName || qrModal.title,
                    brideName: brideName || '',
                    coupleConnector: brideName ? 'संग' : '',
                    weddingDateDisplay: qrModal.date,
                    venueName: qrModal.venueName,
                    venueCity: qrModal.venueCity,
                  },
                  supportConfig
                );
                await fetch(`/api/projects/${encodeURIComponent(qrModal.slug)}/track-download`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ type: 'qr' }),
                });
                loadDashboard();
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#D6B26C] py-2.5 text-xs font-bold text-[#070E1D] hover:bg-[#E5C787] cursor-pointer"
            >
              {!dashboard?.subscription.isPremiumActive && <Lock className="h-3.5 w-3.5" />}
              <Download className="h-4 w-4" />
              Royal QR शेयर कार्ड PNG डाउनलोड
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
