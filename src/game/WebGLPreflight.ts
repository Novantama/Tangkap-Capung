import { probeWebGLTier, type WebGLTier } from './kit/webglFallback';

export interface WebGLCapability {
  ok: boolean;
  tier: WebGLTier;
  isWebGL2: boolean;
  supportsHalfFloat: boolean;
  maxTextureSize: number;
  isSoftware: boolean;
  hasPerformanceCaveat: boolean;
  rendererName: string;
  vendorName: string;
  recommendedPreset: 'low' | 'medium' | 'high';
  caveatMessage?: string;
  reason?: string;
}

/**
 * Resolves a relative asset path safely against Vite's `import.meta.env.BASE_URL`
 * so paths work identically on `/` and nested sub-paths like `/Tangkap-Capung/`.
 */
export function assetUrl(relPath: string): string {
  const base = import.meta.env.BASE_URL || './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const cleanRel = relPath.replace(/^\.?\//, '');
  return `${normalizedBase}${cleanRel}`;
}

/**
 * Probes WebGL tier (`hardware`, `software-fallback`, `unavailable`) via the
 * drop-in kit's `probeWebGLTier()`. Never blocks software WebGL when it can still run.
 */
export function checkWebGLSupport(): WebGLCapability {
  try {
    const probe = probeWebGLTier();
    if (probe.tier === 'unavailable') {
      return {
        ok: false,
        tier: 'unavailable',
        isWebGL2: false,
        supportsHalfFloat: false,
        maxTextureSize: 0,
        isSoftware: false,
        hasPerformanceCaveat: true,
        rendererName: probe.renderer,
        vendorName: probe.vendor,
        recommendedPreset: 'low',
        reason:
          probe.reason ??
          'Browser atau perangkat tidak menyediakan konteks WebGL. Coba tombol "Tetap Coba (Mode Rendah)".',
      };
    }

    const isSwRenderer = /swiftshader|llvmpipe|software|mesa offscreen/i.test(probe.renderer);
    const isSoftware = probe.tier === 'software-fallback' || isSwRenderer;
    const isWebGL2 = probe.version === 2;

    // Inspect half-float support on a tiny ephemeral probe canvas
    let supportsHalfFloat = isWebGL2;
    let maxTextureSize = 2048;
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext(isWebGL2 ? 'webgl2' : 'webgl', {
        failIfMajorPerformanceCaveat: false,
      }) as WebGL2RenderingContext | WebGLRenderingContext | null;
      if (gl) {
        supportsHalfFloat = isWebGL2
          ? Boolean(
              gl.getExtension('EXT_color_buffer_float') ||
                gl.getExtension('EXT_color_buffer_half_float'),
            )
          : Boolean(gl.getExtension('OES_texture_half_float'));
        const val = gl.getParameter(gl.MAX_TEXTURE_SIZE);
        if (typeof val === 'number' && val > 0) maxTextureSize = val;
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
    } catch {
      // Keep defaults
    }

    return {
      ok: true,
      tier: probe.tier,
      isWebGL2,
      supportsHalfFloat,
      maxTextureSize,
      isSoftware,
      hasPerformanceCaveat: isSoftware,
      rendererName: probe.renderer,
      vendorName: probe.vendor,
      recommendedPreset: isSoftware ? 'low' : probe.recommendedPreset,
      caveatMessage: isSoftware
        ? probe.reason ??
          'WebGL berjalan dalam mode software/performa rendah. Disarankan memakai Mode Rendah agar lebih lancar.'
        : undefined,
    };
  } catch (err) {
    return {
      ok: false,
      tier: 'unavailable',
      isWebGL2: false,
      supportsHalfFloat: false,
      maxTextureSize: 0,
      isSoftware: false,
      hasPerformanceCaveat: true,
      rendererName: 'Unknown',
      vendorName: 'Unknown',
      recommendedPreset: 'low',
      reason: `Gagal memeriksa dukungan WebGL: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
