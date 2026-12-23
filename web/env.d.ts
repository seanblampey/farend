/// <reference types="vite/client" />
declare const __DEMO_ONLY__: boolean;
declare module '*.module.css' {
  const classes: Record<string, string>;
  export default classes;
}
declare module '@fontsource-variable/mona-sans/*';
