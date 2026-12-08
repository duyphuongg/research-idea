import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'POD Radar cho Etsy',
    description: 'Số liệu POD Trend Radar ngay trên trang Etsy',
    permissions: ['storage'],
    host_permissions: [
      'https://www.etsy.com/*',
      'https://i.etsystatic.com/*',
      'https://*.sslip.io/*',
      'http://localhost:8020/*',
      'http://localhost:3737/*',
    ],
  },
});
