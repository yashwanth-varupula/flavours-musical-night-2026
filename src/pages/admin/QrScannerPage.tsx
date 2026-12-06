import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Users,
  Search,
  RotateCcw,
} from 'lucide-react';
import { api } from '../../lib/api';
import { extractQrToken } from '../../lib/pdf/qrHelper';
import type { ScanVerificationResponse } from '../../types/database';

export function QrScannerPage() {
  const scannerId = 'flavours-qr-reader';
  const qrRef = useRef<Html5Qrcode | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualToken, setManualToken] = useState('');
  const [currentToken, setCurrentToken] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [result, setResult] = useState<ScanVerificationResponse | null>(null);
  const [admitCount, setAdmitCount] = useState<number>(1);

  const stopCamera = async () => {
    if (qrRef.current) {
      try {
        if (qrRef.current.isScanning) {
          await qrRef.current.stop();
        }
        qrRef.current.clear();
      } catch {
        // Ignore cleanup errors
      }
      qrRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  const inspectToken = async (raw: string) => {
    const token = extractQrToken(raw);
    if (!token) return;

    setCurrentToken(token);
    setVerifying(true);
    try {
      const res = await api.post<ScanVerificationResponse>('/scanner/verify', {
        qr_token: token,
        mode: 'INSPECT',
        admit_count: 1,
      });
      setResult(res);
      setAdmitCount(1);
    } catch (err) {
      setResult({
        status_code: 'INVALID_TICKET',
        color: 'RED',
        headline: 'VERIFICATION ERROR',
        message: (err as Error).message,
      });
    } finally {
      setVerifying(false);
    }
  };

  const handleAdmit = async () => {
    if (!currentToken) return;
    setVerifying(true);
    try {
      const res = await api.post<ScanVerificationResponse>('/scanner/verify', {
        qr_token: currentToken,
        mode: 'ADMIT',
        admit_count: admitCount,
      });
      setResult(res);
    } catch (err) {
      setResult({
        status_code: 'INVALID_TICKET',
        color: 'RED',
        headline: 'ADMISSION ERROR',
        message: (err as Error).message,
      });
    } finally {
      setVerifying(false);
    }
  };

  const startCamera = async () => {
    setCameraError(null);
    try {
      const html5Qr = new Html5Qrcode(scannerId);
      qrRef.current = html5Qr;
      await html5Qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        async (decodedText) => {
          await stopCamera();
          await inspectToken(decodedText);
        },
        () => {
          // Normal frame misses
        }
      );
      setCameraActive(true);
    } catch (err) {
      setCameraError(
        `Unable to open camera (${(err as Error).message}). Grant camera permission or use token input below.`
      );
      setCameraActive(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await inspectToken(manualToken);
  };

  const resetScan = () => {
    setResult(null);
    setCurrentToken('');
    setManualToken('');
    setAdmitCount(1);
  };

  const bannerColors = {
    GREEN: 'border-emerald-500 bg-emerald-950/60 text-emerald-100',
    RED: 'border-rose-500 bg-rose-950/60 text-rose-100',
    ORANGE: 'border-amber-500 bg-amber-950/60 text-amber-100',
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
          Gate Entry Verification
        </p>
        <h1 className="mt-1 font-display text-3xl font-bold text-white">QR Ticket Scanner</h1>
      </div>

      <div className="luxury-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
            Camera Scanner
          </p>
          {cameraActive ? (
            <button
              type="button"
              onClick={stopCamera}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-300"
            >
              <CameraOff className="h-4 w-4" />
              Stop Camera
            </button>
          ) : (
            <button
              type="button"
              onClick={startCamera}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#0A0A0C]"
            >
              <Camera className="h-4 w-4" />
              Open Camera
            </button>
          )}
        </div>

        <div
          id={scannerId}
          className="overflow-hidden rounded-xl border border-neutral-800 bg-[#0A0A0C] min-h-[220px]"
        />

        {cameraError && (
          <p className="rounded-lg border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200">
            {cameraError}
          </p>
        )}

        <form onSubmit={handleManualSubmit} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-3 h-4 w-4 text-neutral-500" />
            <input
              type="text"
              value={manualToken}
              onChange={(e) => setManualToken(e.target.value)}
              placeholder="Paste QR token or ticket URL..."
              className="w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] py-2.5 pl-10 pr-4 font-mono-code text-xs text-white placeholder:text-neutral-500 focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={verifying || !manualToken.trim()}
            className="rounded-lg border border-[#D4AF37]/50 bg-[#141418] px-4 py-2.5 text-xs font-semibold text-[#F0D78C] hover:bg-[#1C1C22] disabled:opacity-50"
          >
            Verify
          </button>
        </form>
      </div>

      {result && (
        <div
          data-testid="scan-result-card"
          className={`rounded-2xl border-2 p-6 space-y-4 ${bannerColors[result.color]}`}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              {result.color === 'GREEN' ? (
                <CheckCircle2 className="h-8 w-8 shrink-0 text-emerald-400" />
              ) : result.color === 'ORANGE' ? (
                <AlertTriangle className="h-8 w-8 shrink-0 text-amber-400" />
              ) : (
                <XCircle className="h-8 w-8 shrink-0 text-rose-400" />
              )}
              <div>
                <h2 className="text-lg sm:text-xl font-bold tracking-wide">{result.headline}</h2>
                <p className="mt-1 text-sm opacity-90">{result.message}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={resetScan}
              className="inline-flex items-center gap-1 rounded-lg bg-black/40 px-3 py-1.5 text-xs font-medium"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Next
            </button>
          </div>

          {(result.ticket_number || result.customer_name) && (
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-black/35 p-4 text-xs">
              <div>
                <span className="opacity-70">Ticket ID</span>
                <p className="font-mono-code font-bold text-sm">{result.ticket_number ?? '—'}</p>
              </div>
              <div>
                <span className="opacity-70">Booking Ref</span>
                <p className="font-mono-code font-bold text-sm">
                  {result.booking_reference ?? '—'}
                </p>
              </div>
              <div>
                <span className="opacity-70">Guest Name</span>
                <p className="font-semibold text-sm">{result.customer_name ?? '—'}</p>
              </div>
              <div>
                <span className="opacity-70">Group Check-In</span>
                <p className="font-semibold text-sm">
                  {result.admitted_total ?? 0} / {result.paid_quantity ?? 1} Admitted
                </p>
              </div>
            </div>
          )}

          {result.status_code === 'VALID_READY' && (result.remaining_guests ?? 0) > 0 && (
            <div className="rounded-xl bg-black/40 p-4 space-y-3 border border-emerald-400/30">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <Users className="h-4 w-4 text-emerald-400" />
                  Guests Entering Now (Max {result.remaining_guests}):
                </label>
                <div className="flex items-center gap-2">
                  {Array.from({ length: Math.min(result.remaining_guests ?? 1, 6) }).map(
                    (_, idx) => {
                      const n = idx + 1;
                      return (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setAdmitCount(n)}
                          className={`h-9 w-9 rounded-lg font-bold text-sm ${
                            admitCount === n
                              ? 'bg-emerald-400 text-black'
                              : 'bg-black/50 text-white border border-emerald-500/40'
                          }`}
                        >
                          {n}
                        </button>
                      );
                    }
                  )}
                  {(result.remaining_guests ?? 0) > 6 && (
                    <input
                      type="number"
                      min={1}
                      max={result.remaining_guests}
                      value={admitCount}
                      onChange={(e) =>
                        setAdmitCount(
                          Math.max(1, Math.min(result.remaining_guests ?? 1, Number(e.target.value) || 1))
                        )
                      }
                      className="h-9 w-16 rounded-lg bg-black/50 border border-emerald-500/40 text-center text-sm"
                    />
                  )}
                </div>
              </div>

              <button
                type="button"
                disabled={verifying}
                onClick={handleAdmit}
                className="w-full rounded-xl bg-emerald-400 py-3.5 text-sm font-bold uppercase tracking-wider text-black hover:bg-emerald-300 disabled:opacity-50"
              >
                {verifying
                  ? 'Confirming Entry...'
                  : `Approve & Admit ${admitCount} Guest${admitCount > 1 ? 's' : ''}`}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
