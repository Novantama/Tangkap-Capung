/**
 * Safe DOM lookup helpers untuk menggantikan `document.getElementById(...)!` di src/main.ts
 * agar perubahan kecil di index.html tidak memicu silent crash saat boot.
 */
export function getRequiredEl<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`[TangkapCapung] Elemen DOM wajib #${id} tidak ditemukan di index.html.`);
  }
  return el as T;
}

export function getOptionalEl<T extends HTMLElement = HTMLElement>(id: string): T | null {
  const el = document.getElementById(id);
  if (!el && import.meta.env.DEV) {
    console.warn(`[TangkapCapung] Elemen DOM opsional #${id} tidak ditemukan.`);
  }
  return el as T | null;
}

export function installGlobalErrorBoundary(onFatalError?: (message: string) => void): void {
  const report = (err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[TangkapCapung] Unhandled runtime error:', err);
    onFatalError?.(msg);
  };

  window.addEventListener('error', (event) => {
    report(event.error ?? event.message);
  });

  window.addEventListener('unhandledrejection', (event) => {
    report(event.reason);
  });
}
