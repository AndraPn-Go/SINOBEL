import { LockKeyhole } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Alert, Button, Card, Input } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/lib/api';

interface LocationState {
  from?: {
    pathname?: string;
  };
}

const SNAKE_COUNT = 10;
const SEGMENT_SPACING = 22;
const SNAKE_INDICES = Array.from({ length: SNAKE_COUNT }, (_, idx) => idx);

export function LoginPage() {
  const { user, loading: authLoading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as LocationState | null;
  const redirectTarget =
    state?.from?.pathname && state.from.pathname.startsWith('/app')
      ? state.from.pathname
      : '/app';

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const trailLayerRef = useRef<HTMLDivElement | null>(null);
  const segmentRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const pointerRef = useRef({ x: 0, y: 0 });
  const pointsRef = useRef<Array<{ x: number; y: number }>>(
    Array.from({ length: SNAKE_COUNT }, () => ({ x: 0, y: 0 })),
  );
  const initializedRef = useRef(false);
  const visibleRef = useRef(false);
  const reducedMotionRef = useRef(false);
  const rafIdRef = useRef<number | null>(null);
  const stepTrailRef = useRef<() => void>(() => {});

  // Lock document scroll strictly while on /akses-ktln
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;

    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';

    return () => {
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
    };
  }, []);

  // Articulated snake-like LockKeyhole cursor trail loop (on-demand, sleeps when settled)
  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    reducedMotionRef.current =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotionRef.current) {
      return;
    }

    const tick = () => {
      rafIdRef.current = null;
      const points = pointsRef.current;
      const target = pointerRef.current;

      if (!initializedRef.current || !visibleRef.current) {
        return;
      }

      let maxDelta = 0;
      const headDx = (target.x - points[0].x) * 0.28;
      const headDy = (target.y - points[0].y) * 0.28;
      points[0].x += headDx;
      points[0].y += headDy;
      maxDelta = Math.max(maxDelta, Math.abs(headDx) + Math.abs(headDy));

      for (let i = 1; i < SNAKE_COUNT; i += 1) {
        const prev = points[i - 1];
        const curr = points[i];
        const dx = curr.x - prev.x;
        const dy = curr.y - prev.y;
        const dist = Math.hypot(dx, dy);
        const desiredSpacing = SEGMENT_SPACING - i * 0.7;

        let stepX = 0;
        let stepY = 0;
        if (dist > desiredSpacing && dist > 0.001) {
          const targetX = prev.x + (dx / dist) * desiredSpacing;
          const targetY = prev.y + (dy / dist) * desiredSpacing;
          stepX = (targetX - curr.x) * 0.48;
          stepY = (targetY - curr.y) * 0.48;
        } else {
          stepX = (prev.x - curr.x) * 0.06;
          stepY = (prev.y - curr.y) * 0.06;
        }
        curr.x += stepX;
        curr.y += stepY;
        maxDelta = Math.max(maxDelta, Math.abs(stepX) + Math.abs(stepY));
      }

      for (let i = 0; i < SNAKE_COUNT; i += 1) {
        const el = segmentRefs.current[i];
        if (!el) {
          continue;
        }
        const pt = points[i];
        const ahead = i === 0 ? target : points[i - 1];
        const dx = ahead.x - pt.x;
        const dy = ahead.y - pt.y;
        const leanDeg = Math.max(-22, Math.min(22, dx * 0.55));
        const scale = 1 - i * 0.055;
        const tiltY = Math.max(-10, Math.min(10, dy * 0.2));

        el.style.transform = `translate3d(${pt.x}px, ${pt.y}px, 0) translate(-50%, -50%) rotate(${leanDeg}deg) translateY(${tiltY}px) scale(${scale})`;
      }

      if (maxDelta > 0.08) {
        rafIdRef.current = window.requestAnimationFrame(tick);
      }
    };

    stepTrailRef.current = () => {
      if (rafIdRef.current === null) {
        rafIdRef.current = window.requestAnimationFrame(tick);
      }
    };

    return () => {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, []);

  if (!authLoading && user) {
    return <Navigate to={user.role === 'PESERTA' ? '/peserta/dashboard' : redirectTarget} replace />;
  }

  const setTrailVisibility = (show: boolean) => {
    visibleRef.current = show;
    if (trailLayerRef.current) {
      trailLayerRef.current.style.opacity = show ? '1' : '0';
    }
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (reducedMotionRef.current || event.pointerType === 'touch') {
      return;
    }

    const stage = stageRef.current;
    if (!stage) {
      return;
    }

    const stageRect = stage.getBoundingClientRect();
    const localX = event.clientX - stageRect.left;
    const localY = event.clientY - stageRect.top;
    pointerRef.current = { x: localX, y: localY };

    const card = cardRef.current;
    if (card) {
      const cardRect = card.getBoundingClientRect();
      const insideCard =
        event.clientX >= cardRect.left &&
        event.clientX <= cardRect.right &&
        event.clientY >= cardRect.top &&
        event.clientY <= cardRect.bottom;

      if (insideCard) {
        if (visibleRef.current) {
          setTrailVisibility(false);
        }
        return;
      }
    }

    if (!initializedRef.current) {
      initializedRef.current = true;
      for (let i = 0; i < SNAKE_COUNT; i += 1) {
        pointsRef.current[i] = { x: localX - i * 10, y: localY + i * 4 };
      }
    }

    if (!visibleRef.current) {
      setTrailVisibility(true);
    }
    stepTrailRef.current();
  };

  const handlePointerLeave = () => {
    setTrailVisibility(false);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedUsername = username.trim();

    if (!trimmedUsername || !password) {
      setErrorMessage('Username dan kata sandi wajib diisi.');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      const signedIn = await login(trimmedUsername, password);
      navigate(signedIn.role === 'PESERTA' ? '/peserta/dashboard' : redirectTarget, {
        replace: true,
      });
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage('Gagal menghubungi layanan autentikasi lokal.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      ref={stageRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="relative flex flex-1 items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_18%_22%,rgba(88,130,232,0.18),transparent_46%),radial-gradient(circle_at_84%_78%,rgba(31,6,172,0.14),transparent_46%)] px-4 py-6 sm:px-6"
    >
      {/* Snake-like LockKeyhole cursor follower visible only outside the login form card */}
      <div
        ref={trailLayerRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 opacity-0 transition-opacity duration-300"
      >
        {SNAKE_INDICES.map((index) => {
          const isHead = index === 0;
          const opacity = Math.max(0.24, 0.96 - index * 0.075);

          return (
            <span
              key={index}
              ref={(el) => {
                segmentRefs.current[index] = el;
              }}
              style={{ opacity }}
              className={`absolute left-0 top-0 flex items-center justify-center rounded-xl will-change-transform ${
                isHead
                  ? 'h-10 w-10 bg-[#0F42C0] text-white shadow-lg shadow-[#1F06AC]/30 ring-2 ring-[#E3EF4F]/90'
                  : index < 4
                    ? 'h-9 w-9 bg-[#1F06AC]/90 text-white shadow-md shadow-[#1F06AC]/20'
                    : 'h-8 w-8 bg-[#5882E8]/85 text-white shadow-sm shadow-[#0F42C0]/20'
              }`}
            >
              <LockKeyhole className={isHead ? 'h-5 w-5' : 'h-4 w-4'} />
            </span>
          );
        })}
      </div>

      {/* Centered Clean Internal Login Card (Zero Icons Inside) */}
      <div ref={cardRef} className="relative z-20 w-full max-w-md">
        <Card className="rounded-3xl border-[#5882E8]/35 bg-white p-6 shadow-[0_24px_56px_-18px_rgba(31,6,172,0.22)] sm:p-7">
          <div className="space-y-5">
            <div className="text-center">
              <h1 className="font-heading text-xl font-bold text-slate-900 sm:text-2xl">
                Masuk Ruang Kerja Internal
              </h1>
              <p className="mt-1 text-xs text-slate-600 sm:text-sm">
                Portal internal petugas Biro KTLN Kemensetneg RI.
              </p>
            </div>

            {errorMessage ? (
              <Alert variant="error" title="Autentikasi Gagal">
                {errorMessage}
              </Alert>
            ) : null}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <Input
                id="login-username"
                name="username"
                label="Nama Pengguna (Username)"
                placeholder="Masukkan username akun dinas"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="username"
                required
              />

              <Input
                id="login-password"
                name="password"
                type="password"
                label="Kata Sandi"
                placeholder="Masukkan kata sandi"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
              />

              <Button type="submit" loading={submitting} className="w-full rounded-full">
                {submitting ? 'Memverifikasi Sesi...' : 'Masuk ke Sistem'}
              </Button>
            </form>

            <p className="border-t border-slate-200/80 pt-3.5 text-center text-xs text-slate-600">
              Sesi aman cookie HttpOnly · Pengelolaan akun oleh Administrator.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
