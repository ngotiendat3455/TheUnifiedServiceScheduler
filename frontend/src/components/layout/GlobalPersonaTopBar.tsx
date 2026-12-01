'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  CalendarCheck,
  Globe,
  LayoutGrid,
  LogIn,
  LogOut,
  ShieldCheck,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import { demoLoginAction, loginAction, logoutAction, registerAction } from '@/actions/auth';
import { useI18n } from '@/context/i18n';
import { DemoPersona, PowertrainType, UserProfile } from '@/types/scheduler';

interface GlobalPersonaTopBarProps {
  currentUser: UserProfile | null;
}

export function GlobalPersonaTopBar({ currentUser }: GlobalPersonaTopBarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { locale, setLocale, t } = useI18n();
  const [isPending, startTransition] = useTransition();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [authError, setAuthError] = useState<string | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [vin, setVin] = useState('');
  const [licensePlate, setLicensePlate] = useState('');
  const [make, setMake] = useState('Honda');
  const [model, setModel] = useState('CR-V');
  const [year, setYear] = useState(2024);
  const [powertrain, setPowertrain] = useState<PowertrainType>('ICE');

  const demoPersonaButtons: ReadonlyArray<{
    persona: DemoPersona;
    label: string;
    roleTag: string;
  }> = [
    { persona: 'CUSTOMER_MINH', label: t.personaMinh, roleTag: 'CUSTOMER' },
    { persona: 'ADVISOR_LAN', label: t.personaLan, roleTag: 'SERVICE_ADVISOR' },
    { persona: 'MANAGER_HUNG', label: t.personaHung, roleTag: 'WORKSHOP_MANAGER' },
  ];

  const handleDemoSwitch = (persona: DemoPersona) => {
    setAuthError(null);
    startTransition(async () => {
      const res = await demoLoginAction(persona);
      if (!res.success && res.error) {
        setAuthError(res.error.message);
        return;
      }
      router.refresh();
    });
  };

  const handleLogout = () => {
    startTransition(async () => {
      await logoutAction();
      router.refresh();
    });
  };

  const handleAuthSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    startTransition(async () => {
      if (authTab === 'login') {
        const res = await loginAction({ email, password });
        if (!res.success) {
          setAuthError(res.error?.message || 'Sign in failed.');
          return;
        }
      } else {
        const res = await registerAction({
          email,
          password,
          fullName,
          phone,
          ...(vin.trim().length === 17 && licensePlate.trim().length >= 4
            ? {
                initialVehicle: {
                  vin: vin.trim(),
                  licensePlate: licensePlate.trim(),
                  make: make.trim(),
                  model: model.trim(),
                  year,
                  powertrain,
                },
              }
            : {}),
        });
        if (!res.success) {
          setAuthError(res.error?.message || 'Registration failed.');
          return;
        }
      }
      setAuthModalOpen(false);
      router.refresh();
    });
  };

  const isStaff =
    currentUser?.role === 'SERVICE_ADVISOR' || currentUser?.role === 'WORKSHOP_MANAGER';

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-border bg-accent/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center gap-2.5 text-foreground">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-white shadow-sm">
                <Wrench className="h-5 w-5" />
              </span>
              <div>
                <div className="text-sm font-bold tracking-wide text-foreground">
                  KEYLOOP SCHEDULER
                </div>
                <div className="text-[11px] text-muted-foreground">
                  Unified Service Operations &amp; Bedrock AI
                </div>
              </div>
            </Link>

            <nav className="flex items-center gap-1.5">
              <Link
                href="/"
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  pathname === '/'
                    ? 'bg-primary text-white'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
              >
                <CalendarCheck className="h-3.5 w-3.5" />
                {t.navBookingPortal}
              </Link>
              <Link
                href="/dashboard"
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  pathname.startsWith('/dashboard')
                    ? 'bg-primary text-white'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                {t.navOperationsBoard}
                {!isStaff && <ShieldCheck className="h-3 w-3 text-warning" />}
              </Link>
            </nav>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setLocale(locale === 'en' ? 'vi' : 'en')}
              title="Switch UI language"
              className="flex cursor-pointer items-center gap-1 rounded-xl border border-border bg-background px-2.5 py-1.5 text-[11px] font-semibold text-muted-foreground hover:border-secondary hover:text-foreground"
            >
              <Globe className="h-3.5 w-3.5 text-secondary" />
              {locale.toUpperCase()}
            </button>

            <div className="flex items-center gap-1 rounded-xl border border-border bg-background p-1">
              <span className="px-2 text-[11px] font-medium text-muted-foreground">
                {t.demoSwitchLabel}:
              </span>
              {demoPersonaButtons.map((btn) => {
                const isActive = currentUser?.role === btn.roleTag;
                return (
                  <button
                    key={btn.persona}
                    type="button"
                    disabled={isPending}
                    onClick={() => handleDemoSwitch(btn.persona)}
                    className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                      isActive
                        ? 'bg-secondary font-semibold text-background'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                    } disabled:opacity-50`}
                  >
                    {btn.label}
                  </button>
                );
              })}
            </div>

            {currentUser ? (
              <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/60 px-3 py-1.5">
                <UserCheck className="h-4 w-4 text-secondary" />
                <div className="text-xs leading-tight">
                  <div className="font-semibold text-foreground">{currentUser.fullName}</div>
                  <div className="text-[10px] text-muted-foreground">
                    {currentUser.role}
                    {currentUser.dealership ? ` • ${currentUser.dealership.code}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleLogout}
                  title={t.signOut}
                  className="ml-1 cursor-pointer rounded-md p-1 text-muted-foreground hover:bg-background hover:text-destructive"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-muted px-3 py-1.5 text-xs font-medium text-foreground hover:bg-primary"
              >
                <LogIn className="h-3.5 w-3.5" />
                {t.signInRegister}
              </button>
            )}
          </div>
        </div>
      </header>

      {authModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-accent p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-foreground">
                {authTab === 'login' ? 'Sign In' : 'Create Vehicle Owner Account'}
              </h2>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="cursor-pointer rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mb-4 grid grid-cols-2 gap-2 rounded-xl bg-background p-1">
              <button
                type="button"
                onClick={() => setAuthTab('login')}
                className={`cursor-pointer rounded-lg py-1.5 text-xs font-semibold ${
                  authTab === 'login' ? 'bg-primary text-white' : 'text-muted-foreground'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setAuthTab('register')}
                className={`cursor-pointer rounded-lg py-1.5 text-xs font-semibold ${
                  authTab === 'register' ? 'bg-primary text-white' : 'text-muted-foreground'
                }`}
              >
                Register
              </button>
            </div>

            {authError && (
              <div className="mb-3 rounded-lg border border-destructive/50 bg-destructive/15 px-3 py-2 text-xs text-red-200">
                {authError}
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block text-muted-foreground">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="minh.nguyen@example.com"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground outline-none focus:border-secondary"
                />
              </div>
              <div>
                <label className="mb-1 block text-muted-foreground">Password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground outline-none focus:border-secondary"
                />
              </div>

              {authTab === 'register' && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-muted-foreground">Full Name</label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-muted-foreground">Phone Number</label>
                      <input
                        type="text"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                      />
                    </div>
                  </div>
                  <div className="rounded-xl border border-border bg-background/60 p-3">
                    <div className="mb-2 font-semibold text-secondary">
                      Initial Vehicle (Optional)
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        placeholder="VIN (17 chars)"
                        maxLength={17}
                        value={vin}
                        onChange={(e) => setVin(e.target.value)}
                        className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-foreground"
                      />
                      <input
                        type="text"
                        placeholder="License Plate"
                        value={licensePlate}
                        onChange={(e) => setLicensePlate(e.target.value)}
                        className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-foreground"
                      />
                      <input
                        type="text"
                        placeholder="Make (e.g. Honda)"
                        value={make}
                        onChange={(e) => setMake(e.target.value)}
                        className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-foreground"
                      />
                      <input
                        type="text"
                        placeholder="Model (e.g. CR-V)"
                        value={model}
                        onChange={(e) => setModel(e.target.value)}
                        className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-foreground"
                      />
                      <input
                        type="number"
                        value={year}
                        onChange={(e) => setYear(Number(e.target.value))}
                        className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-foreground"
                      />
                      <select
                        value={powertrain}
                        onChange={(e) => setPowertrain(e.target.value as PowertrainType)}
                        className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-foreground"
                      >
                        <option value="ICE">ICE</option>
                        <option value="HYBRID">HYBRID</option>
                        <option value="EV">EV</option>
                      </select>
                    </div>
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={isPending}
                className="w-full cursor-pointer rounded-lg bg-primary py-2 font-semibold text-white hover:bg-primary/90 disabled:opacity-50"
              >
                {isPending
                  ? 'Processing...'
                  : authTab === 'login'
                    ? 'Sign In'
                    : 'Create Account'}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
