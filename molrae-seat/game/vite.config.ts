import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

/**
 * Phaser 커스텀 빌드(몰래퇴근 T-155 방식 복사). 프로덕션 빌드에서만 `phaser`를 phaser-custom/phaser-custom.js로 바꾸고
 * Phaser 소스의 빌드 플래그 `typeof X`를 공식 dist 빌드와 같은 값으로 치환한다. 개발 서버·타입체크는 원래 패키지 그대로.
 */
const PHASER_FLAGS: Record<string, boolean> = {
  CANVAS_RENDERER: true, WEBGL_RENDERER: true, WEBGL_DEBUG: false, EXPERIMENTAL: false,
  PLUGIN_3D: false, PLUGIN_CAMERA3D: false, PLUGIN_FBINSTANT: false, FEATURE_SOUND: true,
};
function phaserCustomBuild(): Plugin {
  const entry = fileURLToPath(new URL('./phaser-custom/phaser-custom.js', import.meta.url));
  const flagRe = new RegExp(`typeof (${Object.keys(PHASER_FLAGS).join('|')})\\b`, 'g');
  return {
    name: 'seat-phaser-custom-build',
    apply: 'build',
    enforce: 'pre',
    resolveId(source) { return source === 'phaser' ? entry : null; },
    transform(code, id) {
      if (!id.replace(/\\/g, '/').includes('/node_modules/phaser/src/')) return null;
      return { code: code.replace(flagRe, (_m, k: string) => String(PHASER_FLAGS[k])), map: null };
    },
  };
}

// 앱인토스 WebView는 상대 경로 서빙 → base './'
export default defineConfig({
  base: './',
  plugins: [phaserCustomBuild()],
  build: {
    outDir: 'dist',
    target: 'es2020',
    minify: 'terser',
    terserOptions: { ecma: 2020, module: true, compress: { passes: 3 }, format: { comments: false } },
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1600,
    rollupOptions: { output: { manualChunks: { phaser: ['phaser'] } } },
  },
  // design/proto-data.json(기획 소유)을 직접 import하므로 개발 서버가 game/ 한 단계 위를 읽게 허용
  server: { port: 5174, fs: { allow: [fileURLToPath(new URL('..', import.meta.url))] } },
});
