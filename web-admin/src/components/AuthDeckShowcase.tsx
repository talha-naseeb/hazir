import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ShieldCheck } from 'lucide-react';
import { cn } from './ui/cn';

const SLIDE_COUNT = 4;
const AUTO_ADVANCE_MS = 3000;

interface ShiftlyIceNavyMarkProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/** Shiftly Kinetic Ribbons "S" mark re-tinted in Arctic Ice & Deep Navy. */
export const ShiftlyIceNavyMark: React.FC<ShiftlyIceNavyMarkProps> = ({
  size = 'md',
  className,
}) => {
  const badgeSize =
    size === 'sm'
      ? 'w-7 h-7 rounded-lg'
      : size === 'lg'
        ? 'w-10 h-10 rounded-xl'
        : 'w-9 h-9 rounded-xl';
  const iconSize = size === 'sm' ? 18 : size === 'lg' ? 24 : 22;

  return (
    <div
      className={cn(
        badgeSize,
        'flex items-center justify-center flex-shrink-0 ring-1 ring-inset ring-sky-300/25 shadow-sm',
        className,
      )}
      style={{
        background:
          'radial-gradient(circle at 28% 22%, rgba(56, 189, 248, 0.22), transparent 56%), linear-gradient(145deg, #0E2B4E 0%, #07162B 65%, #040C18 100%)',
      }}
    >
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <path
          d="M27.5 11H49.5C51.6 11 52.6 13.5 51.1 15L29.6 35.6C27.7 37.4 24.7 37.3 22.9 35.4L15.4 27.6C13.3 25.4 13.5 22 15.8 20L24.2 12.6C25.1 11.6 26.3 11 27.5 11Z"
          fill="#38BDF8"
        />
        <path
          d="M35.5 11H49.5C51.6 11 52.6 13.5 51.1 15L29.6 35.6C28.8 36.4 27.7 36.8 26.7 36.9L38.2 25.8C40.1 24 40.2 21 38.4 19.1L31.8 12.2C32.9 11.4 34.2 11 35.5 11Z"
          fill="#BAE6FD"
          fillOpacity="0.5"
        />
        <path
          d="M36.5 53H14.5C12.4 53 11.4 50.5 12.9 49L34.4 28.4C36.3 26.6 39.3 26.7 41.1 28.6L48.6 36.4C50.7 38.6 50.5 42 48.2 44L39.8 51.4C38.9 52.4 37.7 53 36.5 53Z"
          fill="#7DD3FC"
        />
        <path
          d="M28.5 53H14.5C12.4 53 11.4 50.5 12.9 49L34.4 28.4C35.2 27.6 36.3 27.2 37.3 27.1L25.8 38.2C23.9 40 23.8 43 25.6 44.9L32.2 51.8C31.1 52.6 29.8 53 28.5 53Z"
          fill="#E0F2FE"
          fillOpacity="0.45"
        />
      </svg>
    </div>
  );
};

interface SlideCopy {
  tabLabel: string;
  title: string;
  desc: string;
  stat: string;
  statLabel: string;
  badge: string;
}

interface BilingualDeckData {
  hint: string;
  prevLabel: string;
  nextLabel: string;
  pauseLabel: string;
  playLabel: string;
  carouselLabel: string;
  attendance: SlideCopy & {
    tags: string[];
    rows: [string, string, string][];
  };
  payroll: SlideCopy & {
    wpsSub: string;
    nitaqatLabel: string;
    deptBars: [string, number][];
  };
  approvals: SlideCopy & {
    requests: [string, string, string, string][];
  };
  security: SlideCopy & {
    audits: [string, string, string][];
  };
}

const DECK_COPY: Record<'en' | 'ar', BilingualDeckData> = {
  en: {
    hint: 'Click any card to cycle',
    prevLabel: 'Previous slide',
    nextLabel: 'Next slide',
    pauseLabel: 'Pause carousel',
    playLabel: 'Play carousel',
    carouselLabel: 'Shiftly platform highlights',
    attendance: {
      tabLabel: '01 Attendance',
      title: 'Geofenced attendance verified in real time.',
      desc: 'Track on-site and remote check-ins across every branch with hardware-signed timestamps and zero GPS spoofing.',
      stat: '96.4%',
      statLabel: 'Checked in today',
      badge: 'Live · 241 / 250',
      tags: ['Riyadh HQ', 'Jeddah', 'Remote'],
      rows: [
        ['Sara Al-Qahtani', 'Riyadh HQ · 08:58', 'Verified'],
        ['Omar Haddad', 'Jeddah Branch · 09:02', 'Verified'],
        ['Lina Mansour', 'Remote Mode · 09:05', 'Verified'],
      ],
    },
    payroll: {
      tabLabel: '02 WPS Payroll',
      title: 'WPS payroll & Nitaqat ratios always audit-ready.',
      desc: 'Automatically reconcile overtime, GOSI deductions, and Saudization bands before exporting your monthly WPS bank file.',
      stat: 'SAR 482.9k',
      statLabel: 'Monthly WPS ready',
      badge: 'Platinum · 74%',
      wpsSub: '100% GOSI & Mudad validated',
      nitaqatLabel: 'Nitaqat Saudization Band',
      deptBars: [
        ['Engineering', 84],
        ['Operations', 68],
        ['Sales', 52],
        ['Finance', 41],
      ],
    },
    approvals: {
      tabLabel: '03 Approvals',
      title: 'Approve leave & shift requests in two clicks.',
      desc: 'Route requests automatically from line managers to HR with live balance checks and instant calendar conflict alerts.',
      stat: '2 Pending',
      statLabel: 'Awaiting HR sign-off',
      badge: 'Avg SLA · 14m',
      requests: [
        ['Annual Leave · 4 days', 'Faisal Al-Harbi · Engineering', 'Manager Approved', 'Approve'],
        ['Medical Leave · 1 day', 'Noura Al-Otaibi · Operations', 'HR Review', 'Review'],
      ],
    },
    security: {
      tabLabel: '04 Security',
      title: 'Ed25519 punch signing & Enterprise SSO.',
      desc: 'Enforce Azure AD or Okta SSO policies per domain, bind employee devices cryptographically, and inspect every audit event.',
      stat: '0 Spoofs',
      statLabel: 'Blocked this month',
      badge: 'Ed25519 + SSO',
      audits: [
        ['SSO Policy Enforced', 'Azure AD · acme-ops.sa', 'Active'],
        ['Device Key Verified', 'Ed25519 · iPhone 16 Pro', 'Trusted'],
        ['Audit Log Exported', 'ISO / SOC2 Trail', 'Signed'],
      ],
    },
  },
  ar: {
    hint: 'انقر على أي بطاقة للتنقل',
    prevLabel: 'الشريحة السابقة',
    nextLabel: 'الشريحة التالية',
    pauseLabel: 'إيقاف العرض مؤقتاً',
    playLabel: 'تشغيل العرض',
    carouselLabel: 'مزايا منصة Shiftly',
    attendance: {
      tabLabel: '01 الحضور',
      title: 'حضور موثق بالنطاق الجغرافي في الوقت الفعلي.',
      desc: 'تابع تسجيلات الحضور المكتبي وعن بُعد عبر كل الفروع مع توقيع أجهزة مشفر ومنع تزييف الموقع.',
      stat: '96.4%',
      statLabel: 'نسبة الحضور اليوم',
      badge: 'مباشر · 241 / 250',
      tags: ['مقر الرياض', 'فرع جدة', 'عن بُعد'],
      rows: [
        ['سارة القحطاني', 'مقر الرياض · 08:58', 'موثق'],
        ['عمر حداد', 'فرع جدة · 09:02', 'موثق'],
        ['لينا منصور', 'عن بُعد · 09:05', 'موثق'],
      ],
    },
    payroll: {
      tabLabel: '02 الرواتب WPS',
      title: 'ملف حماية الأجور WPS ونطاقات جاهز دائماً للتدقيق.',
      desc: 'طابق العمل الإضافي وحسميات التأمينات الاجتماعية ونسب التوطين تلقائياً قبل تصدير ملف البنك.',
      stat: '482.9k ر.س',
      statLabel: 'إجمالي مسير الشهر',
      badge: 'بلاتيني · 74%',
      wpsSub: 'مطابق 100% للتأمينات ومُدد',
      nitaqatLabel: 'نطاقات السعودة',
      deptBars: [
        ['الهندسة', 84],
        ['العمليات', 68],
        ['المبيعات', 52],
        ['المالية', 41],
      ],
    },
    approvals: {
      tabLabel: '03 الاعتمادات',
      title: 'اعتمد طلبات الإجازة والمناوبات بنقرتين.',
      desc: 'توجيه تلقائي من المدير المباشر إلى الموارد البشرية مع فحص الأرصدة وتنبيهات تعارض الجداول.',
      stat: 'طلبان معلقان',
      statLabel: 'بانتظار الموارد البشرية',
      badge: 'متوسط الاستجابة · 14د',
      requests: [
        ['إجازة سنوية · 4 أيام', 'فيصل الحربي · الهندسة', 'موافقة المدير', 'اعتماد'],
        ['إجازة مرضية · يوم واحد', 'نورة العتيبي · العمليات', 'مراجعة الموارد', 'مراجعة'],
      ],
    },
    security: {
      tabLabel: '04 الأمان',
      title: 'توقيع أجهزة Ed25519 ودخول موحد SSO.',
      desc: 'تطبيق سياسات Azure AD أو Okta لكل نطاق، وربط أجهزة الموظفين تشفيرياً مع سجل تدقيق غير قابل للتعديل.',
      stat: '0 تلاعب',
      statLabel: 'تم حجبه هذا الشهر',
      badge: 'Ed25519 + SSO',
      audits: [
        ['تفعيل الدخول الموحد', 'Azure AD · acme-ops.sa', 'نشط'],
        ['التحقق من مفتاح الجهاز', 'Ed25519 · iPhone 16 Pro', 'موثوق'],
        ['تصدير سجل التدقيق', 'متوافق مع ISO / SOC2', 'موقّع'],
      ],
    },
  },
};

function useDeckCarousel() {
  const [activeSlide, setActiveSlide] = useState(0);
  const [resetTick, setResetTick] = useState(0);

  const goToSlide = useCallback((index: number) => {
    setActiveSlide(((index % SLIDE_COUNT) + SLIDE_COUNT) % SLIDE_COUNT);
    setResetTick((t) => t + 1);
  }, []);

  const nextSlide = useCallback(() => {
    setActiveSlide((prev) => (prev + 1) % SLIDE_COUNT);
    setResetTick((t) => t + 1);
  }, []);

  const prevSlide = useCallback(() => {
    setActiveSlide((prev) => (prev - 1 + SLIDE_COUNT) % SLIDE_COUNT);
    setResetTick((t) => t + 1);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % SLIDE_COUNT);
    }, AUTO_ADVANCE_MS);
    return () => window.clearInterval(timer);
  }, [resetTick]);

  return {
    activeSlide,
    goToSlide,
    nextSlide,
    prevSlide,
  };
}

function renderSlideBody(idx: number, copy: BilingualDeckData): React.ReactNode {
  if (idx === 0) {
    const s = copy.attendance;
    return (
      <div className="space-y-4 text-white">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <svg width="56" height="56" viewBox="0 0 56 56" className="flex-shrink-0" aria-hidden="true">
              <circle cx="28" cy="28" r="22" stroke="rgba(186,230,253,0.16)" strokeWidth="5" fill="none" />
              <circle
                cx="28"
                cy="28"
                r="22"
                stroke="#38BDF8"
                strokeWidth="5"
                fill="none"
                strokeLinecap="round"
                strokeDasharray="138"
                strokeDashoffset="6"
                transform="rotate(-90 28 28)"
              />
              <text x="28" y="32" textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="700">
                96%
              </text>
            </svg>
            <div>
              <div className="text-xl font-bold tabular-nums">{s.stat}</div>
              <div className="text-xs text-sky-200/80">{s.statLabel}</div>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-sky-400/20 text-sky-200 border border-sky-300/25">
            {s.badge}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {s.tags.map((tag) => (
            <span key={tag} className="px-2 py-0.5 rounded-md text-xs bg-white/10 text-sky-100">
              {tag}
            </span>
          ))}
        </div>

        <div className="space-y-2">
          {s.rows.map(([name, meta, status]) => (
            <div
              key={name}
              className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 bg-white/[0.06] border border-white/[0.07]"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">{name}</div>
                <div className="text-xs text-sky-200/75">{meta}</div>
              </div>
              <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-sky-400/20 text-sky-200 flex-shrink-0">
                {status}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (idx === 1) {
    const s = copy.payroll;
    return (
      <div className="space-y-4 text-white">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-2xl font-bold tabular-nums">{s.stat}</div>
            <div className="text-xs text-sky-200/80 mt-0.5">{s.wpsSub}</div>
          </div>
          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-sky-300/20 text-sky-100 border border-sky-200/30">
            {s.badge}
          </span>
        </div>

        <div className="rounded-xl p-3 bg-white/[0.05] border border-white/[0.07]">
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="text-sky-100/85 font-medium">{s.nitaqatLabel}</span>
            <span className="font-semibold text-sky-200">74%</span>
          </div>
          <div className="grid grid-cols-10 gap-1">
            {Array.from({ length: 10 }, (_, i) => (
              <div
                key={i}
                className={cn(
                  'h-2 rounded-sm',
                  i < 7 ? 'bg-sky-400' : i === 7 ? 'bg-sky-200' : 'bg-white/15',
                )}
              />
            ))}
          </div>
        </div>

        <div className="space-y-2">
          {s.deptBars.map(([dept, pct]) => (
            <div key={dept} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-sky-100/85">{dept}</span>
                <span className="font-mono text-sky-300">{pct}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${pct}%`,
                    background: 'linear-gradient(90deg, #0284C7, #7DD3FC)',
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (idx === 2) {
    const s = copy.approvals;
    return (
      <div className="space-y-3.5 text-white">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-lg font-bold">{s.stat}</div>
            <div className="text-xs text-sky-200/80">{s.statLabel}</div>
          </div>
          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-sky-400/20 text-sky-200">
            {s.badge}
          </span>
        </div>

        <div className="space-y-2.5">
          {s.requests.map(([title, sub, stage, action]) => (
            <div
              key={title}
              className="rounded-xl p-3 bg-white/[0.06] border border-white/[0.08] space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">{title}</div>
                  <div className="text-xs text-sky-200/75 truncate">{sub}</div>
                </div>
                <span className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-sky-400/25 text-sky-100 flex-shrink-0">
                  {action}
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs text-sky-300/90">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-300" />
                <span>{stage}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const s = copy.security;
  return (
    <div className="space-y-3.5 text-white">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-sky-400/20 flex items-center justify-center text-sky-200">
            <ShieldCheck size={18} color="#7DD3FC" aria-hidden="true" />
          </div>
          <div>
            <div className="text-lg font-bold">{s.stat}</div>
            <div className="text-xs text-sky-200/80">{s.statLabel}</div>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-sky-400/20 text-sky-200">
          {s.badge}
        </span>
      </div>

      <div className="space-y-2">
        {s.audits.map(([name, meta, pill]) => (
          <div
            key={name}
            className="flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 bg-white/[0.06] border border-white/[0.07]"
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">{name}</div>
              <div className="text-xs text-sky-200/75 truncate">{meta}</div>
            </div>
            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-sky-400/20 text-sky-200 flex-shrink-0">
              {pill}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export interface AuthDeckShowcaseProps {
  isArabic: boolean;
  isDark: boolean;
}

/** Desktop 3D Stacked Card Deck carousel showcase in Deep Arctic Navy & Glacier Ice. */
export const AuthDeckShowcase: React.FC<AuthDeckShowcaseProps> = ({ isArabic, isDark }) => {
  const {
    activeSlide,
    goToSlide,
    nextSlide,
    prevSlide,
  } = useDeckCarousel();

  const copy = DECK_COPY[isArabic ? 'ar' : 'en'];
  const slides: SlideCopy[] = [copy.attendance, copy.payroll, copy.approvals, copy.security];
  const current = slides[activeSlide];
  const dirSign = isArabic ? -1 : 1;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (isArabic) prevSlide();
      else nextSlide();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (isArabic) nextSlide();
      else prevSlide();
    }
  };

  return (
    <section
      aria-roledescription="carousel"
      aria-label={copy.carouselLabel}
      onKeyDown={handleKeyDown}
      className="hidden lg:flex lg:col-span-6 flex-col justify-between p-8 xl:p-10 relative overflow-hidden"
      style={{
        background: isDark
          ? 'radial-gradient(circle at 18% 14%, rgba(56, 189, 248, 0.16), transparent 46%), linear-gradient(155deg, #091D38 0%, #040C18 78%)'
          : 'radial-gradient(circle at 18% 14%, rgba(56, 189, 248, 0.16), transparent 46%), linear-gradient(155deg, #0E2B4E 0%, #07162B 78%)',
      }}
    >
      {/* Top Bar */}
      <div className="relative z-10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <ShiftlyIceNavyMark size="md" />
          <span className="text-sm font-bold text-white tracking-tight">Shiftly</span>
        </div>
        <span className="text-xs text-sky-200/80">{copy.hint}</span>
      </div>

      {/* 3D Layered Card Deck */}
      <div
        className="relative my-6 h-[340px] mx-auto w-full max-w-[430px]"
        aria-live="off"
      >
        <div className="relative w-full h-full">
          {slides.map((slide, idx) => {
            const offset = (idx - activeSlide + SLIDE_COUNT) % SLIDE_COUNT;
            let transform = 'translate3d(0px, 0px, 0px) scale(1) rotate(0deg)';
            let zIndex = 30;
            let opacity = 1;
            let filter = 'none';

            if (offset === 1) {
              transform = `translate3d(${dirSign * 26}px, 14px, 0px) scale(0.94) rotate(${dirSign * 2}deg)`;
              zIndex = 20;
              opacity = 0.72;
              filter = 'brightness(0.84)';
            } else if (offset === 2) {
              transform = `translate3d(${dirSign * 46}px, 26px, 0px) scale(0.88) rotate(${dirSign * 4}deg)`;
              zIndex = 10;
              opacity = 0.42;
              filter = 'brightness(0.68)';
            } else if (offset === 3) {
              transform = `translate3d(${dirSign * -22}px, 12px, 0px) scale(0.92) rotate(${dirSign * -2}deg)`;
              zIndex = 15;
              opacity = 0.48;
              filter = 'brightness(0.72)';
            }

            return (
              <div
                key={slide.tabLabel}
                role="button"
                tabIndex={offset === 0 ? -1 : 0}
                aria-label={slide.tabLabel}
                onClick={() => {
                  if (idx === activeSlide) nextSlide();
                  else goToSlide(idx);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (idx === activeSlide) nextSlide();
                    else goToSlide(idx);
                  }
                }}
                className="auth-deck-card absolute inset-0 rounded-2xl border border-sky-300/25 p-5 shadow-2xl cursor-pointer flex flex-col justify-between overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
                style={{
                  backgroundColor: isDark ? '#0A1E38' : '#0C2342',
                  transform,
                  zIndex,
                  opacity,
                  filter,
                }}
              >
                <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-white/10">
                  <span className="text-xs font-semibold text-sky-300">{slide.tabLabel}</span>
                  <span className="text-xs font-mono text-sky-200/70">0{idx + 1}</span>
                </div>
                <div className="my-auto">{renderSlideBody(idx, copy)}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Synced Caption */}
      <div className="relative z-10">
        <h2 className="text-lg font-semibold text-white tracking-tight">{current.title}</h2>
        <p className="mt-1 text-xs text-sky-100/75 leading-relaxed">{current.desc}</p>
      </div>
    </section>
  );
};

/** Compact mobile summary banner for viewports below `lg`. */
export const AuthDeckMobileStrip: React.FC<{ isArabic: boolean }> = ({ isArabic }) => {
  const { activeSlide, nextSlide, prevSlide } = useDeckCarousel();
  const copy = DECK_COPY[isArabic ? 'ar' : 'en'];
  const slides: SlideCopy[] = [copy.attendance, copy.payroll, copy.approvals, copy.security];
  const current = slides[activeSlide];

  return (
    <div className="lg:hidden rounded-xl p-3 text-white flex items-center justify-between gap-3 bg-[#07162B] border border-sky-300/20">
      <div className="min-w-0">
        <div className="text-xs font-semibold text-sky-300 truncate">
          {current.tabLabel} · {current.stat}
        </div>
        <div className="text-xs text-sky-100/80 truncate">{current.title}</div>
      </div>
      <div className="flex items-center gap-1 flex-shrink-0">
        <button
          type="button"
          onClick={prevSlide}
          aria-label={copy.prevLabel}
          className="w-7 h-7 rounded-md bg-white/10 hover:bg-white/20 inline-flex items-center justify-center cursor-pointer"
        >
          <ChevronLeft
            size={13}
            className={isArabic ? 'scale-x-[-1]' : undefined}
            aria-hidden="true"
          />
        </button>
        <button
          type="button"
          onClick={nextSlide}
          aria-label={copy.nextLabel}
          className="w-7 h-7 rounded-md bg-white/10 hover:bg-white/20 inline-flex items-center justify-center cursor-pointer"
        >
          <ChevronRight
            size={13}
            className={isArabic ? 'scale-x-[-1]' : undefined}
            aria-hidden="true"
          />
        </button>
      </div>
    </div>
  );
};
