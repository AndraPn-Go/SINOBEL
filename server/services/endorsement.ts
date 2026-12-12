import { createHash, randomInt } from 'node:crypto';
import { ENDORSEMENT_MODE_SIMULATION } from '../../shared/constants';

export interface EndorsementNominationInput {
  id: string;
  nomor_surat: string;
  nomor_surat_norm?: string;
  tahun_anggaran: number;
  instansi_pengusul: string;
  nama_peserta: string;
  pdf_sha256: string;
}

export interface EndorsementPimpinanInput {
  id: string;
  username?: string;
  full_name: string;
}

export interface EndorsementResult {
  pengesahan_nomor: string;
  pengesahan_digest_sha256: string;
  pengesahan_mode: typeof ENDORSEMENT_MODE_SIMULATION;
  endorsed_at: string;
}

export interface EndorsementIssueOptions {
  sequenceNumber?: number;
  issuedAt?: Date;
}

export interface EndorsementServiceAdapter {
  issueEndorsement(
    nomination: EndorsementNominationInput,
    pimpinanUser: EndorsementPimpinanInput,
    options?: EndorsementIssueOptions,
  ): EndorsementResult;
}

/**
 * Local simulated Stage 04 endorsement adapter (pre-BSrE-BSSN integration).
 * Generates `BSRE-SIM-YYYY-XXXXXX` and a 64-char SHA-256 integrity digest.
 */
export class LocalSimulatedEndorsementAdapter implements EndorsementServiceAdapter {
  issueEndorsement(
    nomination: EndorsementNominationInput,
    pimpinanUser: EndorsementPimpinanInput,
    options?: EndorsementIssueOptions,
  ): EndorsementResult {
    const issuedAt = options?.issuedAt ?? new Date();
    const year = issuedAt.getUTCFullYear();
    const endorsedAt = issuedAt.toISOString();

    const seq =
      options?.sequenceNumber !== undefined && options.sequenceNumber >= 1
        ? options.sequenceNumber
        : randomInt(1, 1_000_000);
    const seqStr = String(seq).padStart(6, '0');
    const pengesahanNomor = `BSRE-SIM-${year}-${seqStr}`;

    const digestPayload = [
      nomination.id,
      nomination.nomor_surat_norm ?? nomination.nomor_surat,
      String(nomination.tahun_anggaran),
      nomination.instansi_pengusul,
      nomination.nama_peserta,
      nomination.pdf_sha256,
      pimpinanUser.id,
      pengesahanNomor,
      endorsedAt,
      ENDORSEMENT_MODE_SIMULATION,
    ].join('|');

    const digestSha256 = createHash('sha256').update(digestPayload, 'utf8').digest('hex');

    return {
      pengesahan_nomor: pengesahanNomor,
      pengesahan_digest_sha256: digestSha256,
      pengesahan_mode: ENDORSEMENT_MODE_SIMULATION,
      endorsed_at: endorsedAt,
    };
  }
}

/**
 * Isolated Stage 04 EndorsementService facade.
 * Defaults to LocalSimulatedEndorsementAdapter and can be swapped for a BSrE-BSSN adapter later.
 */
export class EndorsementService implements EndorsementServiceAdapter {
  private readonly adapter: EndorsementServiceAdapter;

  constructor(adapter: EndorsementServiceAdapter = new LocalSimulatedEndorsementAdapter()) {
    this.adapter = adapter;
  }

  issueEndorsement(
    nomination: EndorsementNominationInput,
    pimpinanUser: EndorsementPimpinanInput,
    options?: EndorsementIssueOptions,
  ): EndorsementResult {
    return this.adapter.issueEndorsement(nomination, pimpinanUser, options);
  }
}
