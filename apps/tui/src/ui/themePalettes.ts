/**
 * Color palettes from opencode (https://github.com/anomalyco/opencode, packages/tui/src/theme/assets),
 * MIT License, Copyright (c) opencode. Each mode lists its colors in `PALETTE_TOKENS` order.
 */
export const PALETTE_TOKENS = [
  "background",
  "panel",
  "element",
  "text",
  "muted",
  "accent",
  "secondary",
  "highlight",
  "danger",
  "warning",
  "success",
  "info",
  "border",
  "borderSubtle",
  "selectedText",
  "diffAdded",
  "diffRemoved",
  "diffAddedBackground",
  "diffRemovedBackground",
  "markdownHeading",
  "markdownLink",
  "markdownCode",
  "markdownQuote",
  "markdownEmphasis",
  "markdownStrong",
  "markdownListItem",
  "syntaxCommand",
  "syntaxFlag",
  "syntaxNumber",
  "syntaxOperator",
  "syntaxString",
  "syntaxVariable",
  "syntaxComment",
  "syntaxType",
] as const;

// The colors of Hermes Agent's terminal app (https://github.com/NousResearch/hermes-agent), MIT.
const HERMES = {
  dark: "#101014 #1a1a2e #24243d #fff8dc #cc9b1f #ffbf00 #cd7f32 #ffd700 #ef5350 #ffa726 #4caf50 #4dabf7 #cd7f32 #333355 #101014 #4caf50 #ef5350 #16281f #2e1a22 #ffd700 #4dabf7 #ffbf00 #cc9b1f #daa520 #ffd700 #cd7f32 #ffd700 #cd7f32 #fff8dc #cd7f32 #ffbf00 #fff8dc #cc9b1f #daa520",
  light:
    "#ffffff #f5f5f5 #efe8dc #3d2f13 #946c08 #956e00 #a56628 #867000 #c14240 #956115 #367e39 #377bb3 #a56628 #e0d1bf #ffffff #1b5e20 #b71c1c #c8f0c8 #f0c8c8 #867000 #377bb3 #956e00 #946c08 #8e6b13 #867000 #a56628 #867000 #a56628 #3d2f13 #a56628 #956e00 #3d2f13 #946c08 #8e6b13",
};

/** Attenna's own colors, a quiet orange, which it wears whatever theme Anacode has. */
export const ATTENNA = {
  dark: "#141312 #1d1b19 #2b2825 #f0eee6 #a39d92 #d97757 #e39a7b #f0b594 #f0736a #e5b567 #8fbf8a #8ab4c8 #524c45 #332f2b #141312 #8fbf8a #f0736a #1b2a1d #38201d #f5f3ec #e39a7b #f0eee6 #a39d92 #e39a7b #ffffff #d97757 #d97757 #e5b567 #e5b567 #e39a7b #8fbf8a #f0eee6 #a39d92 #e39a7b",
  light:
    "#ffffff #faf8f4 #f0ece4 #1f1d1a #6d675d #b8512f #a0593a #9a4a22 #b93a32 #96620a #2f7a4b #2f6f8c #cfc8bb #e6e0d6 #ffffff #2f7a4b #b93a32 #d8efdd #f8dcd9 #1f1d1a #a0593a #1f1d1a #6d675d #a0593a #1f1d1a #b8512f #b8512f #96620a #96620a #a0593a #2f7a4b #1f1d1a #6d675d #a0593a",
} as const;

/** The colors of the light that moves behind Attenna, for a dark and a light terminal. */
export const ATTENNA_LIGHT = {
  dark: ["#22d3ee", "#3b82ff", "#8b5cff", "#ff3d9a", "#ff8a3c"],
  light: ["#06a6c8", "#2563eb", "#7c3aed", "#db2777", "#ea6a12"],
} as const;

export const PALETTES = {
  hermes: HERMES,
  // Hermes over whatever the terminal shows behind its text. The raised surfaces stay solid.
  transparent: {
    dark: HERMES.dark.replace(" ", "00 "),
    light: HERMES.light.replace(" ", "00 "),
  },
  opencode: {
    dark: "#0a0a0a #141414 #1e1e1e #eeeeee #808080 #fab283 #5c9cf5 #9d7cd8 #e06c75 #f5a742 #7fd88f #56b6c2 #484848 #3c3c3c #0a0a0a #4fd6be #c53b53 #20303b #37222c #9d7cd8 #fab283 #7fd88f #e5c07b #e5c07b #f5a742 #fab283 #fab283 #9d7cd8 #f5a742 #56b6c2 #7fd88f #e06c75 #808080 #e5c07b",
    light:
      "#ffffff #fafafa #f5f5f5 #1a1a1a #8a8a8a #3b7dd8 #7b5bb6 #d68c27 #d1383d #d68c27 #3d9a57 #318795 #b8b8b8 #d4d4d4 #ffffff #1e725c #c53b53 #d5e5d5 #f7d8db #d68c27 #3b7dd8 #3d9a57 #b0851f #b0851f #d68c27 #3b7dd8 #3b7dd8 #d68c27 #d68c27 #318795 #3d9a57 #d1383d #8a8a8a #b0851f",
  },
  aura: {
    dark: "#0f0f0f #15141b #15141b #edecee #6d6d6d #a277ff #f694ff #a277ff #ff6767 #ffca85 #61ffca #a277ff #2d2d2d #2d2d2d #0f0f0f #61ffca #ff6767 #354933 #3f191a #a277ff #f694ff #61ffca #6d6d6d #ffca85 #a277ff #a277ff #a277ff #f694ff #9dff65 #f694ff #61ffca #a277ff #6d6d6d #a277ff",
    light:
      "#0f0f0f #15141b #15141b #edecee #6d6d6d #a277ff #f694ff #a277ff #ff6767 #ffca85 #61ffca #a277ff #2d2d2d #2d2d2d #0f0f0f #61ffca #ff6767 #354933 #3f191a #a277ff #f694ff #61ffca #6d6d6d #ffca85 #a277ff #a277ff #a277ff #f694ff #9dff65 #f694ff #61ffca #a277ff #6d6d6d #a277ff",
  },
  ayu: {
    dark: "#0b0e14 #0f131a #0d1017 #bfbdb6 #565b66 #59c2ff #d2a6ff #e6b450 #d95757 #e6b673 #7fd962 #39bae6 #6c7380 #11151c #0b0e14 #7fd962 #f26d78 #20303b #37222c #d2a6ff #59c2ff #aad94c #e6b673 #e6b673 #ffb454 #59c2ff #ffb454 #ff8f40 #d2a6ff #f29668 #aad94c #59c2ff #acb6bf #e6b673",
    light:
      "#0b0e14 #0f131a #0d1017 #bfbdb6 #565b66 #59c2ff #d2a6ff #e6b450 #d95757 #e6b673 #7fd962 #39bae6 #6c7380 #11151c #0b0e14 #7fd962 #f26d78 #20303b #37222c #d2a6ff #59c2ff #aad94c #e6b673 #e6b673 #ffb454 #59c2ff #ffb454 #ff8f40 #d2a6ff #f29668 #aad94c #59c2ff #acb6bf #e6b673",
  },
  carbonfox: {
    dark: "#161616 #1a1a1a #1e1e1e #f2f4f8 #7d848f #33b1ff #78a9ff #ff7eb6 #ee5396 #f1c21b #25be6a #78a9ff #303030 #262626 #161616 #50fa7b #ff6b6b #0f2418 #2a1216 #8cb6ff #78a9ff #25be6a #7d848f #be95ff #ffffff #33b1ff #8cb6ff #be95ff #3ddbd9 #a9afbc #25be6a #dfdfe0 #7d848f #08bdba",
    light:
      "#ffffff #f4f4f4 #f4f4f4 #161616 #6f6f6f #0043ce #0043ce #9f1853 #9f1853 #007d79 #198038 #0043ce #dcdcdc #e8e8e8 #ffffff #198038 #9f1853 #defbe6 #fff1f1 #0043ce #0043ce #198038 #6f6f6f #6929c4 #000000 #0072c3 #0043ce #6929c4 #007d79 #525252 #198038 #161616 #6f6f6f #007d79",
  },
  "catppuccin-frappe": {
    dark: "#303446 #292c3c #232634 #c6d0f5 #949cb8 #8da4e2 #ca9ee6 #f4b8e4 #e78284 #e5c890 #a6d189 #81c8be #414559 #626880 #303446 #a6d189 #e78284 #29342b #3a2a31 #ca9ee6 #8da4e2 #a6d189 #e5c890 #e5c890 #ef9f76 #8da4e2 #8da4e2 #ca9ee6 #ef9f76 #99d1db #a6d189 #e78284 #949cb8 #e5c890",
    light:
      "#303446 #292c3c #232634 #c6d0f5 #949cb8 #8da4e2 #ca9ee6 #f4b8e4 #e78284 #e5c890 #a6d189 #81c8be #414559 #626880 #303446 #a6d189 #e78284 #29342b #3a2a31 #ca9ee6 #8da4e2 #a6d189 #e5c890 #e5c890 #ef9f76 #8da4e2 #8da4e2 #ca9ee6 #ef9f76 #99d1db #a6d189 #e78284 #949cb8 #e5c890",
  },
  "catppuccin-macchiato": {
    dark: "#24273a #1e2030 #181926 #cad3f5 #939ab7 #8aadf4 #c6a0f6 #f5bde6 #ed8796 #eed49f #a6da95 #8bd5ca #363a4f #5b6078 #24273a #a6da95 #ed8796 #29342b #3a2a31 #c6a0f6 #8aadf4 #a6da95 #eed49f #eed49f #f5a97f #8aadf4 #8aadf4 #c6a0f6 #f5a97f #91d7e3 #a6da95 #ed8796 #939ab7 #eed49f",
    light:
      "#24273a #1e2030 #181926 #cad3f5 #939ab7 #8aadf4 #c6a0f6 #f5bde6 #ed8796 #eed49f #a6da95 #8bd5ca #363a4f #5b6078 #24273a #a6da95 #ed8796 #29342b #3a2a31 #c6a0f6 #8aadf4 #a6da95 #eed49f #eed49f #f5a97f #8aadf4 #8aadf4 #c6a0f6 #f5a97f #91d7e3 #a6da95 #ed8796 #939ab7 #eed49f",
  },
  catppuccin: {
    dark: "#1e1e2e #181825 #11111b #cdd6f4 #9399b2 #89b4fa #cba6f7 #f5c2e7 #f38ba8 #f9e2af #a6e3a1 #94e2d5 #313244 #585b70 #1e1e2e #a6e3a1 #f38ba8 #24312b #3c2a32 #cba6f7 #89b4fa #a6e3a1 #f9e2af #f9e2af #fab387 #89b4fa #89b4fa #cba6f7 #fab387 #89dceb #a6e3a1 #f38ba8 #9399b2 #f9e2af",
    light:
      "#eff1f5 #e6e9ef #dce0e8 #4c4f69 #7c7f93 #1e66f5 #8839ef #ea76cb #d20f39 #df8e1d #40a02b #179299 #ccd0da #acb0be #eff1f5 #40a02b #d20f39 #d6f0d9 #f6dfe2 #8839ef #1e66f5 #40a02b #df8e1d #df8e1d #fe640b #1e66f5 #1e66f5 #8839ef #fe640b #04a5e5 #40a02b #d20f39 #7c7f93 #df8e1d",
  },
  cobalt2: {
    dark: "#193549 #122738 #1f4662 #ffffff #adb7c9 #0088ff #9a5feb #2affdf #ff0088 #ffc600 #9eff80 #ff9d00 #1f4662 #0e1e2e #193549 #9eff80 #ff0088 #1a3a2a #3a1a2a #ffc600 #0088ff #9eff80 #adb7c9 #ff9d00 #ff628c #0088ff #ffc600 #ff9d00 #ff628c #ff9d00 #9eff80 #ffffff #0088ff #2affdf",
    light:
      "#ffffff #f5f7fa #e8ecf1 #193549 #5c6b7d #0066cc #7c4dff #00acc1 #e91e63 #ff9800 #4caf50 #ff5722 #d3dae3 #e8ecf1 #ffffff #4caf50 #e91e63 #e8f5e9 #ffebee #ff9800 #0066cc #4caf50 #5c6b7d #ff5722 #e91e63 #0066cc #ff9800 #ff5722 #e91e63 #ff5722 #4caf50 #193549 #5c6b7d #00acc1",
  },
  cursor: {
    dark: "#181818 #141414 #262626 #e4e4e4 #e4e4e45e #88c0d0 #81a1c1 #88c0d0 #e34671 #f1b467 #3fa266 #81a1c1 #e4e4e413 #0f0f0f #181818 #3fa266 #e34671 #3fa26633 #b8004933 #aaa0fa #82d2ce #e394dc #e4e4e45e #82d2ce #f8c762 #e4e4e4 #efb080 #82d2ce #f8c762 #e4e4e4 #e394dc #e4e4e4 #e4e4e45e #efb080",
    light:
      "#fcfcfc #f3f3f3 #ededed #141414 #141414ad #6f9ba6 #3c7cab #6f9ba6 #cf2d56 #db704b #1f8a65 #3c7cab #14141413 #e0e0e0 #0a0a0a #1f8a65 #cf2d56 #1f8a651f #cf2d5614 #206595 #206595 #1f8a65 #141414ad #141414 #141414 #141414 #db704b #b3003f #b8448b #141414 #9e94d5 #141414 #141414ad #206595",
  },
  dracula: {
    dark: "#282a36 #21222c #44475a #f8f8f2 #6272a4 #bd93f9 #ff79c6 #8be9fd #ff5555 #f1fa8c #50fa7b #ffb86c #44475a #191a21 #282a36 #50fa7b #ff5555 #1a3a1a #3a1a1a #bd93f9 #8be9fd #50fa7b #6272a4 #f1fa8c #ffb86c #bd93f9 #50fa7b #ff79c6 #bd93f9 #ff79c6 #f1fa8c #f8f8f2 #6272a4 #8be9fd",
    light:
      "#f8f8f2 #e8e8e2 #d8d8d2 #282a36 #6272a4 #bd93f9 #ff79c6 #8be9fd #ff5555 #f1fa8c #50fa7b #ffb86c #c8c8c2 #e0e0e0 #0a0a0a #50fa7b #ff5555 #e0ffe0 #ffe0e0 #bd93f9 #8be9fd #50fa7b #6272a4 #f1fa8c #ffb86c #bd93f9 #50fa7b #ff79c6 #bd93f9 #ff79c6 #f1fa8c #282a36 #6272a4 #8be9fd",
  },
  everforest: {
    dark: "#2d353b #333c43 #343f44 #d3c6aa #7a8478 #a7c080 #7fbbb3 #d699b6 #e67e80 #e69875 #a7c080 #83c092 #859289 #7a8478 #2d353b #4fd6be #c53b53 #20303b #37222c #d699b6 #a7c080 #a7c080 #dbbc7f #dbbc7f #e69875 #a7c080 #a7c080 #d699b6 #e69875 #83c092 #a7c080 #e67e80 #7a8478 #dbbc7f",
    light:
      "#fdf6e3 #efebd4 #f4f0d9 #5c6a72 #a6b0a0 #8da101 #3a94c5 #df69ba #f85552 #f57d26 #8da101 #35a77c #939f91 #a6b0a0 #0a0a0a #1e725c #c53b53 #d5e5d5 #f7d8db #df69ba #8da101 #8da101 #dfa000 #dfa000 #f57d26 #8da101 #8da101 #df69ba #f57d26 #35a77c #8da101 #f85552 #a6b0a0 #dfa000",
  },
  flexoki: {
    dark: "#100f0f #1c1b1a #282726 #cecdc3 #6f6e69 #da702c #4385be #8b7ec8 #d14d41 #da702c #879a39 #3aa99f #575653 #403e3c #100f0f #879a39 #d14d41 #1a2d1a #2d1a1a #8b7ec8 #4385be #3aa99f #d0a215 #d0a215 #da702c #da702c #da702c #879a39 #8b7ec8 #b7b5ac #3aa99f #4385be #6f6e69 #d0a215",
    light:
      "#fffcf0 #f2f0e5 #e6e4d9 #100f0f #6f6e69 #205ea6 #5e409d #bc5215 #af3029 #bc5215 #66800b #24837b #b7b5ac #cecdc3 #fffcf0 #66800b #af3029 #d5e5d5 #f7d8db #5e409d #205ea6 #24837b #ad8301 #ad8301 #bc5215 #bc5215 #bc5215 #66800b #5e409d #6f6e69 #24837b #205ea6 #6f6e69 #ad8301",
  },
  github: {
    dark: "#0d1117 #010409 #161b22 #c9d1d9 #8b949e #58a6ff #bc8cff #39c5cf #f85149 #e3b341 #3fb950 #d29922 #30363d #21262d #0d1117 #3fb950 #f85149 #033a16 #67060c #58a6ff #58a6ff #ff7b72 #8b949e #e3b341 #d29922 #58a6ff #bc8cff #ff7b72 #58a6ff #ff7b72 #39c5cf #d29922 #8b949e #d29922",
    light:
      "#ffffff #f6f8fa #f0f3f6 #24292f #57606a #0969da #8250df #1b7c83 #cf222e #9a6700 #1a7f37 #bc4c00 #d0d7de #d8dee4 #ffffff #1a7f37 #cf222e #dafbe1 #ffebe9 #0969da #0969da #bf3989 #57606a #9a6700 #bc4c00 #0969da #8250df #cf222e #1b7c83 #cf222e #0969da #bc4c00 #57606a #bc4c00",
  },
  gruvbox: {
    dark: "#282828 #3c3836 #504945 #ebdbb2 #928374 #83a598 #d3869b #8ec07c #fb4934 #fe8019 #b8bb26 #fabd2f #665c54 #504945 #282828 #98971a #cc241d #32302f #322929 #83a598 #8ec07c #fabd2f #928374 #d3869b #fe8019 #83a598 #b8bb26 #fb4934 #d3869b #fe8019 #fabd2f #83a598 #928374 #8ec07c",
    light:
      "#fbf1c7 #ebdbb2 #d5c4a1 #3c3836 #7c6f64 #076678 #8f3f71 #427b58 #9d0006 #af3a03 #79740e #b57614 #bdae93 #d5c4a1 #fbf1c7 #79740e #9d0006 #dcd8a4 #e2c7c3 #076678 #427b58 #b57614 #7c6f64 #8f3f71 #af3a03 #076678 #79740e #9d0006 #8f3f71 #af3a03 #b57614 #076678 #7c6f64 #427b58",
  },
  kanagawa: {
    dark: "#1f1f28 #2a2a37 #363646 #dcd7ba #727169 #7e9cd8 #957fb8 #d27e99 #e82424 #d7a657 #98bb6c #76946a #54546d #363646 #1f1f28 #98bb6c #e82424 #252e25 #362020 #957fb8 #7e9cd8 #98bb6c #727169 #c38d9d #d7a657 #7e9cd8 #7e9cd8 #957fb8 #d7a657 #d27e99 #98bb6c #dcd7ba #727169 #c38d9d",
    light:
      "#f2e9de #eae4d7 #e3dcd2 #54433a #9e9389 #2d4f67 #957fb8 #d27e99 #e82424 #d7a657 #98bb6c #76946a #d4cbbf #dcd4c9 #f2e9de #98bb6c #e82424 #eaf3e4 #fbe6e6 #957fb8 #2d4f67 #98bb6c #9e9389 #c38d9d #d7a657 #2d4f67 #2d4f67 #957fb8 #d7a657 #d27e99 #98bb6c #54433a #9e9389 #c38d9d",
  },
  "lucent-orng": {
    dark: "#00000000 #00000000 #00000000 #eeeeee #808080 #ec5b2b #ee7948 #fff7f1 #e06c75 #ec5b2b #6ba1e6 #56b6c2 #ec5b2b #3c3c3c #0a0a0a #6ba1e6 #c53b53 #00000000 #00000000 #ec5b2b #ec5b2b #6ba1e6 #fff7f1 #e5c07b #ee7948 #ec5b2b #ee7948 #ec5b2b #fff7f1 #56b6c2 #6ba1e6 #e06c75 #808080 #e5c07b",
    light:
      "#ffffff00 #ffffff00 #ffffff00 #1a1a1a #8a8a8a #ec5b2b #ee7948 #c94d24 #d1383d #ec5b2b #0062d1 #318795 #ec5b2b #d4d4d4 #ffffff #0062d1 #c53b53 #ffffff00 #ffffff00 #ec5b2b #ec5b2b #0062d1 #b0851f #b0851f #ec5b2b #ec5b2b #c94d24 #ec5b2b #ec5b2b #318795 #0062d1 #d1383d #8a8a8a #b0851f",
  },
  material: {
    dark: "#263238 #1e272c #37474f #eeffff #546e7a #82aaff #c792ea #89ddff #f07178 #ffcb6b #c3e88d #ffcb6b #37474f #1e272c #263238 #c3e88d #f07178 #2e3c2b #3c2b2b #82aaff #89ddff #c3e88d #546e7a #ffcb6b #ffcb6b #82aaff #82aaff #c792ea #ffcb6b #89ddff #c3e88d #eeffff #546e7a #ffcb6b",
    light:
      "#fafafa #f5f5f5 #e7e7e8 #263238 #90a4ae #6182b8 #7c4dff #39adb5 #e53935 #ffb300 #91b859 #f4511e #e0e0e0 #eeeeee #fafafa #91b859 #e53935 #e8f5e9 #ffebee #6182b8 #39adb5 #91b859 #90a4ae #ffb300 #f4511e #6182b8 #6182b8 #7c4dff #f4511e #39adb5 #91b859 #263238 #90a4ae #ffb300",
  },
  matrix: {
    dark: "#0a0e0a #0e130d #141c12 #62ff94 #8ca391 #2eff6a #00efff #c770ff #ff4b4b #e6ff57 #62ff94 #30b3ff #1e2a1b #141c12 #0a0e0a #1cc24b #ff4b4b #132616 #261212 #00efff #30b3ff #1cc24b #8ca391 #ffa83d #e6ff57 #30b3ff #30b3ff #c770ff #ffa83d #24f6d9 #1cc24b #62ff94 #8ca391 #e6ff57",
    light:
      "#eef3ea #e4ebe1 #dae1d7 #203022 #748476 #1cc24b #24f6d9 #c770ff #ff4b4b #e6ff57 #1cc24b #30b3ff #748476 #dae1d7 #0a0a0a #1cc24b #ff4b4b #e0efde #f9e5e5 #24f6d9 #30b3ff #1cc24b #748476 #ffa83d #e6ff57 #30b3ff #30b3ff #c770ff #ffa83d #24f6d9 #1cc24b #203022 #748476 #e6ff57",
  },
  mercury: {
    dark: "#171721 #10101a #272735 #dddde5 #9d9da8 #8da4f5 #a7b6f8 #8da4f5 #fc92b4 #fc9b6f #77c599 #77becf #b4b7c81f #b4b7c814 #171721 #77c599 #fc92b4 #77c59933 #fc92b433 #ffffff #8da4f5 #77c599 #9d9da8 #fc9b6f #f4f5f9 #ffffff #8da4f5 #8da4f5 #fc9b6f #8da4f5 #77c599 #77becf #9d9da8 #77becf",
    light:
      "#ffffff #fbfcfd #f4f5f9 #363644 #70707d #5266eb #465bd1 #8da4f5 #b0175f #a44200 #036e43 #007f95 #7073931a #7073930f #ffffff #036e43 #b0175f #1885541a #d032751a #1e1e2a #465bd1 #036e43 #70707d #a44200 #1e1e2a #1e1e2a #5266eb #465bd1 #a44200 #465bd1 #036e43 #007f95 #70707d #007f95",
  },
  monokai: {
    dark: "#272822 #1e1f1c #3e3d32 #f8f8f2 #75715e #66d9ef #ae81ff #a6e22e #f92672 #e6db74 #a6e22e #fd971f #3e3d32 #1e1f1c #272822 #a6e22e #f92672 #1a3a1a #3a1a1a #f92672 #66d9ef #a6e22e #75715e #e6db74 #fd971f #66d9ef #a6e22e #f92672 #ae81ff #f92672 #e6db74 #f8f8f2 #75715e #66d9ef",
    light:
      "#fafafa #f0f0f0 #e0e0e0 #272822 #75715e #66d9ef #ae81ff #a6e22e #f92672 #fd971f #a6e22e #fd971f #d0d0d0 #e8e8e8 #0a0a0a #a6e22e #f92672 #e0ffe0 #ffe0e0 #f92672 #66d9ef #a6e22e #75715e #fd971f #fd971f #66d9ef #a6e22e #f92672 #ae81ff #f92672 #fd971f #272822 #75715e #66d9ef",
  },
  nightowl: {
    dark: "#011627 #0b253a #0b253a #d6deeb #5f7e97 #82aaff #7fdbca #c792ea #ef5350 #ecc48d #c5e478 #82aaff #5f7e97 #5f7e97 #011627 #c5e478 #ef5350 #0a2e1a #2d1b1b #82aaff #7fdbca #c5e478 #5f7e97 #c792ea #ecc48d #82aaff #82aaff #c792ea #f78c6c #7fdbca #ecc48d #d6deeb #637777 #c5e478",
    light:
      "#011627 #0b253a #0b253a #d6deeb #5f7e97 #82aaff #7fdbca #c792ea #ef5350 #ecc48d #c5e478 #82aaff #5f7e97 #5f7e97 #011627 #c5e478 #ef5350 #0a2e1a #2d1b1b #82aaff #7fdbca #c5e478 #5f7e97 #c792ea #ecc48d #82aaff #82aaff #c792ea #f78c6c #7fdbca #ecc48d #d6deeb #637777 #c5e478",
  },
  nord: {
    dark: "#2e3440 #3b4252 #434c5e #eceff4 #8b95a7 #88c0d0 #81a1c1 #8fbcbb #bf616a #d08770 #a3be8c #88c0d0 #434c5e #434c5e #2e3440 #a3be8c #bf616a #3b4252 #3b4252 #88c0d0 #81a1c1 #a3be8c #8b95a7 #d08770 #ebcb8b #88c0d0 #88c0d0 #81a1c1 #b48ead #81a1c1 #a3be8c #8fbcbb #8b95a7 #8fbcbb",
    light:
      "#eceff4 #e5e9f0 #d8dee9 #2e3440 #3b4252 #5e81ac #81a1c1 #8fbcbb #bf616a #d08770 #a3be8c #5e81ac #4c566a #4c566a #eceff4 #a3be8c #bf616a #e5e9f0 #e5e9f0 #5e81ac #81a1c1 #a3be8c #4c566a #d08770 #ebcb8b #5e81ac #88c0d0 #81a1c1 #b48ead #81a1c1 #a3be8c #8fbcbb #4c566a #8fbcbb",
  },
  "one-dark": {
    dark: "#282c34 #21252b #353b45 #abb2bf #5c6370 #61afef #c678dd #56b6c2 #e06c75 #e5c07b #98c379 #d19a66 #393f4a #2c313a #282c34 #98c379 #e06c75 #2c382b #3a2d2f #c678dd #61afef #98c379 #5c6370 #e5c07b #d19a66 #61afef #61afef #c678dd #d19a66 #56b6c2 #98c379 #e06c75 #5c6370 #e5c07b",
    light:
      "#fafafa #f0f0f1 #eaeaeb #383a42 #a0a1a7 #4078f2 #a626a4 #0184bc #e45649 #c18401 #50a14f #986801 #d1d1d2 #e0e0e1 #fafafa #50a14f #e45649 #eafbe9 #fce9e8 #a626a4 #4078f2 #50a14f #a0a1a7 #c18401 #986801 #4078f2 #4078f2 #a626a4 #986801 #0184bc #50a14f #e45649 #a0a1a7 #c18401",
  },
  orng: {
    dark: "#0a0a0a #141414 #1e1e1e #eeeeee #808080 #ec5b2b #ee7948 #fff7f1 #e06c75 #ec5b2b #6ba1e6 #56b6c2 #ec5b2b #3c3c3c #0a0a0a #6ba1e6 #c53b53 #1a2a3d #37222c #ec5b2b #ec5b2b #6ba1e6 #fff7f1 #e5c07b #ee7948 #ec5b2b #ee7948 #ec5b2b #fff7f1 #56b6c2 #6ba1e6 #e06c75 #808080 #e5c07b",
    light:
      "#ffffff #fff7f1 #f5f0eb #1a1a1a #8a8a8a #ec5b2b #ee7948 #c94d24 #d1383d #ec5b2b #0062d1 #318795 #ec5b2b #d4d4d4 #ffffff #0062d1 #c53b53 #e0edfa #f7d8db #ec5b2b #ec5b2b #0062d1 #b0851f #b0851f #ec5b2b #ec5b2b #c94d24 #ec5b2b #ec5b2b #318795 #0062d1 #d1383d #8a8a8a #b0851f",
  },
  "osaka-jade": {
    dark: "#111c18 #1a2520 #23372b #c1c497 #53685b #2dd5b7 #d2689c #549e6a #ff5345 #e5c736 #549e6a #2dd5b7 #3d4a44 #23372b #111c18 #549e6a #ff5345 #15241c #241515 #2dd5b7 #8cd3cb #63b07a #53685b #d2689c #c1c497 #2dd5b7 #509475 #2dd5b7 #d2689c #459451 #63b07a #c1c497 #53685b #549e6a",
    light:
      "#f6f5dd #e8e7cc #d5d4b8 #111c18 #53685b #1faa90 #a8527a #3d7a52 #c7392d #b5a020 #3d7a52 #1faa90 #a8a78c #d5d4b8 #0a0a0a #3d7a52 #c7392d #e0eee5 #eee0e0 #1faa90 #1faa90 #3d7a52 #53685b #a8527a #111c18 #1faa90 #3d7560 #1faa90 #a8527a #b5a020 #3d7a52 #111c18 #53685b #3d7a52",
  },
  palenight: {
    dark: "#292d3e #1e2132 #32364a #a6accd #676e95 #82aaff #c792ea #89ddff #f07178 #ffcb6b #c3e88d #f78c6c #32364a #1e2132 #292d3e #c3e88d #f07178 #2e3c2b #3c2b2b #c792ea #82aaff #c3e88d #676e95 #ffcb6b #f78c6c #82aaff #82aaff #c792ea #f78c6c #89ddff #c3e88d #a6accd #676e95 #ffcb6b",
    light:
      "#fafafa #f5f5f5 #e7e7e8 #292d3e #8796b0 #4976eb #a854f2 #00acc1 #e53935 #ffb300 #91b859 #f4511e #e0e0e0 #eeeeee #fafafa #91b859 #e53935 #e8f5e9 #ffebee #a854f2 #4976eb #91b859 #8796b0 #ffb300 #f4511e #4976eb #4976eb #a854f2 #f4511e #00acc1 #91b859 #292d3e #8796b0 #ffb300",
  },
  rosepine: {
    dark: "#191724 #1f1d2e #26233a #e0def4 #6e6a86 #9ccfd8 #c4a7e7 #ebbcba #eb6f92 #f6c177 #31748f #9ccfd8 #403d52 #21202e #191724 #31748f #eb6f92 #1f2d3a #3a1f2d #c4a7e7 #9ccfd8 #31748f #6e6a86 #f6c177 #eb6f92 #9ccfd8 #ebbcba #31748f #c4a7e7 #908caa #f6c177 #e0def4 #6e6a86 #9ccfd8",
    light:
      "#faf4ed #fffaf3 #f2e9e1 #575279 #9893a5 #31748f #907aa9 #d7827e #b4637a #ea9d34 #286983 #56949f #dfdad9 #f4ede8 #faf4ed #286983 #b4637a #e5f2f3 #fce5e8 #907aa9 #31748f #286983 #9893a5 #ea9d34 #b4637a #31748f #d7827e #286983 #907aa9 #797593 #ea9d34 #575279 #9893a5 #56949f",
  },
  solarized: {
    dark: "#002b36 #073642 #073642 #839496 #586e75 #268bd2 #6c71c4 #2aa198 #dc322f #b58900 #859900 #cb4b16 #073642 #073642 #002b36 #859900 #dc322f #073642 #073642 #268bd2 #2aa198 #859900 #586e75 #b58900 #cb4b16 #268bd2 #268bd2 #859900 #d33682 #859900 #2aa198 #2aa198 #586e75 #b58900",
    light:
      "#fdf6e3 #eee8d5 #eee8d5 #657b83 #93a1a1 #268bd2 #6c71c4 #2aa198 #dc322f #b58900 #859900 #cb4b16 #eee8d5 #eee8d5 #fdf6e3 #859900 #dc322f #eee8d5 #eee8d5 #268bd2 #2aa198 #859900 #93a1a1 #b58900 #cb4b16 #268bd2 #268bd2 #859900 #d33682 #859900 #2aa198 #2aa198 #93a1a1 #b58900",
  },
  synthwave84: {
    dark: "#262335 #1e1a29 #2a2139 #ffffff #848bbd #36f9f6 #ff7edb #b084eb #fe4450 #fede5d #72f1b8 #ff8b39 #495495 #241b2f #262335 #72f1b8 #fe4450 #1a3a2a #3a1a2a #ff7edb #36f9f6 #72f1b8 #848bbd #fede5d #ff8b39 #36f9f6 #ff8b39 #ff7edb #b084eb #ff7edb #fede5d #ffffff #848bbd #36f9f6",
    light:
      "#fafafa #f5f5f5 #eeeeee #262335 #5c5c8a #00bcd4 #e91e63 #9c27b0 #f44336 #ff9800 #4caf50 #ff5722 #e0e0e0 #f0f0f0 #0a0a0a #4caf50 #f44336 #e8f5e9 #ffebee #e91e63 #00bcd4 #4caf50 #5c5c8a #ff9800 #ff5722 #00bcd4 #ff5722 #e91e63 #9c27b0 #e91e63 #ff9800 #262335 #5c5c8a #00bcd4",
  },
  tokyonight: {
    dark: "#1a1b26 #1e2030 #222436 #c8d3f5 #828bb8 #82aaff #c099ff #ff966c #ff757f #ff966c #c3e88d #82aaff #737aa2 #545c7e #1a1b26 #4fd6be #c53b53 #20303b #37222c #c099ff #82aaff #c3e88d #ffc777 #ffc777 #ff966c #82aaff #82aaff #c099ff #ff966c #86e1fc #c3e88d #ff757f #828bb8 #ffc777",
    light:
      "#e1e2e7 #d5d6db #c8c9ce #3760bf #8990a3 #2e7de9 #9854f1 #b15c00 #f52a65 #b15c00 #587539 #2e7de9 #737a8c #9699a8 #e1e2e7 #1e725c #c53b53 #d5e5d5 #f7d8db #9854f1 #2e7de9 #587539 #8c6c3e #8c6c3e #b15c00 #2e7de9 #2e7de9 #9854f1 #b15c00 #007197 #587539 #f52a65 #8990a3 #8c6c3e",
  },
  vercel: {
    dark: "#000000 #1a1a1a #292929 #ededed #878787 #0070f3 #52a8ff #8e4ec6 #e5484d #ffb224 #46a758 #52a8ff #1f1f1f #1a1a1a #000000 #63c46d #ff6166 #0b1d0f #2a1314 #bf7af0 #52a8ff #63c46d #878787 #f2a700 #f75590 #ededed #bf7af0 #f75590 #f2a700 #f75590 #63c46d #52a8ff #878787 #0ac7ac",
    light:
      "#ffffff #fafafa #eaeaea #171717 #666666 #0070f3 #0062d1 #8e4ec6 #dc3545 #ff9500 #388e3c #0070f3 #eaeaea #eaeaea #ffffff #46a758 #e5484d #e6f9e9 #fdeced #8e4ec6 #0070f3 #46a758 #666666 #ffb224 #e93d82 #171717 #8e4ec6 #e93d82 #ffb224 #e93d82 #46a758 #0070f3 #888888 #12a594",
  },
  vesper: {
    dark: "#101010 #101010 #101010 #ffffff #a0a0a0 #ffc799 #99ffe4 #ffc799 #ff8080 #ffc799 #99ffe4 #ffc799 #282828 #1c1c1c #101010 #99ffe4 #ff8080 #0d2818 #281a1a #ffc799 #ffc799 #a0a0a0 #ffffff #ffffff #ffffff #ffffff #ffc799 #a0a0a0 #ffc799 #a0a0a0 #99ffe4 #ffffff #8b8b8b #ffc799",
    light:
      "#ffffff #f0f0f0 #e0e0e0 #101010 #a0a0a0 #ffc799 #99ffe4 #ffc799 #ff8080 #ffc799 #99ffe4 #ffc799 #d0d0d0 #e8e8e8 #0a0a0a #99ffe4 #ff8080 #e8f5e8 #f5e8e8 #ffc799 #ffc799 #a0a0a0 #101010 #101010 #101010 #101010 #ffc799 #a0a0a0 #ffc799 #a0a0a0 #99ffe4 #101010 #8b8b8b #ffc799",
  },
  zenburn: {
    dark: "#3f3f3f #4f4f4f #5f5f5f #dcdccc #9f9f9f #8cd0d3 #dc8cc3 #93e0e3 #cc9393 #f0dfaf #7f9f7f #dfaf8f #5f5f5f #4f4f4f #3f3f3f #7f9f7f #cc9393 #4f5f4f #5f4f4f #f0dfaf #8cd0d3 #7f9f7f #9f9f9f #e0cf9f #dfaf8f #8cd0d3 #8cd0d3 #f0dfaf #8fb28f #f0dfaf #cc9393 #dcdccc #7f9f7f #93e0e3",
    light:
      "#ffffef #f5f5e5 #ebebdb #3f3f3f #6f6f6f #5f7f8f #8f5f8f #5f8f8f #8f5f5f #8f8f5f #5f8f5f #8f7f5f #d0d0c0 #e0e0d0 #ffffef #5f8f5f #8f5f5f #efffef #ffefef #8f8f5f #5f7f8f #5f8f5f #6f6f6f #8f8f5f #8f7f5f #5f7f8f #5f7f8f #8f8f5f #5f8f5f #8f8f5f #8f5f5f #3f3f3f #5f7f5f #5f8f8f",
  },
} as const;
