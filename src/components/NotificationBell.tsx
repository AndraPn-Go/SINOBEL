import { Bell, CheckCheck } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { NotificationDTO } from '@shared/types';
import { apiFetch } from '@/lib/api';

interface NotificationResponse {
  items: NotificationDTO[];
  unreadCount: number;
}

interface NotificationBellProps {
  viewAllPath?: string;
}

function formatShortTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const NOTIFICATIONS_UPDATED_EVENT = 'sinobel:notifications-updated';

export function emitNotificationsUpdated(unreadCount?: number): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<{ unreadCount?: number }>(NOTIFICATIONS_UPDATED_EVENT, {
      detail: { unreadCount },
    }),
  );
}

export function NotificationBell({ viewAllPath }: NotificationBellProps) {
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<NotificationDTO[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<NotificationResponse>('/api/notifikasi?limit=8');
      setItems(Array.isArray(data.items) ? data.items : []);
      setUnreadCount(typeof data.unreadCount === 'number' ? data.unreadCount : 0);
    } catch {
      // Quiet fail inside header utility so navigation remains usable.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    const handleSync = (event: Event) => {
      const custom = event as CustomEvent<{ unreadCount?: number }>;
      if (typeof custom.detail?.unreadCount === 'number') {
        setUnreadCount(custom.detail.unreadCount);
      } else {
        void loadNotifications();
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void loadNotifications();
      }
    };
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, handleSync);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, handleSync);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [loadNotifications]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const handleToggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      void loadNotifications();
    }
  };

  const handleClickItem = async (item: NotificationDTO) => {
    if (!item.is_read) {
      try {
        await apiFetch(`/api/notifikasi/${item.id}/read`, { method: 'PATCH' });
        setItems((prev) =>
          prev.map((row) => (row.id === item.id ? { ...row, is_read: true } : row)),
        );
        setUnreadCount((prev) => {
          const next = Math.max(0, prev - 1);
          emitNotificationsUpdated(next);
          return next;
        });
      } catch {
        // Ignore read update error and still navigate if a path exists.
      }
    }
    setOpen(false);
    if (item.link_path) {
      navigate(item.link_path);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await apiFetch('/api/notifikasi/read-all', { method: 'POST' });
      setItems((prev) => prev.map((row) => ({ ...row, is_read: true })));
      setUnreadCount(0);
      emitNotificationsUpdated(0);
    } catch {
      // Quiet fail; user can retry from full notifications page.
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-label={
          unreadCount > 0
            ? `Notifikasi, ${unreadCount} belum dibaca`
            : 'Notifikasi'
        }
        aria-expanded={open}
        className="relative inline-flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 transition-colors hover:border-[#0F42C0]/40 hover:bg-[#EEF3FD] hover:text-[#1F06AC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F42C0]"
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {unreadCount > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 inline-flex min-h-[20px] min-w-[20px] items-center justify-center rounded-full bg-[#1F06AC] px-1 text-[11px] font-bold leading-none text-[#E3EF4F] shadow-sm">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Daftar notifikasi terbaru"
          className="fixed inset-x-3 top-20 z-50 rounded-2xl border border-slate-200 bg-white shadow-xl shadow-[#120B59]/15 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
            <div>
              <h2 className="font-heading text-sm font-bold text-slate-900">Notifikasi</h2>
              <p className="text-xs text-slate-600">
                {unreadCount > 0
                  ? `${unreadCount} pesan belum dibaca`
                  : 'Seluruh notifikasi telah dibaca'}
              </p>
            </div>
            {unreadCount > 0 ? (
              <button
                type="button"
                onClick={() => void handleMarkAllRead()}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-[#0F42C0] hover:bg-[#EEF3FD]"
              >
                <CheckCheck className="h-4 w-4" aria-hidden="true" />
                <span>Tandai semua</span>
              </button>
            ) : null}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {loading && items.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-slate-600">Memuat notifikasi...</p>
            ) : items.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-slate-600">
                Belum ada notifikasi baru.
              </p>
            ) : (
              items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void handleClickItem(item)}
                  className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50 ${
                    item.is_read ? 'bg-white' : 'bg-[#EEF3FD]/70'
                  }`}
                >
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                      item.is_read ? 'bg-slate-300' : 'bg-[#1F06AC]'
                    }`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-bold text-slate-900">{item.title}</p>
                      <span className="shrink-0 text-[11px] text-slate-500">
                        {formatShortTime(item.created_at)}
                      </span>
                    </div>
                    <p className="line-clamp-2 text-xs leading-relaxed text-slate-700">
                      {item.message}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>

          {viewAllPath ? (
            <div className="border-t border-slate-200 px-4 py-2.5 text-center">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  navigate(viewAllPath);
                }}
                className="min-h-[36px] text-xs font-semibold text-[#0F42C0] hover:underline"
              >
                Lihat Semua Notifikasi
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
