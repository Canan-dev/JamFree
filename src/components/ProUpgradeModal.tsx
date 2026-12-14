'use client';

import {
  CheckCircle2,
  Copy,
  Crown,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Smartphone,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { COUNTRY_DIAL_CODES, formatE164Phone } from '@/lib/phone';

export type ProPlanId = 'daily' | 'weekly' | 'monthly';

export interface ProStatusState {
  isPro: boolean;
  expiresAt: string | null;
  phone: string | null;
  planType: string | null;
  plan?: string | null;
  recoveryCode?: string;
}

interface ProUpgradeModalProps {
  open: boolean;
  initialView?: 'upgrade' | 'access';
  proStatus: ProStatusState;
  onClose: () => void;
  onStatusUpdated: (next: ProStatusState) => void;
}

const PASS_OPTIONS: Array<{
  id: ProPlanId;
  title: string;
  price: string;
  period: string;
  note: string;
  badge?: string;
}> = [
  {
    id: 'daily',
    title: 'Daily Commuter Pass',
    price: 'UGX 1,000',
    period: '/ 24 hrs',
    note: '24 Hours • Quick trips',
    badge: 'Starts at UGX 1,000',
  },
  {
    id: 'weekly',
    title: 'Weekly Pass',
    price: 'UGX 4,500',
    period: '/ 7 days',
    note: '7 Days • Beats daily fees',
    badge: 'BEST VALUE • SAVE 36%',
  },
  {
    id: 'monthly',
    title: 'Monthly VIP Pass',
    price: 'UGX 14,000',
    period: '/ 30 days',
    note: '30 Days • Everyday drivers & boda riders',
    badge: 'SAVE 53%',
  },
];

function PhoneField({
  dialCode,
  onDialCodeChange,
  phone,
  onPhoneChange,
}: {
  dialCode: string;
  onDialCodeChange: (code: string) => void;
  phone: string;
  onPhoneChange: (val: string) => void;
}) {
  const previewE164 = formatE164Phone(dialCode, phone);

  return (
    <div>
      <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#d1d5db]">
        <Smartphone className="h-3.5 w-3.5 text-[#4ade80]" />
        <span>Phone Number (e.g. 0768939806)</span>
      </label>
      <div className="flex gap-2">
        <select
          aria-label="Country dial code"
          value={dialCode}
          onChange={(e) => onDialCodeChange(e.target.value)}
          className="min-h-[44px] shrink-0 touch-manipulation rounded-xl border border-white/15 bg-[#090b0e] px-2.5 text-base text-white focus:border-[#22c55e] focus:outline-none"
        >
          {COUNTRY_DIAL_CODES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.flag} {c.code}
            </option>
          ))}
        </select>
        <input
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          required
          value={phone}
          onChange={(e) => onPhoneChange(e.target.value)}
          placeholder="0768 939 806"
          className="min-h-[44px] min-w-0 flex-1 touch-manipulation rounded-xl border border-white/15 bg-[#090b0e] px-3 text-base text-white placeholder:text-sm placeholder:text-[#6b7280] focus:border-[#22c55e] focus:outline-none"
        />
      </div>
      {phone.trim().length > 0 && (
        <p
          className={`mt-1 text-[11px] ${
            previewE164 ? 'text-[#4ade80]' : 'text-[#9ca3af]'
          }`}
        >
          {previewE164
            ? `Sending as: ${previewE164}`
            : 'Enter your local number (10–15 digits total with country code)'}
        </p>
      )}
    </div>
  );
}

export function ProUpgradeModal({
  open,
  initialView = 'upgrade',
  proStatus,
  onClose,
  onStatusUpdated,
}: ProUpgradeModalProps) {
  const [view, setView] = useState<'upgrade' | 'access' | 'recover'>(
    initialView
  );
  const [selectedPlan, setSelectedPlan] = useState<ProPlanId>('weekly');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [dialCode, setDialCode] = useState('+256');
  const [phone, setPhone] = useState(() => {
    if (!proStatus.phone) return '';
    return proStatus.phone.startsWith('+256')
      ? `0${proStatus.phone.slice(4)}`
      : proStatus.phone;
  });
  const [pin, setPin] = useState('');
  const [recoveryCodeInput, setRecoveryCodeInput] = useState('');
  const [newPin, setNewPin] = useState('');
  const [resetPinMode, setResetPinMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [pendingReference, setPendingReference] = useState<string | null>(null);
  const [pollTimedOut, setPollTimedOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const checkProStatusNow = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch('/api/user/status', { cache: 'no-store' });
      if (!res.ok) return false;
      const data = (await res.json()) as ProStatusState;
      if (data.isPro) {
        onStatusUpdated(data);
        setPendingReference(null);
        setPollTimedOut(false);
        setSuccessMsg('JamFree Pro unlocked!');
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, [onStatusUpdated]);

  useEffect(() => {
    if (!open || !pendingReference || pollTimedOut) return;

    let active = true;
    let attempts = 0;
    const maxAttempts = 60; // 3 minutes at 3s intervals

    const timer = window.setInterval(() => {
      if (!active) return;
      attempts += 1;
      void checkProStatusNow().then((unlocked) => {
        if (!active) return;
        if (unlocked) {
          window.clearInterval(timer);
        } else if (attempts >= maxAttempts) {
          window.clearInterval(timer);
          setPollTimedOut(true);
        }
      });
    }, 3000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [open, pendingReference, pollTimedOut, checkProStatusNow]);

  if (!open) return null;

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();
    if (trimmedName.length < 2) {
      setError('Enter your full name (e.g. Tamale Canan).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Enter a valid email address.');
      return;
    }
    const e164Phone = formatE164Phone(dialCode, phone);
    if (!e164Phone) {
      setError('Enter a valid phone number (e.g. 0768 939 806).');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/payments/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: trimmedName,
          email: trimmedEmail,
          phone,
          dialCode,
          pin,
          plan: selectedPlan,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        checkoutUrl?: string;
        checkout_url?: string;
        reference?: string;
        error?: string;
      };
      const nextCheckoutUrl = data.checkoutUrl || data.checkout_url;
      if (!res.ok || !nextCheckoutUrl) {
        setError(data.error || 'Could not start payment. Check your details.');
        return;
      }
      window.location.href = nextCheckoutUrl;
    } catch {
      setError('Network error. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    const e164Phone = formatE164Phone(dialCode, phone);
    if (!e164Phone) {
      setError('Enter a valid phone number (e.g. 0768 939 806).');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login-or-register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: e164Phone,
          dialCode,
          pin,
          mode: 'login',
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        isPro?: boolean;
        expiresAt?: string | null;
        phone?: string | null;
        planType?: string | null;
        plan?: string | null;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || 'Unable to unlock account.');
        return;
      }
      const nextStatus: ProStatusState = {
        isPro: Boolean(data.isPro),
        expiresAt: data.expiresAt ?? null,
        phone: data.phone ?? null,
        planType: data.planType ?? data.plan ?? null,
        plan: data.plan ?? null,
      };
      onStatusUpdated(nextStatus);
      if (nextStatus.isPro) {
        setSuccessMsg('JamFree Pro unlocked on this device!');
        window.setTimeout(() => onClose(), 900);
      } else {
        setSuccessMsg(
          'Account signed in! Choose a pass below to activate JamFree Pro.'
        );
        setView('upgrade');
      }
    } catch {
      setError('Network error while checking your account.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    const e164Phone = formatE164Phone(dialCode, phone);
    if (!e164Phone) {
      setError('Enter a valid phone number (e.g. 0768 939 806).');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/recover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: e164Phone,
          dialCode,
          recoveryCode: recoveryCodeInput,
          ...(resetPinMode && newPin ? { newPin } : {}),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        isPro?: boolean;
        expiresAt?: string | null;
        phone?: string | null;
        planType?: string | null;
        plan?: string | null;
        pinReset?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || 'Invalid phone number or recovery code.');
        return;
      }
      const nextStatus: ProStatusState = {
        isPro: Boolean(data.isPro),
        expiresAt: data.expiresAt ?? null,
        phone: data.phone ?? null,
        planType: data.planType ?? data.plan ?? null,
        plan: data.plan ?? null,
      };
      onStatusUpdated(nextStatus);
      setSuccessMsg(
        data.pinReset
          ? 'PIN reset & Pro account restored on this device!'
          : 'Pro account restored on this device!'
      );
      if (nextStatus.isPro) {
        window.setTimeout(() => onClose(), 1000);
      } else {
        setView('upgrade');
      }
    } catch {
      setError('Network error while recovering your account.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyRecovery = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="jamfree-pro-modal-title"
    >
      <div className="jamfree-scroll flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-white/15 bg-[#0f141c] shadow-2xl sm:rounded-3xl">
        <div className="jamfree-scroll flex-1 overflow-y-auto p-4 pb-6 sm:p-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-amber-400/40 bg-gradient-to-br from-amber-400/25 to-amber-600/15 text-amber-300 shadow-[0_0_18px_rgba(251,191,36,0.25)]">
              <Crown className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="jamfree-pro-modal-title"
                className="text-base font-bold text-white"
              >
                {view === 'upgrade'
                  ? 'Upgrade to JamFree Pro'
                  : view === 'access'
                    ? 'Access My Pro Account'
                    : 'Recover Pro Account'}
              </h2>
              <p className="text-xs text-[#9ca3af]">
                {view === 'upgrade'
                  ? 'Unlocks immediately on payment • Starts at UGX 1,000'
                  : 'Sign in on any phone or PC without paying again'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Pro modal"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-[#9ca3af] transition hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* One-Time Backup Recovery Code Banner (shown right after payment) */}
        {proStatus.recoveryCode && (
          <div className="mt-4 rounded-2xl border border-emerald-400/40 bg-emerald-500/15 p-3.5">
            <div className="flex items-center gap-2 text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span className="text-xs font-bold">
                JamFree Pro Active! Save Your Backup Recovery Code
              </span>
            </div>
            <p className="mt-1 text-[11px] text-emerald-100/80">
              Use this one-time code if you ever switch phones or forget your
              4-digit PIN:
            </p>
            <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-emerald-400/30 bg-[#090b0e]/80 px-3 py-2">
              <code className="font-mono text-base font-bold tracking-wider text-white">
                {proStatus.recoveryCode}
              </code>
              <button
                type="button"
                onClick={() => void handleCopyRecovery(proStatus.recoveryCode!)}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>{copiedCode ? 'Copied!' : 'Copy'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Active Pro Summary */}
        {proStatus.isPro && !proStatus.recoveryCode && (
          <div className="mt-4 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                <Sparkles className="h-3.5 w-3.5" />
                Pro Active ({proStatus.phone})
              </span>
              {proStatus.expiresAt && (
                <span className="text-[11px] text-amber-100/80">
                  Expires {new Date(proStatus.expiresAt).toLocaleDateString()}
                </span>
              )}
            </div>
          </div>
        )}

        {error && (
          <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}

        {successMsg && (
          <div className="mt-3 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-200">
            {successMsg}
          </div>
        )}

        {view === 'upgrade' && pendingReference && (
          <div className="mt-4 space-y-4 rounded-2xl border border-emerald-400/30 bg-[#151b24] p-5 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-emerald-400/40 bg-emerald-500/15 text-emerald-300 shadow-[0_0_24px_rgba(16,185,129,0.25)]">
              <Smartphone className="h-7 w-7 animate-pulse" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">
                Check your phone!
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#d1d5db]">
                Enter your MTN/Airtel Mobile Money PIN to unlock JamFree Pro...
              </p>
            </div>
            <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#090b0e] px-3.5 py-2 text-xs text-[#d1d5db]">
              <span className="font-semibold text-white">
                {formatE164Phone(dialCode, phone)}
              </span>
              <span className="text-[#6b7280]">•</span>
              <span className="font-semibold text-amber-300">
                {PASS_OPTIONS.find((p) => p.id === selectedPlan)?.price}
              </span>
            </div>
            {!pollTimedOut ? (
              <div className="flex items-center justify-center gap-2 text-xs font-medium text-emerald-300">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Waiting for Mobile Money confirmation…</span>
              </div>
            ) : (
              <div className="space-y-2.5">
                <p className="text-xs text-amber-200">
                  Still waiting for confirmation. If you already entered your
                  PIN, tap below to check again.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setPollTimedOut(false);
                    void checkProStatusNow();
                  }}
                  className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-[#090b0e] transition hover:bg-emerald-400"
                >
                  Check Status Now
                </button>
              </div>
            )}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => {
                  setPendingReference(null);
                  setPollTimedOut(false);
                }}
                className="text-xs font-medium text-[#9ca3af] underline underline-offset-4 hover:text-white"
              >
                Cancel or change number
              </button>
            </div>
          </div>
        )}

        {view === 'upgrade' && !pendingReference && (
          <form onSubmit={(e) => void handlePay(e)} className="mt-4 space-y-4">
            {/* Unlocked Features Preview */}
            <div className="grid grid-cols-2 gap-2 rounded-2xl border border-white/10 bg-[#151b24] p-3 text-[11px] text-[#d1d5db]">
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span>Live Bypass Detours</span>
              </div>
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span>Exact Delay Minutes</span>
              </div>
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span>Voice Rush-Hour Alerts</span>
              </div>
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span>Zero Ads</span>
              </div>
            </div>

            {/* 3 Flexible Passes */}
            <div className="space-y-2">
              {PASS_OPTIONS.map((plan) => {
                const selected = selectedPlan === plan.id;
                return (
                  <button
                    key={plan.id}
                    type="button"
                    onClick={() => setSelectedPlan(plan.id)}
                    className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition ${
                      selected
                        ? 'border-amber-400/70 bg-amber-500/15 ring-1 ring-amber-400/35'
                        : 'border-white/10 bg-[#151b24] hover:border-white/25'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-white">
                          {plan.title}
                        </span>
                        {plan.badge && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              plan.id === 'weekly'
                                ? 'bg-emerald-400/20 text-emerald-300'
                                : 'bg-amber-400/20 text-amber-300'
                            }`}
                          >
                            {plan.badge}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-[#9ca3af]">
                        {plan.period.replace('/ ', '')} • {plan.note}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-extrabold text-white">
                        {plan.price}
                      </p>
                      <p className="text-[10px] text-[#9ca3af]">
                        {plan.period}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Full Name, Email, Phone + 4-Digit PIN */}
            <div className="space-y-3 rounded-2xl border border-white/10 bg-[#151b24] p-3.5">
              <div>
                <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#d1d5db]">
                  <User className="h-3.5 w-3.5 text-[#38bdf8]" />
                  <span>Full Name</span>
                </label>
                <input
                  type="text"
                  autoComplete="name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Tamale Canan"
                  className="min-h-[44px] w-full touch-manipulation rounded-xl border border-white/15 bg-[#090b0e] px-3 text-base text-white placeholder:text-sm placeholder:text-[#6b7280] focus:border-[#22c55e] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#d1d5db]">
                  <Mail className="h-3.5 w-3.5 text-[#38bdf8]" />
                  <span>Email Address</span>
                </label>
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="min-h-[44px] w-full touch-manipulation rounded-xl border border-white/15 bg-[#090b0e] px-3 text-base text-white placeholder:text-sm placeholder:text-[#6b7280] focus:border-[#22c55e] focus:outline-none"
                />
              </div>

              <PhoneField
                dialCode={dialCode}
                onDialCodeChange={setDialCode}
                phone={phone}
                onPhoneChange={setPhone}
              />

              <div>
                <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#d1d5db]">
                  <Lock className="h-3.5 w-3.5 text-amber-300" />
                  <span>Create 4-Digit Security PIN</span>
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4}"
                  maxLength={4}
                  required
                  value={pin}
                  onChange={(e) =>
                    setPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                  }
                  placeholder="4-digit PIN (e.g. 1234)"
                  className="min-h-[44px] w-full touch-manipulation rounded-xl border border-white/15 bg-[#090b0e] px-3 text-base tracking-widest text-white placeholder:text-sm placeholder:tracking-normal placeholder:text-[#6b7280] focus:border-[#22c55e] focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-[#9ca3af]">
                  Links your Pro pass to your phone so you can unlock it on any
                  device.
                </p>
              </div>
            </div>

            <p className="text-center text-[11px] leading-snug text-amber-200/90">
              Keep your phone unlocked and ensure enough Mobile Money balance
              (including small network fees) so you can approve the MTN/Airtel
              PIN prompt immediately.
            </p>

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#16a34a] px-4 py-3 text-sm font-bold text-white shadow-lg shadow-emerald-950/50 transition hover:bg-[#22c55e] hover:text-[#090b0e] disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>
                {submitting
                  ? 'Opening NardoPay Checkout…'
                  : 'Pay with MTN MoMo / Airtel Money'}
              </span>
            </button>

            <p className="text-center text-[11px] leading-snug text-[#9ca3af]">
              Next: Review your pre-filled details on NardoPay and tap Continue
              to complete payment.
            </p>

            <div className="pt-1 text-center">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setSuccessMsg(null);
                  setView('access');
                }}
                className="text-xs font-semibold text-amber-300 underline decoration-amber-300/40 underline-offset-4 hover:text-amber-200"
              >
                Access My Pro Account
              </button>
            </div>
          </form>
        )}

        {view === 'access' && (
          <form onSubmit={(e) => void handleLogin(e)} className="mt-4 space-y-3.5">
            <PhoneField
              dialCode={dialCode}
              onDialCodeChange={setDialCode}
              phone={phone}
              onPhoneChange={setPhone}
            />

            <div>
              <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#d1d5db]">
                <Lock className="h-3.5 w-3.5 text-amber-300" />
                <span>4-Digit Security PIN</span>
              </label>
              <input
                type="password"
                inputMode="numeric"
                pattern="\d{4}"
                maxLength={4}
                required
                value={pin}
                onChange={(e) =>
                  setPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                }
                placeholder="Enter your 4-digit PIN"
                className="min-h-[44px] w-full touch-manipulation rounded-xl border border-white/15 bg-[#090b0e] px-3 text-base tracking-widest text-white placeholder:text-sm placeholder:tracking-normal placeholder:text-[#6b7280] focus:border-[#22c55e] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 px-4 py-2.5 text-sm font-bold text-[#090b0e] transition hover:bg-amber-300 disabled:opacity-60"
            >
              <KeyRound className="h-4 w-4" />
              <span>
                {submitting ? 'Unlocking…' : 'Unlock My Pro Account'}
              </span>
            </button>

            <div className="flex items-center justify-between pt-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setResetPinMode(true);
                  setView('recover');
                }}
                className="font-medium text-amber-300 hover:text-amber-200"
              >
                Forgot PIN? Reset via Recovery Code
              </button>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setView('upgrade');
                }}
                className="font-medium text-[#9ca3af] hover:text-white"
              >
                Buy a Pass
              </button>
            </div>
          </form>
        )}

        {view === 'recover' && (
          <form
            onSubmit={(e) => void handleRecover(e)}
            className="mt-4 space-y-3.5"
          >
            <PhoneField
              dialCode={dialCode}
              onDialCodeChange={setDialCode}
              phone={phone}
              onPhoneChange={setPhone}
            />

            <div>
              <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#d1d5db]">
                <KeyRound className="h-3.5 w-3.5 text-amber-300" />
                <span>Backup Recovery Code</span>
              </label>
              <input
                type="text"
                required
                value={recoveryCodeInput}
                onChange={(e) =>
                  setRecoveryCodeInput(e.target.value.toUpperCase())
                }
                placeholder="JF-8492-KLA"
                className="min-h-[44px] w-full touch-manipulation rounded-xl border border-white/15 bg-[#090b0e] px-3 font-mono text-base uppercase text-white placeholder:font-sans placeholder:text-sm placeholder:normal-case placeholder:text-[#6b7280] focus:border-[#22c55e] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#d1d5db]">
                <Lock className="h-3.5 w-3.5 text-amber-300" />
                <span>New 4-Digit PIN (Optional)</span>
              </label>
              <input
                type="password"
                inputMode="numeric"
                pattern="\d{4}"
                maxLength={4}
                value={newPin}
                onChange={(e) =>
                  setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                }
                placeholder="Set a new 4-digit PIN"
                className="min-h-[44px] w-full touch-manipulation rounded-xl border border-white/15 bg-[#090b0e] px-3 text-base tracking-widest text-white placeholder:text-sm placeholder:tracking-normal placeholder:text-[#6b7280] focus:border-[#22c55e] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 px-4 py-2.5 text-sm font-bold text-[#090b0e] transition hover:bg-amber-300 disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>
                {submitting ? 'Verifying…' : 'Restore Pro Account'}
              </span>
            </button>

            <div className="flex items-center justify-between pt-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setView('access');
                }}
                className="font-medium text-[#9ca3af] hover:text-white"
              >
                ← Back to PIN Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setView('upgrade');
                }}
                className="font-medium text-amber-300 hover:text-amber-200"
              >
                Buy a Pass
              </button>
            </div>
          </form>
        )}
        </div>
      </div>
    </div>
  );
}
