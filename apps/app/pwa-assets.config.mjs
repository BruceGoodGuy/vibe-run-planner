import { defineConfig } from '@vite-pwa/assets-generator/config';

const cobaltBackground = { fit: 'contain', background: '#0038FF' };

export default defineConfig({
  images: ['public/pwa/run-planner.svg'],
  headLinkOptions: { basePath: '/pwa/' },
  preset: {
    transparent: { sizes: [192, 512] },
    maskable: { sizes: [192, 512], padding: 0, resizeOptions: cobaltBackground },
    apple: { sizes: [180], padding: 0, resizeOptions: cobaltBackground },
    appleSplashScreens: {
      sizes: [{ width: 1290, height: 2796, scaleFactor: 3 }],
      padding: 0.58,
      resizeOptions: { fit: 'contain', background: '#F6F8FB' },
    },
  },
});
