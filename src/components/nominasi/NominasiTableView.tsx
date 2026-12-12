import { Edit3, Eye, FileCheck2, Send, Trash2 } from 'lucide-react';
import type { NominasiDTO, RoleCode } from '@shared/types';
import { Alert, Badge, Button, Card, Select, StatusBadge } from '@/components/ui/Primitives';

export type NominasiModalTab = 'preview' | 'verify' | 'dispose';

export interface NominasiTableViewProps {
  items: NominasiDTO[];
  total: number;
  page: number;
  limit: number;
  loading: boolean;
  error: string | null;
  queryTimeMs: number | null;
  userRole: RoleCode;
  userId: string;
  onRetry: () => void;
  onPageChange: (page: number) => void;
  onLimitChange: (limit: number) => void;
  onOpenDetail: (item: NominasiDTO, tab?: NominasiModalTab) => void;
  onEdit: (item: NominasiDTO) => void;
  onDeleteRequest: (item: NominasiDTO) => void;
}

export function NominasiTableView({
  items,
  total,
  page,
  limit,
  loading,
  error,
  queryTimeMs,
  userRole,
  userId,
  onRetry,
  onPageChange,
  onLimitChange,
  onOpenDetail,
  onEdit,
  onDeleteRequest,
}: NominasiTableViewProps) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const startRow = total === 0 ? 0 : (page - 1) * limit + 1;
  const endRow = Math.min(total, page * limit);

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
          <span className="font-medium text-slate-900">
            Menampilkan {startRow} sampai {endRow} dari {total} berkas
          </span>
          {queryTimeMs !== null ? (
            <Badge tone="neutral" data-testid="query-time-badge">
              Kueri DB: {queryTimeMs} ms
            </Badge>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="nominasi-page-limit" className="text-xs font-medium text-slate-700">
            Baris per halaman
          </label>
          <Select
            id="nominasi-page-limit"
            value={String(limit)}
            onChange={(event) => onLimitChange(Number(event.target.value))}
            className="w-24 min-h-[38px] py-1 text-xs"
          >
            <option value="6">6</option>
            <option value="10">10</option>
            <option value="25">25</option>
          </Select>
        </div>
      </div>

      {error ? (
        <div className="p-4">
          <Alert variant="error" title="Gagal Memuat Daftar Nominasi" onRetry={onRetry}>
            {error}
          </Alert>
        </div>
      ) : null}

      {loading ? (
        <div className="p-8 text-center text-sm text-slate-700">
          Memuat daftar nominasi beasiswa dari server...
        </div>
      ) : null}

      {!loading && !error && items.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-700">
          <p className="font-medium text-slate-900">
            Tidak ada berkas nominasi yang sesuai dengan kriteria pencarian.
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Ubah atau atur ulang filter pencarian untuk melihat data lainnya.
          </p>
        </div>
      ) : null}

      {!loading && !error && items.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-700">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Surat & Tahun
                </th>
                <th scope="col" className="px-4 py-3">
                  Peserta & NIP Tersamar
                </th>
                <th scope="col" className="px-4 py-3">
                  Instansi Pengusul
                </th>
                <th scope="col" className="px-4 py-3">
                  Skema & Negara Mitra
                </th>
                <th scope="col" className="px-4 py-3">
                  Status & PIC
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Aksi
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {items.map((item) => {
                const canEdit =
                  userRole === 'VERIFIKATOR' &&
                  (item.status_alur === 'TERDAFTAR' || item.status_alur === 'PERLU_REVISI');

                const canVerify =
                  userRole === 'VERIFIKATOR' &&
                  (item.status_alur === 'TERDAFTAR' ||
                    item.status_alur === 'PERLU_REVISI' ||
                    item.status_alur === 'TERVERIFIKASI');

                const canDisposeOrEndorse =
                  (userRole === 'PIMPINAN' &&
                    (item.status_alur === 'TERVERIFIKASI' ||
                      item.status_alur === 'DISPOSISI_BARU' ||
                      item.status_alur === 'DISPOSISI_DIPROSES')) ||
                  (userRole === 'VERIFIKATOR' &&
                    item.pic_user_id === userId &&
                    (item.status_alur === 'DISPOSISI_BARU' ||
                      item.status_alur === 'DISPOSISI_DIPROSES'));

                const canDelete = userRole === 'ADMIN' && item.status_alur !== 'DISAHKAN';

                return (
                  <tr key={item.id} className="align-top hover:bg-slate-50/70">
                    <td className="px-4 py-3.5">
                      <p className="font-mono text-xs font-semibold text-slate-900">
                        {item.nomor_surat}
                      </p>
                      <p className="mt-1 text-xs text-slate-600">
                        {item.tanggal_surat} | TA {item.tahun_anggaran}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-slate-900">{item.nama_peserta}</p>
                      <p className="mt-0.5 font-mono text-xs text-slate-700">
                        {item.nip_peserta_masked}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">{item.jabatan_peserta}</p>
                    </td>
                    <td className="px-4 py-3.5 text-slate-800">{item.instansi_pengusul}</td>
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-slate-900">
                        {item.kategori_nama ?? item.kategori_jenis ?? '-'}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {item.negara_nama ?? '-'}
                        {item.lembaga_donor ? ` (${item.lembaga_donor})` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-col items-start gap-1.5">
                        <StatusBadge status={item.status_alur} />
                        {item.disposisi_status !== 'BELUM' ? (
                          <StatusBadge status={item.disposisi_status} />
                        ) : null}
                        {item.pic_name ? (
                          <p className="text-xs text-slate-700">PIC: {item.pic_name}</p>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => onOpenDetail(item, 'preview')}
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Telaah / Detail</span>
                        </Button>

                        {canEdit ? (
                          <Button variant="secondary" size="sm" onClick={() => onEdit(item)}>
                            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Sunting</span>
                          </Button>
                        ) : null}

                        {canVerify ? (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => onOpenDetail(item, 'verify')}
                          >
                            <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Verifikasi</span>
                          </Button>
                        ) : null}

                        {canDisposeOrEndorse ? (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => onOpenDetail(item, 'dispose')}
                          >
                            <Send className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {userRole === 'PIMPINAN' ? 'Disposisi / Sahkan' : 'Progres PIC'}
                            </span>
                          </Button>
                        ) : null}

                        {canDelete ? (
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() => onDeleteRequest(item)}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Hapus</span>
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
        <span>
          Halaman {page} dari {totalPages}
        </span>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={loading || page <= 1}
            onClick={() => onPageChange(page - 1)}
          >
            Sebelumnya
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={loading || page >= totalPages}
            onClick={() => onPageChange(page + 1)}
          >
            Berikutnya
          </Button>
        </div>
      </div>
    </Card>
  );
}
