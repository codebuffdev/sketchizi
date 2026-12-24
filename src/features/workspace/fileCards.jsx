// The big cards of the welcome screen for what starts from a file, drawn like those of the blank canvases.
export const FILE_CARDS = Object.freeze({
  docker: {
    tag: "Containers", about: "See the services of a compose file and what they need.",
    art: <><rect x="26" y="26" width="12" height="11" rx="1.5" /><rect x="40" y="26" width="12" height="11" rx="1.5" /><rect x="54" y="26" width="12" height="11" rx="1.5" /><rect x="40" y="13" width="12" height="11" rx="1.5" /><rect x="54" y="13" width="12" height="11" rx="1.5" /><rect x="54" y="1.5" width="12" height="9.5" rx="1.5" /><path d="M10 40h66c6 0 9-3 10-8 4 1 7 4 8 8-3 4-8 5-13 5C76 63 62 73 42 73 22 73 11 61 10 40Z" /><path d="M28 54h.1" strokeWidth="4" /><path d="M2 80c6-4 11-4 16 0s11 4 16 0 11-4 16 0 11 4 16 0 11-4 16 0 11 4 16 0" /></>,
  },
  kubernetes: {
    tag: "Cluster", about: "See how the parts of your manifests or Helm chart connect.",
    art: <><path d="M50 14 72 25l6 24-15 19H37L22 49l6-24Z" /><circle cx="50" cy="42" r="13" /><circle cx="50" cy="42" r="3.5" /><path d="M50 38.5V23M53 40.5l12-9M53.5 43.5l14 4M51.5 45.5l7 13M48.5 45.5l-7 13M46.5 43.5l-14 4M47 40.5l-12-9" /><rect x="0" y="4" width="15" height="13" rx="3" /><rect x="85" y="4" width="15" height="13" rx="3" /><rect x="0" y="66" width="15" height="13" rx="3" /><rect x="85" y="66" width="15" height="13" rx="3" /><path d="m15 14 12 9M85 14l-12 9M15 69l14-10M85 69 71 59" /></>,
  },
  sql: {
    tag: "Database", about: "See your tables, their columns and the keys between them.",
    art: <><rect x="2" y="4" width="38" height="44" rx="4" /><path d="M2 16h38M9 25h12M9 33h18M9 41h14" /><rect x="60" y="30" width="38" height="50" rx="4" /><path d="M60 42h38M67 51h12M67 59h20M67 67h14M67 74h18" /><path d="M31 25h12c10 0 4 34 17 34" fill="none" /><circle cx="31" cy="25" r="2.5" /><path d="m54 54 6 5-6 5" fill="none" /></>,
  },
  terraform: {
    tag: "Cloud", about: "See the networks, servers and storage your code sets up.",
    art: <><path d="M26 44C13 44 6 37 6 28s7-15 16-15C26 5 35 1 45 1c13 0 22 8 24 18 13-1 23 5 23 14 0 7-6 11-14 11Z" /><path d="M50 44v12M50 50H17v8M50 50h33v8" fill="none" /><rect x="5" y="58" width="24" height="22" rx="4" /><rect x="38" y="58" width="24" height="22" rx="4" /><rect x="71" y="58" width="24" height="22" rx="4" /><path d="M11 66h12M11 73h7M44 66h12M44 73h7M77 66h12M77 73h7M36 22l9 5v10l-9-5ZM47 28l9-5v10l-9 5Z" /></>,
  },
  actions: {
    tag: "Pipeline", about: "See which jobs of a workflow run, and in what order.",
    art: <><rect x="0" y="30" width="26" height="24" rx="5" /><rect x="38" y="6" width="26" height="24" rx="5" /><rect x="38" y="54" width="26" height="24" rx="5" /><rect x="74" y="30" width="26" height="24" rx="5" /><path d="M26 42c8 0 4-24 12-24M26 42c8 0 4 24 12 24M64 18c8 0 2 24 10 24M64 66c8 0 2-24 10-24" fill="none" /><path d="m8 42 4 4 7-8M46 18l4 4 7-8M46 66l4 4 7-8M84 37l8 5-8 5Z" /></>,
  },
});
