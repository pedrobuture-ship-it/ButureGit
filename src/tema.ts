import { createDarkTheme, createLightTheme, type BrandVariants, type Theme } from '@fluentui/react-components';

// Rampa construída em torno do azul do Windows (#0078D4).
const azul: BrandVariants = {
  10: '#001526', 20: '#00213b', 30: '#002e52', 40: '#003b69', 50: '#004880', 60: '#005a9e',
  70: '#006cbe', 80: '#0078d4', 90: '#1a86d9', 100: '#2b94de', 110: '#47a3e4', 120: '#62b1e9',
  130: '#80c0ee', 140: '#a0d0f3', 150: '#c3e1f8', 160: '#e6f2fc',
};

const fonte = "'Segoe UI Variable Text', 'Segoe UI', Selawik, system-ui, sans-serif";

export const claro: Theme = { ...createLightTheme(azul), fontFamilyBase: fonte };

export const escuro: Theme = {
  ...createDarkTheme(azul),
  fontFamilyBase: fonte,
  // No escuro, o texto azul precisa ser mais claro para ter contraste.
  colorBrandForeground1: azul[110],
  colorBrandForeground2: azul[120],
};
