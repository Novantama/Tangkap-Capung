export interface WebGLCapability {
  ok: boolean;
  isWebGL2: boolean;
  supportsHalfFloat: boolean;
  maxTextureSize: number;
  isSoftware: boolean;
  hasPerformanceCaveat: boolean;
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

function tryAcquireContext(
  probe: HTMLCanvasElement,
  failIfMajorPerformanceCaveat: boolean,
): { gl: WebGL2RenderingContext | WebGLRenderingContext | null; isWebGL2: boolean } {
  const attrs: WebGLContextAttributes = {
    alpha: false,
    antialias: false,
    failIfMajorPerformanceCaveat,
    stencil: false,
  };

  try {
    const gl2 = probe.getContext('webgl2', attrs) as WebGL2RenderingContext | null;
    if (gl2) return { gl: gl2, isWebGL2: true };
  } catch {
    // Fall through to WebGL1
  }

  try {
    const gl1 = (probe.getContext('webgl', attrs) ||
      probe.getContext('experimental-webgl', attrs)) as WebGLRenderingContext | null;
    if (gl1) return { gl: gl1, isWebGL2: false };
  } catch {
    // No context available
  }

  return { gl: null, isWebGL2: false };
}

/**
 * Probes WebGL2/WebGL support on a temporary canvas without touching `#game-canvas`.
 * Never blocks software WebGL when it can still run; flags `hasPerformanceCaveat`
 * so the UI can offer "Aktifkan Mode Rendah" / "Tetap Coba (Mode Rendah)".
 */
export function checkWebGLSupport(): WebGLCapability {
  try {
    const probe = document.createElement('canvas');

    // Stage 1: Check hardware-accelerated / non-caveat context
    let { gl, isWebGL2 } = tryAcquireContext(probe, true);
    let hasPerformanceCaveat = false;

    // Stage 2: If Stage 1 failed, retry allowing software/caveat WebGL
    if (!gl) {
      hasPerformanceCaveat = true;
      const retryProbe = document.createElement('canvas');
      const fallback = tryAcquireContext(retryProbe, false);
      gl = fallback.gl;
      isWebGL2 = fallback.isWebGL2;
    }

    if (!gl) {
      return {
        ok: false,
        isWebGL2: false,
        supportsHalfFloat: false,
        maxTextureSize: 0,
        isSoftware: false,
        hasPerformanceCaveat: true,
        reason:
          'Perangkat atau browser ini belum mengaktifkan akselerasi WebGL. Aktifkan hardware acceleration, gunakan browser modern, atau coba tombol "Tetap Coba (Mode Rendah)".',
      };
    }

    let supportsHalfFloat = false;
    try {
      if (isWebGL2) {
        supportsHalfFloat = Boolean(
          gl.getExtension('EXT_color_buffer_float') ||
            gl.getExtension('EXT_color_buffer_half_float'),
        );
      } else {
        supportsHalfFloat = Boolean(gl.getExtension('OES_texture_half_float'));
      }
    } catch {
      supportsHalfFloat = false;
    }

    let maxTextureSize = 2048;
    try {
      const val = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      if (typeof val === 'number' && val > 0) maxTextureSize = val;
    } catch {
      // Keep default
    }

    let isSoftware = hasPerformanceCaveat;
    try {
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      if (debugInfo) {
        const rendererStr = String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '');
        if (/swiftshader|llvmpipe|software|mesa offscreen/i.test(rendererStr)) {
          isSoftware = true;
        }
      }
    } catch {
      // Keep prior value
    }

    try {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      // Ignore
    }

    return {
      ok: true,
      isWebGL2,
      supportsHalfFloat,
      maxTextureSize,
      isSoftware,
      hasPerformanceCaveat: hasPerformanceCaveat || isSoftware,
      caveatMessage:
        hasPerformanceCaveat || isSoftware
          ? 'WebGL berjalan dalam mode software/performa rendah. Disarankan memakai Mode Rendah agar lebih lancar.'
          : undefined,
    };
  } catch (err) {
    return {
      ok: false,
      isWebGL2: false,
      supportsHalfFloat: false,
      maxTextureSize: 0,
      isSoftware: false,
      hasPerformanceCaveat: true,
      reason: `Gagal memeriksa dukungan WebGL: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
