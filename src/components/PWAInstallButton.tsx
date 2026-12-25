import React, {useState} from 'react';
import {Check, Copy, Download, Smartphone, WifiOff, X} from 'lucide-react';
import {useOnlineStatus, usePWAInstall} from '../lib/usePWAInstall';
import type {AppLang} from '../lib/types';
import {t} from '../lib/i18n';

export const PWAInstallButton: React.FC<{
  lang: AppLang;
  compact?: boolean;
  apkUrl?: string;
}> = ({lang, compact, apkUrl}) => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  const safeApkUrl =
    apkUrl && /^https:\/\/[^\s]+$/i.test(apkUrl.trim()) ? apkUrl.trim() : '';

  if (isInstalled && !safeApkUrl) return null;

  const handleClick = async () => {
    if (safeApkUrl) {
      setShowGuide(true);
      return;
    }
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) return;
      return;
    }
    setShowGuide(true);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <>
      <button
        onClick={handleClick}
        aria-label={t(lang, 'installApp')}
        title={t(lang, 'installApp')}
        className={
          compact
            ? 'w-9 h-9 rounded-full inline-flex items-center justify-center bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 shadow-sm hover:brightness-110 shrink-0 transition'
            : 'w-full inline-flex items-center justify-center gap-2 min-h-[42px] px-3.5 py-2 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 hover:brightness-110 text-slate-950 text-xs font-bold whitespace-nowrap shrink-0 transition'
        }
      >
        <Download className="w-4 h-4" />
        {!compact && <span>{t(lang, 'installApp')}</span>}
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setShowGuide(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#140f28] border border-slate-200 dark:border-white/15 p-6 space-y-4 text-slate-900 dark:text-slate-100 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="StarLive Android Icon"
                  className="w-12 h-12 rounded-2xl shadow-lg ring-2 ring-violet-500/40 shrink-0"
                />
                <div>
                  <h3 className="text-base font-bold leading-tight">
                    {lang === 'hi' ? 'StarLive ऐप इंस्टॉल करें' : 'Install StarLive App'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {lang === 'hi' ? 'होम स्क्रीन पर Android आइकन जोड़ें' : 'Add the Android icon to your home screen'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowGuide(false)}
                aria-label="Close"
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="rounded-2xl bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 p-3.5 text-xs space-y-1.5 leading-relaxed">
                <div className="font-semibold flex items-center gap-1.5 text-violet-600 dark:text-violet-300">
                  <Smartphone className="w-4 h-4" />
                  <span>{lang === 'hi' ? 'iPhone / iPad (Safari)' : 'iPhone / iPad (Safari)'}</span>
                </div>
                <p>
                  {lang === 'hi'
                    ? '1. नीचे Safari टूलबार में Share (↑) बटन दबाएँ।'
                    : '1. Tap the Share (↑) button in Safari.'}
                </p>
                <p>
                  {lang === 'hi'
                    ? '2. नीचे स्क्रॉल कर "Add to Home Screen" चुनें।'
                    : '2. Scroll down and select "Add to Home Screen".'}
                </p>
                <p>
                  {lang === 'hi'
                    ? '3. ऊपर दाईं ओर "Add" पर टैप करें।'
                    : '3. Tap "Add" in the top-right corner.'}
                </p>
              </div>
            ) : (
              <div className="rounded-2xl bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 p-3.5 text-xs space-y-1.5 leading-relaxed">
                <div className="font-semibold flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                  <Smartphone className="w-4 h-4" />
                  <span>{lang === 'hi' ? 'Android मोबाइल (Chrome)' : 'Android Mobile (Chrome)'}</span>
                </div>
                <p>
                  {lang === 'hi'
                    ? '1. इस लिंक को Google Chrome में खोलें।'
                    : '1. Open this app link in Google Chrome.'}
                </p>
                <p>
                  {lang === 'hi'
                    ? '2. ऊपर दाईं ओर मेनू (⋮) पर टैप करें।'
                    : '2. Tap the menu (⋮) in the top-right corner.'}
                </p>
                <p>
                  {lang === 'hi'
                    ? '3. "Install app" या "Add to Home screen" चुनें।'
                    : '3. Choose "Install app" or "Add to Home screen".'}
                </p>
                <p>
                  {lang === 'hi'
                    ? '4. "Install" दबाते ही StarLive आइकन फोन में आ जाएगा।'
                    : '4. Tap "Install" to add the StarLive icon to your phone.'}
                </p>
                <p className="pt-1.5 mt-1.5 border-t border-slate-200 dark:border-white/10 text-[11px] text-amber-600 dark:text-amber-300">
                  {lang === 'hi'
                    ? 'नोट: अगर "Cookie check" दिखे तो आप Preview लिंक या सेव की गई फाइल खोल रहे हैं। पहले Publish करें और पब्लिक https:// लिंक को Chrome में खोलें।'
                    : 'Note: If you see "Cookie check", you opened a preview link or saved file. Publish the app first and open the public https:// link in Chrome.'}
                </p>
              </div>
            )}

            {/* Real Admin-Configured Android APK Download Link */}
            {safeApkUrl ? (
              <a
                href={safeApkUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[46px] px-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:brightness-110 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-lg transition"
              >
                <Download className="w-4 h-4" />
                <span>{lang === 'hi' ? 'Android APK डाउनलोड करें' : 'Download Android APK'}</span>
              </a>
            ) : (
              !isIOS && (
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300 leading-relaxed">
                  {lang === 'hi'
                    ? 'सीधा APK डाउनलोड लिंक अभी सेट नहीं है। एडमिन पैनल → System में असली https:// APK लिंक डालते ही बटन यहीं चालू हो जाएगा।'
                    : 'Direct APK link is not set yet. Once the admin saves an https:// APK URL in Admin → System, the download button will appear right here.'}
                </div>
              )
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={handleCopyLink}
                className="min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-slate-100 dark:hover:bg-white/8"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? (lang === 'hi' ? 'कॉपी हुआ!' : 'Copied!') : (lang === 'hi' ? 'लिंक कॉपी' : 'Copy Link')}</span>
              </button>
              <a
                href="/pwa-512x512.png"
                download="starlive-icon-512.png"
                className="min-h-[42px] px-3 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:brightness-110"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{lang === 'hi' ? 'आइकन PNG' : 'Icon PNG'}</span>
              </a>
            </div>

            <button
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[42px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold"
            >
              {lang === 'hi' ? 'समझ गया / बंद करें' : 'Got it / Close'}
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC<{lang: AppLang}> = ({lang}) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;
  return (
    <div className="fixed bottom-20 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-500 text-slate-950 px-3.5 py-2 text-xs font-semibold shadow-lg">
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>{t(lang, 'offlineBanner')}</span>
    </div>
  );
};
