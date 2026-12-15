import { CheckCircle2, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SCHOLARSHIP_CATEGORIES } from '@shared/constants';
import type { ScholarshipCategoryType } from '@shared/types';

export interface ScholarshipRoadmapProps {
  descriptions: Record<ScholarshipCategoryType, string>;
}

export function ScholarshipRoadmap({ descriptions }: ScholarshipRoadmapProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const cardRefs = useRef<Array<HTMLDivElement | null>>([]);

  const updateActiveOnScroll = useCallback(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const viewportFocusY = window.innerHeight * 0.48;
    let bestIndex = 0;
    let bestDistance = Number.POSITIVE_INFINITY;

    cardRefs.current.forEach((node, index) => {
      if (!node) {
        return;
      }
      const rect = node.getBoundingClientRect();
      if (rect.height === 0 && rect.width === 0) {
        return;
      }
      const cardCenterY = rect.top + rect.height / 2;
      const distance = Math.abs(cardCenterY - viewportFocusY);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = index;
      }
    });

    if (Number.isFinite(bestDistance)) {
      setActiveIndex(bestIndex);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    let frameId: number | null = null;
    const handleScrollOrResize = () => {
      if (frameId !== null) {
        return;
      }
      frameId = window.requestAnimationFrame(() => {
        frameId = null;
        updateActiveOnScroll();
      });
    };

    updateActiveOnScroll();
    window.addEventListener('scroll', handleScrollOrResize, { passive: true });
    window.addEventListener('resize', handleScrollOrResize, { passive: true });

    return () => {
      window.removeEventListener('scroll', handleScrollOrResize);
      window.removeEventListener('resize', handleScrollOrResize);
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
      }
    };
  }, [updateActiveOnScroll]);

  const handleSelectCard = (index: number) => {
    setActiveIndex(index);
    const target = cardRefs.current[index];
    if (target && typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  return (
    <div className="relative isolate mx-auto mt-12 max-w-5xl">
      <div className="space-y-6 md:space-y-1">
        {SCHOLARSHIP_CATEGORIES.map((category, index) => {
          const isLeft = index % 2 === 0;
          const isActive = index === activeIndex;
          const isLast = index === SCHOLARSHIP_CATEGORIES.length - 1;
          const stepLabel = `0${index + 1}`;
          const nextStepIsActive = index + 1 === activeIndex;
          const connectorLit = isActive || nextStepIsActive;

          return (
            <div key={category} className="relative">
              <div className="grid grid-cols-[40px_1fr] items-center gap-x-3 md:grid-cols-[1fr_112px_1fr] md:gap-x-0">
                {/* Level node & connecting arms (single DOM node, positioned in col 1 on mobile / col 2 on desktop) */}
                <div className="relative col-start-1 row-start-1 flex h-full min-h-[150px] items-center justify-center md:col-start-2 md:min-h-[168px]">
                  {/* Mobile vertical rail */}
                  {!isLast ? (
                    <span
                      aria-hidden="true"
                      className={`absolute bottom-[-24px] left-1/2 top-1/2 w-0.5 -translate-x-1/2 transition-colors duration-500 md:hidden ${
                        connectorLit
                          ? 'bg-gradient-to-b from-[#0F42C0] to-[#5882E8]'
                          : 'bg-slate-300'
                      }`}
                    />
                  ) : null}

                  {/* Desktop horizontal branch arm toward left or right card */}
                  <span
                    aria-hidden="true"
                    className={`hidden md:block absolute top-1/2 h-0.5 w-1/2 -translate-y-1/2 transition-all duration-500 ${
                      isLeft ? 'left-0' : 'right-0'
                    } ${
                      isActive
                        ? 'bg-[#0F42C0] shadow-[0_0_12px_rgba(15,66,192,0.5)]'
                        : 'bg-slate-300'
                    }`}
                  />

                  <button
                    type="button"
                    onClick={() => handleSelectCard(index)}
                    aria-label={`Sorot Level ${stepLabel}: ${category}`}
                    className={`relative z-10 flex h-10 w-10 items-center justify-center rounded-full border-2 font-mono text-xs font-bold transition-all duration-500 md:h-11 md:w-11 ${
                      isActive
                        ? 'scale-110 border-[#E3EF4F] bg-[#0F42C0] text-white shadow-[0_0_24px_rgba(15,66,192,0.55)]'
                        : 'border-slate-700 bg-[#121638] text-slate-300 hover:border-[#5882E8]'
                    }`}
                  >
                    {stepLabel}
                  </button>
                </div>

                {/* Single Card instance placed zig-zag on desktop (left on even, right on odd) */}
                <div
                  ref={(el) => {
                    cardRefs.current[index] = el;
                  }}
                  onClick={() => handleSelectCard(index)}
                  role="button"
                  tabIndex={0}
                  aria-current={isActive ? 'step' : undefined}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      handleSelectCard(index);
                    }
                  }}
                  className={`col-start-2 row-start-1 group relative rounded-2xl border p-5 text-left transition-[transform,border-color,background-color,box-shadow,opacity] duration-500 ease-out sm:p-7 ${
                    isLeft ? 'md:col-start-1 md:mr-3' : 'md:col-start-3 md:ml-3'
                  } ${
                    isActive
                      ? 'scale-[1.02] border-[#0F42C0] bg-white text-slate-900 shadow-[0_24px_50px_-14px_rgba(31,6,172,0.28)] ring-4 ring-[#5882E8]/25'
                      : 'scale-[0.97] border-slate-800 bg-[#121638]/90 text-slate-300 opacity-70 shadow-none hover:opacity-90'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-xs font-bold transition-colors duration-300 ${
                        isActive
                          ? 'bg-[#E3EF4F] text-[#1F06AC] shadow-sm'
                          : 'border border-slate-700 bg-slate-800/90 text-slate-300'
                      }`}
                    >
                      <span>Level {stepLabel}</span>
                    </span>

                    {isActive ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F42C0]">
                        <Sparkles className="h-4 w-4" aria-hidden="true" />
                        <span>Aktif</span>
                      </span>
                    ) : (
                      <CheckCircle2 className="h-4 w-4 text-slate-500" aria-hidden="true" />
                    )}
                  </div>

                  <h3
                    className={`font-heading mt-3 text-base font-bold transition-colors duration-300 sm:text-lg ${
                      isActive ? 'text-slate-900' : 'text-slate-200'
                    }`}
                  >
                    {category}
                  </h3>

                  <p
                    className={`mt-2 text-sm leading-relaxed transition-colors duration-300 ${
                      isActive ? 'text-slate-700' : 'text-slate-400'
                    }`}
                  >
                    {descriptions[category]}
                  </p>
                </div>
              </div>

              {/* Desktop zig-zag curved path connecting card i to card i+1 */}
              {!isLast ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none hidden h-16 md:flex md:items-center md:justify-center"
                >
                  <svg
                    viewBox="0 0 360 64"
                    fill="none"
                    className="h-16 w-96 overflow-visible"
                    preserveAspectRatio="none"
                  >
                    <path
                      d={
                        isLeft
                          ? 'M 32 0 C 32 36, 328 28, 328 64'
                          : 'M 328 0 C 328 36, 32 28, 32 64'
                      }
                      stroke={connectorLit ? '#0F42C0' : '#CBD5E1'}
                      strokeWidth={connectorLit ? '3' : '2'}
                      strokeDasharray={connectorLit ? 'none' : '6 6'}
                      strokeLinecap="round"
                      className="transition-all duration-500"
                    />
                    <circle
                      cx={isLeft ? 32 : 328}
                      cy="0"
                      r="4"
                      fill={isActive ? '#E3EF4F' : '#94A3B8'}
                      stroke={isActive ? '#0F42C0' : 'none'}
                      strokeWidth="2"
                    />
                    <circle
                      cx={isLeft ? 328 : 32}
                      cy="64"
                      r="4"
                      fill={nextStepIsActive ? '#E3EF4F' : '#94A3B8'}
                      stroke={nextStepIsActive ? '#0F42C0' : 'none'}
                      strokeWidth="2"
                    />
                  </svg>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
