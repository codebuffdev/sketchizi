/** Preflight stays off until the legacy CSS is gone: its reset would restyle existing screens. */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  corePlugins: { preflight: false },
  theme: { extend: {} },
};
