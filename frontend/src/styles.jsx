import { createGlobalStyle } from 'styled-components';
import background from './assets/hero.png';

export const darkTheme = {
  colorScheme: 'dark',
  colors: {
    background: '#0d0d0d',
    surface: '#1a1a1a',
    surface2: '#161616',
    primary: '#a367e5',
    primaryForeground: '#fff',
    muted: '#6b6375',
    subtle: '#9aa0a6',
    border: '#2a2a2a',
    input: '#2a2a2a',
    ring: '#a367e5',
  },
};

const GlobalStyle = createGlobalStyle({
  html: {
    '--background': '0d0d0d',
    '--foreground': 'f5f0eb',
    '--muted': '6b6375',
    '--accent': 'a367e5',
    '--card': '1e1e1e',
    '--border': '2a2a2a',
    '--radius': '12px',
    fontFamily: {
      base: '"Inter", "Segoe UI", system-ui, -apple-system, sans-serif',
      heading: '"Inter", "Segoe UI", system-ui, -apple-system, sans-serif',
    },
    lineHeight: '1.6',
  },
  
  body: {
    background: 'var(--background)',
    color: 'var(--foreground)',
    fontFamily: 'var(--fontFamily.base)',
    lineHeight: 'var(--lineHeight)',
  },
  
  '#root': {
    maxWidth: '1440px',
    margin: '0 auto',
    padding: '0 24px',
  },
  
  'a': {
    color: 'var(--accent)',
    textDecoration: 'none',
    transition: 'color 0.2s',
    
    '&:hover': {
      color: '#c084fc',
    },
  },
  
  button: {
    fontWeight: '500',
    borderRadius: 'var(--radius)',
    transition: 'all 0.2s ease',
    outline: 'none',
    
    '&:focus': {
      outline: '2px solid var(--accent)',
      outlineOffset: '2px',
    },
    
    '&:disabled': {
      opacity: '0.5',
      cursor: 'not-allowed',
    },
  },
  
  input: {
    borderRadius: 'var(--radius)',
    border: '1px solid var(--border)',
    background: 'var(--input)',
    color: 'var(--foreground)',
    padding: '10px 14px',
    fontSize: '15px',
    transition: 'border-color 0.2s',
    
    '&:focus': {
      borderColor: 'var(--accent)',
      boxShadow: '0 0 0 3px var(--ring)',
    },
  },
  
  'select': {
    borderRadius: 'var(--radius)',
    border: '1px solid var(--border)',
    background: 'var(--input)',
    color: 'var(--foreground)',
    padding: '10px 14px',
    fontSize: '15px',
    appearance: 'none',
    backgroundImage: 'url("data:image/svg+xml;charset=US-ASCII,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20viewBox=%220%200%22%20width=%2224%22%20height=%2224%22%3E%3Cpath%20fill=%22none%22%20stroke=%22currentColor%22%20stroke-width=%222%22%20d=%22M6%209l6%206 6-6%22/%3E%3C/svg%3E")',
    backgroundRepeat: 'no-repeat',
    backgroundPosition: 'right 12px center',
    caretColor: 'var(--foreground)',
  },
  
  'svg *': {
    transition: 'color 0.2s ease',
  },
  
  '.skip-link': {
    position: 'absolute',
    left: '-9999px',
    top: 'auto',
    width: '1px',
    height: '1px',
    overflow: 'hidden',
    
    '&:focus': {
      left: '0',
      top: '0',
      width: 'auto',
      height: 'auto',
      padding: '8px',
      background: 'var(--accent)',
      color: '#fff',
    },
  },
  
  '.animate-spin': {
    animation: 'spin 1s linear infinite',
  },
  
  '@keyframes spin': {
    from: {
      transform: 'rotate(0deg)',
    },
    to: {
      transform: 'rotate(360deg)',
    },
  },
});

export default GlobalStyle;
