export type WebGLTier = 'hardware' | 'software-fallback' | 'unavailable';

export interface WebGLProbeResult {
  tier: WebGLTier;
  version: 2 | 1 | 0;
  renderer: string;
  vendor: string;
  recommendedPreset: 'low' | 'medium' | 'high';
  reason?: string;
}

/**
 * Membedakan WebGL akselerasi hardware, software renderer (SwiftShader/ANGLE),
 * dan browser yang benar-benar tanpa dukungan WebGL.
 */
export function probeWebGLTier(): WebGLProbeResult {
  const canvas = document.createElement('canvas');

  const tryCreate = (
    contextId: 'webgl2' | 'webgl' | 'experimental-webgl',
    failIfMajorPerformanceCaveat: boolean
  ): WebGLRenderingContext | WebGL2RenderingContext | null => {
    try {
      return canvas.getContext(contextId, {
        failIfMajorPerformanceCaveat,
        powerPreference: 'high-performance',
      }) as WebGLRenderingContext | WebGL2RenderingContext | null;
    } catch {
      return null;
    }
  };

  const inspectInfo = (gl: WebGLRenderingContext | WebGL2RenderingContext) => {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : 'Unknown GPU';
    const vendor = dbg ? String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL)) : 'Unknown Vendor';
    return { renderer, vendor };
  };

  // 1. Coba hardware WebGL2 lalu WebGL1
  const hw2 = tryCreate('webgl2', true);
  if (hw2) {
    const info = inspectInfo(hw2);
    return { tier: 'hardware', version: 2, ...info, recommendedPreset: 'high' };
  }
  const hw1 = tryCreate('webgl', true);
  if (hw1) {
    const info = inspectInfo(hw1);
    return { tier: 'hardware', version: 1, ...info, recommendedPreset: 'medium' };
  }

  // 2. Coba software fallback (failIfMajorPerformanceCaveat: false)
  const sw2 = tryCreate('webgl2', false);
  if (sw2) {
    const info = inspectInfo(sw2);
    return {
      tier: 'software-fallback',
      version: 2,
      ...info,
      recommendedPreset: 'low',
      reason: 'Akselerasi GPU tidak aktif; berjalan dalam mode software WebGL2 (disarankan Mode Rendah).',
    };
  }
  const sw1 = tryCreate('webgl', false) ?? tryCreate('experimental-webgl', false);
  if (sw1) {
    const info = inspectInfo(sw1);
    return {
      tier: 'software-fallback',
      version: 1,
      ...info,
      recommendedPreset: 'low',
      reason: 'Akselerasi GPU tidak aktif; berjalan dalam mode software WebGL1 (disarankan Mode Rendah).',
    };
  }

  return {
    tier: 'unavailable',
    version: 0,
    renderer: 'None',
    vendor: 'None',
    recommendedPreset: 'low',
    reason: 'Browser atau perangkat tidak menyediakan konteks WebGL.',
  };
}
