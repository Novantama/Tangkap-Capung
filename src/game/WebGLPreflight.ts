export interface WebGLCapability {
  ok: boolean;
  isWebGL2: boolean;
  supportsHalfFloat: boolean;
  maxTextureSize: number;
  isSoftware: boolean;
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
 * Probes WebGL2/WebGL support on a temporary canvas without touching the main
 * `#game-canvas` context. Never throws.
 */
export function checkWebGLSupport(): WebGLCapability {
  try {
    const probe = document.createElement('canvas');
    const attrs: WebGLContextAttributes = {
      alpha: false,
      antialias: false,
      failIfMajorPerformanceCaveat: false,
      stencil: false,
    };

    let gl: WebGL2RenderingContext | WebGLRenderingContext | null = null;
    let isWebGL2 = false;

    try {
      gl = probe.getContext('webgl2', attrs) as WebGL2RenderingContext | null;
      if (gl) isWebGL2 = true;
    } catch {
      gl = null;
    }

    if (!gl) {
      try {
        gl = (probe.getContext('webgl', attrs) ||
          probe.getContext('experimental-webgl', attrs)) as WebGLRenderingContext | null;
      } catch {
        gl = null;
      }
    }

    if (!gl) {
      return {
        ok: false,
        isWebGL2: false,
        supportsHalfFloat: false,
        maxTextureSize: 0,
        isSoftware: false,
        reason:
          'Perangkat atau browser ini belum mengaktifkan akselerasi WebGL. Aktifkan hardware acceleration atau coba browser modern (Chrome, Edge, Firefox, Safari).',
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

    let isSoftware = false;
    try {
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      if (debugInfo) {
        const rendererStr = String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '');
        isSoftware = /swiftshader|llvmpipe|software|mesa offscreen/i.test(rendererStr);
      }
    } catch {
      isSoftware = false;
    }

    // Release temporary probe context cleanly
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
    };
  } catch (err) {
    return {
      ok: false,
      isWebGL2: false,
      supportsHalfFloat: false,
      maxTextureSize: 0,
      isSoftware: false,
      reason: `Gagal memeriksa dukungan WebGL: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
