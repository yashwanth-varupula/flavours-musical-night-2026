import { AlertTriangle } from 'lucide-react';
import { useEvent } from '../context/EventContext';
import { API_BASE_URL, API_CONFIG_ERROR } from '../lib/api';

export function ConfigNoticeBanner() {
  const { loading, isLiveBackend } = useEvent();

  // In production, show a clear error ONLY when VITE_API_URL is misconfigured/missing.
  // Never display the large orange dev diagnostic banner to production customers.
  if (API_CONFIG_ERROR) {
    return (
      <div
        role="alert"
        className="border-b border-rose-500/40 bg-rose-950/80 px-4 py-3 text-rose-100"
      >
        <div className="mx-auto flex max-w-7xl items-start gap-3 text-xs sm:text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <div>
            <span className="font-semibold text-rose-200">Configuration Error:</span>{' '}
            {API_CONFIG_ERROR}
          </div>
        </div>
      </div>
    );
  }

  if (!import.meta.env.DEV || loading || isLiveBackend) {
    return null;
  }

  return (
    <div className="border-b border-amber-500/40 bg-amber-950/60 px-4 py-3 text-amber-100">
      <div className="mx-auto flex max-w-7xl items-start gap-3 text-xs sm:text-sm">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
        <div>
          <span className="font-semibold text-amber-300">Backend API Offline (Dev):</span> Unable to
          connect to{' '}
          <code className="rounded bg-black/50 px-1.5 py-0.5 font-mono-code text-amber-200">
            {API_BASE_URL}
          </code>
          . Start the Express + MongoDB backend server or set{' '}
          <code className="rounded bg-black/50 px-1.5 py-0.5 font-mono-code text-amber-200">
            VITE_API_URL
          </code>{' '}
          in <code className="rounded bg-black/50 px-1.5 py-0.5 font-mono-code">.env</code>.
        </div>
      </div>
    </div>
  );
}
