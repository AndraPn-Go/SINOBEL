import { Bell, CheckCheck, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { NotificationDTO } from '@shared/types';
import { emitNotificationsUpdated } from '@/components/NotificationBell';
import { Alert, Badge, Button, Card, GlassCard } from '@/components/ui/Primitives';
import { ApiError, apiFetch } from '@/lib/api';

interface NotificationResponse {
  items: NotificationDTO[];
  unreadCount: number;
}

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function PesertaNotifikasiPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<NotificationDTO[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [tab, setTab] = useState<'all' | 'unread'>('all');
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const data = await apiFetch<NotificationResponse>('/api/notifikasi?limit=50');
      setItems(Array.isArray(data.items) ? data.items : []);
      setUnreadCount(typeof data.unreadCount === 'number' ? data.unreadCount : 0);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'Gagal memuat daftar notifikasi.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const visibleItems = useMemo(
    () => (tab === 'unread' ? items.filter((item) => !item.is_read) : items),
    [items, tab],
  );

  const handleReadAndOpen = async (item: NotificationDTO) => {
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
        // Allow user to proceed even if read toggle fails transiently.
      }
    }
    if (item.link_path) {
      navigate(item.link_path);
    }
  };

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    try {
      await apiFetch('/api/notifikasi/read-all', { method: 'POST' });
      setItems((prev) => prev.map((row) => ({ ...row, is_read: true })));
      setUnreadCount(0);
      emitNotificationsUpdated(0);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'Gagal menandai seluruh notifikasi sebagai dibaca.',
      );
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div className="space-y-6">
      <GlassCard className="p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <Badge tone="navy">
              <Bell className="h-3.5 w-3.5" aria-hidden="true" />
              Kotak Notifikasi
            </Badge>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-slate-900">
              Notifikasi Pengajuan Beasiswa
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-slate-700">
              Riwayat pembaruan otomatis dari Biro KTLN atas pengajuan berkas, permintaan revisi,
              hasil verifikasi, disposisi, hingga pengesahan akhir.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {unreadCount > 0 ? (
              <Button
                variant="primary"
                size="sm"
                loading={markingAll}
                onClick={() => void handleMarkAllRead()}
              >
                <CheckCheck className="h-4 w-4" aria-hidden="true" />
                <span>Tandai Semua Dibaca</span>
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              disabled={loading}
              onClick={() => void loadNotifications()}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Muat Ulang</span>
            </Button>
          </div>
        </div>
      </GlassCard>

      {errorMessage ? (
        <Alert
          variant="error"
          title="Gagal Memuat Notifikasi"
          onRetry={() => void loadNotifications()}
        >
          {errorMessage}
        </Alert>
      ) : null}

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('all')}
              className={`min-h-[38px] rounded-full px-4 text-xs font-semibold transition-colors ${
                tab === 'all'
                  ? 'bg-[#0F42C0] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Semua ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('unread')}
              className={`min-h-[38px] rounded-full px-4 text-xs font-semibold transition-colors ${
                tab === 'unread'
                  ? 'bg-[#0F42C0] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Belum Dibaca ({unreadCount})
            </button>
          </div>
        </div>

        {loading ? (
          <p className="px-5 py-10 text-center text-sm text-slate-600">Memuat notifikasi...</p>
        ) : visibleItems.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-600">
            {tab === 'unread'
              ? 'Tidak ada notifikasi yang belum dibaca.'
              : 'Belum ada notifikasi pada akun Anda.'}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {visibleItems.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => void handleReadAndOpen(item)}
                  className={`flex w-full items-start gap-4 px-5 py-4 text-left transition-colors hover:bg-slate-50 ${
                    item.is_read ? 'bg-white' : 'bg-[#EEF3FD]/70'
                  }`}
                >
                  <span
                    className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${
                      item.is_read ? 'bg-slate-300' : 'bg-[#1F06AC]'
                    }`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-heading text-sm font-bold text-slate-900">
                          {item.title}
                        </p>
                        <Badge tone={item.is_read ? 'neutral' : 'info'}>{item.category}</Badge>
                      </div>
                      <span className="text-xs text-slate-500">
                        {formatDateTime(item.created_at)}
                      </span>
                    </div>
                    <p className="text-sm leading-relaxed text-slate-700">{item.message}</p>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
