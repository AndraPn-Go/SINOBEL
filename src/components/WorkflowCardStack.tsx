import { Pause, Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { WORKFLOW_STAGES } from '@/lib/workflow';

const HOLD_MS = 2800;
const PULL_OUT_MS = 280;

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function WorkflowCardStack() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [phase, setPhase] = useState<'idle' | 'pullOut'>('idle');
  const [isPaused, setIsPaused] = useState(false);

  const total = WORKFLOW_STAGES.length;

  useEffect(() => {
    if (isPaused || prefersReducedMotion()) {
      return;
    }

    let pullTimer: number | undefined;
    const cycleTimer = window.setInterval(() => {
      setPhase('pullOut');
      pullTimer = window.setTimeout(() => {
        setActiveIndex((prev) => (prev + 1) % total);
        setPhase('idle');
      }, PULL_OUT_MS);
    }, HOLD_MS + PULL_OUT_MS);

    return () => {
      window.clearInterval(cycleTimer);
      if (pullTimer !== undefined) {
        window.clearTimeout(pullTimer);
      }
    };
  }, [isPaused, total]);

  const handleSelectStage = (index: number) => {
    setPhase('idle');
    setActiveIndex(index);
  };

  return (
    <div
      className="mx-auto mt-10 max-w-3xl"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setIsPaused(false);
        }
      }}
    >
      <div className="workflow-deck-stage relative mx-auto min-h-[330px] w-full max-w-xl px-6 py-4 sm:min-h-[280px] sm:px-10">
        <ol
          aria-label="Tumpukan kartu alur pemrosesan 4 tahap"
          className="relative h-[285px] w-full sm:h-[235px]"
        >
          {WORKFLOW_STAGES.map((item, index) => {
            const offset = (index - activeIndex + total) % total;
            const isFront = offset === 0;
            const isPullingOut = isFront && phase === 'pullOut';

            let slotClass = 'workflow-card-slot-0';
            if (isPullingOut) {
              slotClass = 'workflow-card-slot-exit';
            } else if (offset === 1) {
              slotClass = 'workflow-card-slot-1';
            } else if (offset === 2) {
              slotClass = 'workflow-card-slot-2';
            } else if (offset === 3) {
              slotClass = 'workflow-card-slot-3';
            }

            return (
              <li
                key={item.step}
                onClick={() => handleSelectStage(index)}
                className={`workflow-deck-card absolute inset-x-0 top-0 mx-auto flex min-h-[235px] w-full flex-col justify-between rounded-2xl border p-6 transition-all duration-500 ease-out sm:min-h-[200px] sm:p-7 ${slotClass} ${
                  isFront
                    ? 'cursor-default border-[#5882E8]/55 border-t-4 border-t-[#0F42C0] bg-white shadow-[0_22px_45px_-16px_rgba(31,6,172,0.24)]'
                    : 'cursor-pointer border-[#5882E8]/40 border-t-4 border-t-[#5882E8] bg-[#EEF3FD]/95 shadow-[0_12px_28px_-14px_rgba(15,66,192,0.22)] hover:border-[#0F42C0]/60'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <span
                    className={`inline-flex items-center rounded-full px-3 py-1 font-mono text-xs font-semibold ${
                      isFront
                        ? 'bg-[#0F42C0] text-white shadow-sm shadow-[#1F06AC]/20'
                        : 'bg-white text-[#1F06AC] border border-[#5882E8]/40'
                    }`}
                  >
                    Tahap {item.step}
                  </span>
                  <span className="font-mono text-xs font-semibold text-slate-600">
                    {item.step} / 0{total}
                  </span>
                </div>

                <h3 className="font-heading mt-3 text-lg font-bold text-slate-900 sm:text-xl">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-700">{item.description}</p>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        {WORKFLOW_STAGES.map((item, index) => {
          const isCurrent = index === activeIndex;
          return (
            <button
              key={item.step}
              type="button"
              onClick={() => handleSelectStage(index)}
              aria-current={isCurrent ? 'step' : undefined}
              className={`inline-flex min-h-[44px] items-center rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                isCurrent
                  ? 'bg-[#0F42C0] text-white shadow-sm shadow-[#1F06AC]/20'
                  : 'border border-slate-300 bg-white text-slate-700 hover:border-[#5882E8] hover:bg-[#EEF3FD] hover:text-[#1F06AC]'
              }`}
            >
              Tahap {item.step}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setIsPaused((prev) => !prev)}
          aria-pressed={isPaused}
          aria-label={isPaused ? 'Lanjutkan rotasi kartu' : 'Jeda rotasi kartu'}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#5882E8] hover:bg-[#EEF3FD] hover:text-[#1F06AC]"
        >
          {isPaused ? (
            <>
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Putar</span>
            </>
          ) : (
            <>
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Jeda</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
