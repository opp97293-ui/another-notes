import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ExternalLink,
  Megaphone,
  MessageCircle,
  RotateCcw,
  Send,
  ShoppingBag,
  X,
} from 'lucide-react';
import {
  DEFAULT_MARKETING_CONFIG,
  clampDemoPages,
  resolveSmartCrossSell,
  sanitizeMarketingConfig,
  type MarketingConfig,
} from '../utils/marketingConfig';

interface MarketingSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: MarketingConfig;
  onSaveConfig: (next: MarketingConfig) => Promise<boolean>;
}

export const MarketingSettingsModal: React.FC<MarketingSettingsModalProps> = ({
  isOpen,
  onClose,
  config,
  onSaveConfig,
}) => {
  const [draft, setDraft] = useState<MarketingConfig>(config);
  const [whatsappInput, setWhatsappInput] = useState(config.supportWhatsAppNumber);
  const [telegramInput, setTelegramInput] = useState(config.telegramUrl);
  const [waChannelInput, setWaChannelInput] = useState(config.whatsappChannelUrl);
  const [crossSellUrlInput, setCrossSellUrlInput] = useState(config.crossSellUrl);
  const [isSaving, setIsSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDraft(config);
      setWhatsappInput(config.supportWhatsAppNumber);
      setTelegramInput(config.telegramUrl);
      setWaChannelInput(config.whatsappChannelUrl);
      setCrossSellUrlInput(config.crossSellUrl);
      setSavedNotice(false);
      setErrorMsg(null);
    }
  }, [isOpen, config]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const sanitizedPreview = useMemo(
    () =>
      sanitizeMarketingConfig({
        ...draft,
        supportWhatsAppNumber: whatsappInput,
        telegramUrl: telegramInput,
        whatsappChannelUrl: waChannelInput,
        crossSellUrl: crossSellUrlInput,
      }),
    [draft, whatsappInput, telegramInput, waChannelInput, crossSellUrlInput]
  );

  const previewCrossSell = useMemo(
    () =>
      resolveSmartCrossSell(sanitizedPreview, {
        packTitle: 'MHD 5, MEG 4 — Solved Assignments',
        fileNames: ['MHD 5 Solved Assignment.pdf'],
      }),
    [sanitizedPreview]
  );

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSaving(true);
    try {
      const clean = sanitizeMarketingConfig({
        ...draft,
        supportWhatsAppNumber: whatsappInput,
        telegramUrl: telegramInput,
        whatsappChannelUrl: waChannelInput,
        crossSellUrl: crossSellUrlInput,
        updatedAt: Date.now(),
      });

      if (telegramInput.trim() && !clean.telegramUrl) {
        setErrorMsg('Please enter a valid Telegram URL (e.g. https://t.me/yourchannel).');
        setIsSaving(false);
        return;
      }
      if (waChannelInput.trim() && !clean.whatsappChannelUrl) {
        setErrorMsg('Please enter a valid WhatsApp Channel URL (e.g. https://whatsapp.com/channel/...).');
        setIsSaving(false);
        return;
      }
      if (whatsappInput.trim() && !clean.supportWhatsAppNumber) {
        setErrorMsg('Please enter a valid WhatsApp number with country code (e.g. 9198XXXXXXXX).');
        setIsSaving(false);
        return;
      }
      if (crossSellUrlInput.trim() && !clean.crossSellUrl) {
        setErrorMsg('Please enter a valid Offer Target URL (starting with https://).');
        setIsSaving(false);
        return;
      }

      const ok = await onSaveConfig(clean);
      if (ok) {
        setSavedNotice(true);
        setTimeout(() => setSavedNotice(false), 2500);
      } else {
        setSavedNotice(true);
        setTimeout(() => setSavedNotice(false), 2500);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = () => {
    setDraft(DEFAULT_MARKETING_CONFIG);
    setWhatsappInput('');
    setTelegramInput('');
    setWaChannelInput('');
    setCrossSellUrlInput('');
    setErrorMsg(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="marketing-settings-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] bg-white border border-slate-200 rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Megaphone className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="marketing-settings-modal-title"
                className="font-display text-base font-bold text-slate-900 truncate"
              >
                Student Page Branding &amp; Marketing
              </h2>
              <p className="text-xs text-slate-500">
                Customize identity, channel join links, and smart cross-sell offers shown on student download links.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close marketing settings"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Form Column */}
            <div className="lg:col-span-7 space-y-5">
              {errorMsg && (
                <div
                  role="alert"
                  className="bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 text-xs text-red-800"
                >
                  {errorMsg}
                </div>
              )}

              {/* 1. Brand Identity */}
              <div className="space-y-3 pb-4 border-b border-slate-200">
                <h3 className="text-xs font-bold text-slate-900">
                  01. Brand Identity
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="mkt-brand-name"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Brand Name
                    </label>
                    <input
                      id="mkt-brand-name"
                      type="text"
                      value={draft.brandName}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, brandName: e.target.value }))
                      }
                      placeholder="GNK EduSolution"
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
                      required
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="mkt-whatsapp-number"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Support / Order WhatsApp No.
                    </label>
                    <input
                      id="mkt-whatsapp-number"
                      type="tel"
                      value={whatsappInput}
                      onChange={(e) => setWhatsappInput(e.target.value)}
                      placeholder="e.g. 919876543210"
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="mkt-brand-tagline"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Brand Subtitle (shown below pack title)
                  </label>
                  <input
                    id="mkt-brand-tagline"
                    type="text"
                    value={draft.brandTagline}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, brandTagline: e.target.value }))
                    }
                    placeholder="Updated Study Material, Solved Assignments & Exam Notes"
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
                  />
                </div>
              </div>

              {/* 2. Channel Join Banner */}
              <div className="space-y-3 pb-4 border-b border-slate-200">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-slate-900">
                    02. Telegram / WhatsApp Channel Join Banner
                  </h3>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.joinBannerEnabled}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          joinBannerEnabled: e.target.checked,
                        }))
                      }
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    <span>Show on student page</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="mkt-telegram-url"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Telegram Channel URL
                    </label>
                    <input
                      id="mkt-telegram-url"
                      type="text"
                      value={telegramInput}
                      onChange={(e) => setTelegramInput(e.target.value)}
                      placeholder="https://t.me/gnkedusolution"
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="mkt-wa-channel-url"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      WhatsApp Channel / Group URL
                    </label>
                    <input
                      id="mkt-wa-channel-url"
                      type="text"
                      value={waChannelInput}
                      onChange={(e) => setWaChannelInput(e.target.value)}
                      placeholder="https://whatsapp.com/channel/..."
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="mkt-join-title"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Banner Headline
                  </label>
                  <input
                    id="mkt-join-title"
                    type="text"
                    value={draft.joinBannerTitle}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, joinBannerTitle: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor="mkt-join-subtitle"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Banner Description
                  </label>
                  <textarea
                    id="mkt-join-subtitle"
                    rows={2}
                    value={draft.joinBannerSubtitle}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        joinBannerSubtitle: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white resize-none"
                  />
                </div>
              </div>

              {/* 3. Smart Cross-Sell Card */}
              <div className="space-y-3 pb-4 border-b border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-slate-900">
                    03. Smart Cross-Sell Card (Assignment → Sample Paper / Project)
                  </h3>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.crossSellEnabled}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          crossSellEnabled: e.target.checked,
                        }))
                      }
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    <span>Show offer card</span>
                  </label>
                </div>

                <label className="flex items-start gap-2.5 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.crossSellAutoAdapt}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        crossSellAutoAdapt: e.target.checked,
                      }))
                    }
                    className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                  />
                  <span>
                    <strong className="font-semibold text-slate-900">
                      Auto-adapt offer by pack content:
                    </strong>{' '}
                    Automatically pitch Sample Papers &amp; Notes on Assignment packs, or Solved Assignments &amp; Projects on Notes packs.
                  </span>
                </label>

                {!draft.crossSellAutoAdapt && (
                  <>
                    <div>
                      <label
                        htmlFor="mkt-cs-headline"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Offer Headline
                      </label>
                      <input
                        id="mkt-cs-headline"
                        type="text"
                        value={draft.crossSellHeadline}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            crossSellHeadline: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="mkt-cs-desc"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Offer Description
                      </label>
                      <textarea
                        id="mkt-cs-desc"
                        rows={2}
                        value={draft.crossSellDescription}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            crossSellDescription: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white resize-none"
                      />
                    </div>
                  </>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="mkt-cs-btn"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Button Label
                    </label>
                    <input
                      id="mkt-cs-btn"
                      type="text"
                      value={draft.crossSellButtonText}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          crossSellButtonText: e.target.value,
                        }))
                      }
                      placeholder="Order on WhatsApp"
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="mkt-cs-url"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Custom Offer URL (optional)
                    </label>
                    <input
                      id="mkt-cs-url"
                      type="text"
                      value={crossSellUrlInput}
                      onChange={(e) => setCrossSellUrlInput(e.target.value)}
                      placeholder="Auto-uses Support WhatsApp if blank"
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
                    />
                  </div>
                </div>
              </div>

              {/* 4. PDF Demo Rules */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-slate-900">
                    04. PDF Demo Rules (Auto Sample Pages)
                  </h3>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.demoEnabled}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          demoEnabled: e.target.checked,
                        }))
                      }
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    <span>Enable Demo links</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="mkt-demo-pages"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Default Demo Pages (1–15)
                    </label>
                    <input
                      id="mkt-demo-pages"
                      type="number"
                      min={1}
                      max={15}
                      value={draft.demoDefaultPages}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          demoDefaultPages: clampDemoPages(e.target.value, 2),
                        }))
                      }
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="mkt-demo-cta"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Buy Full PDF Button Label
                    </label>
                    <input
                      id="mkt-demo-cta"
                      type="text"
                      value={draft.demoBuyCtaText}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          demoBuyCtaText: e.target.value,
                        }))
                      }
                      placeholder="Get Full PDF on WhatsApp"
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex items-start gap-2.5 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.demoWatermarkEnabled}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          demoWatermarkEnabled: e.target.checked,
                        }))
                      }
                      className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    <span>
                      <strong className="font-semibold text-slate-900">
                        Stamp Watermark
                      </strong>{' '}
                      across demo pages
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.demoAllowDownload}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          demoAllowDownload: e.target.checked,
                        }))
                      }
                      className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    <span>
                      <strong className="font-semibold text-slate-900">
                        Allow Sample Download
                      </strong>{' '}
                      (off = Preview only)
                    </span>
                  </label>
                </div>

                {draft.demoWatermarkEnabled && (
                  <div>
                    <label
                      htmlFor="mkt-demo-watermark"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Watermark Text
                    </label>
                    <input
                      id="mkt-demo-watermark"
                      type="text"
                      value={draft.demoWatermarkText}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          demoWatermarkText: e.target.value,
                        }))
                      }
                      placeholder="SAMPLE DEMO · GNK EduSolution"
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="mkt-demo-notice"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Demo Notice Text (shown on Demo Links)
                  </label>
                  <textarea
                    id="mkt-demo-notice"
                    rows={2}
                    value={draft.demoNoticeText}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        demoNoticeText: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white resize-none"
                  />
                </div>
              </div>
            </div>

            {/* Right Column: Live Student Page Preview */}
            <div className="lg:col-span-5 space-y-3 lg:sticky lg:top-0">
              <div className="text-xs font-bold text-slate-700">
                Live Student Page Preview
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3">
                {/* Preview Header */}
                <div className="bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 flex items-center justify-between">
                  <span className="font-display text-sm font-bold text-slate-900 truncate">
                    {sanitizedPreview.brandName}
                  </span>
                  <span className="text-[11px] text-slate-500">Student Portal</span>
                </div>

                {/* Preview Identity Strip */}
                <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1">
                  <p className="text-[11px] font-semibold text-blue-700">
                    {sanitizedPreview.brandName} · Verified Study Pack
                  </p>
                  <p className="font-display text-sm font-bold text-slate-900">
                    MHD 5, MEG 4 — Solved Assignments
                  </p>
                  {sanitizedPreview.brandTagline && (
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      {sanitizedPreview.brandTagline}
                    </p>
                  )}
                  {sanitizedPreview.demoEnabled && (
                    <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1 mt-1.5">
                      Demo rule: First {sanitizedPreview.demoDefaultPages}{' '}
                      {sanitizedPreview.demoDefaultPages === 1 ? 'page' : 'pages'} ·{' '}
                      {sanitizedPreview.demoAllowDownload ? 'Sample PDF downloadable' : 'Preview only'}
                    </p>
                  )}
                </div>

                {/* Preview Join Banner */}
                {sanitizedPreview.joinBannerEnabled && (
                  <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
                    <p className="text-xs font-bold text-slate-900">
                      {sanitizedPreview.joinBannerTitle}
                    </p>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      {sanitizedPreview.joinBannerSubtitle}
                    </p>
                    {sanitizedPreview.telegramUrl || sanitizedPreview.whatsappChannelUrl ? (
                      <div className="flex flex-wrap gap-2 pt-0.5">
                        {sanitizedPreview.telegramUrl && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-sky-600 rounded-md">
                            <Send className="w-3 h-3" />
                            <span>Join Telegram</span>
                          </span>
                        )}
                        {sanitizedPreview.whatsappChannelUrl && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-600 rounded-md">
                            <MessageCircle className="w-3 h-3" />
                            <span>Join WhatsApp</span>
                          </span>
                        )}
                      </div>
                    ) : (
                      <p className="text-[11px] text-amber-700">
                        Add Telegram or WhatsApp Channel URL to activate join buttons.
                      </p>
                    )}
                  </div>
                )}

                {/* Preview Smart Cross-Sell */}
                {sanitizedPreview.crossSellEnabled && (
                  <div className="bg-slate-900 text-white rounded-lg p-3.5 space-y-2">
                    <p className="text-[11px] font-medium text-blue-300">
                      {previewCrossSell?.kicker || `${sanitizedPreview.brandName} Recommended`}
                    </p>
                    <p className="font-display text-xs font-bold leading-snug">
                      {previewCrossSell?.headline || sanitizedPreview.crossSellHeadline}
                    </p>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      {previewCrossSell?.description || sanitizedPreview.crossSellDescription}
                    </p>
                    {previewCrossSell ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold bg-white text-slate-900 rounded-md">
                        <ShoppingBag className="w-3 h-3" />
                        <span>{previewCrossSell.buttonText}</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </span>
                    ) : (
                      <p className="text-[11px] text-amber-300">
                        Enter a WhatsApp number or Custom Offer URL to enable button.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="mt-6 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset to GNK EduSolution Defaults</span>
            </button>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg transition-colors cursor-pointer disabled:opacity-60 ${
                  savedNotice ? 'bg-emerald-600' : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {savedNotice ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Saved</span>
                  </>
                ) : (
                  <span>{isSaving ? 'Saving...' : 'Save Marketing Settings'}</span>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
