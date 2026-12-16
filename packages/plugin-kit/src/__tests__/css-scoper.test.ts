// @vitest-environment node
import { describe, it, expect } from "vitest";
import { scopePluginCss } from "../css-scoper.js";

describe("scopePluginCss", () => {
  it("escopa seletores simples, descendentes e listas separadas por vírgula", () => {
    const input = `
.card, .pill {
  padding: 1rem;
}

.sheet .title,
.sheet > .subtitle {
  color: #fff;
}
`;
    const output = scopePluginCss(input, "fallout-2d20");

    expect(output).toContain(
      '[data-plugin-id="fallout-2d20"] .card, [data-plugin-id="fallout-2d20"] .pill {',
    );
    expect(output).toContain(
      '[data-plugin-id="fallout-2d20"] .sheet .title,\n[data-plugin-id="fallout-2d20"] .sheet > .subtitle {',
    );
  });

  it("mapeia :root, :host, html e body para o seletor do plugin sem quebrar nomes parecidos", () => {
    const input = `
:root {
  --accent: #f59e0b;
}
body.dark {
  background: #000;
}
.body-text {
  font-size: 14px;
}
`;
    const output = scopePluginCss(input, "example-system");

    expect(output).toContain('[data-plugin-id="example-system"] {');
    expect(output).toContain('[data-plugin-id="example-system"].dark {');
    expect(output).toContain('[data-plugin-id="example-system"] .body-text {');
    expect(output).not.toContain('[data-plugin-id="example-system"] :root');
  });

  it("preserva @font-face e @keyframes sem escopar etapas internas", () => {
    const input = `
@font-face {
  font-family: "Overseer";
  src: url("./assets/overseer.woff2") format("woff2");
}

@keyframes pulse-glow {
  0% { opacity: 0.4; }
  100% { opacity: 1; }
}

.badge {
  animation: pulse-glow 2s infinite;
}
`;
    const output = scopePluginCss(input, "fallout-2d20");

    expect(output).toContain('@font-face {\n  font-family: "Overseer";');
    expect(output).toContain(
      "@keyframes pulse-glow {\n  0% { opacity: 0.4; }\n  100% { opacity: 1; }\n}",
    );
    expect(output).not.toContain('[data-plugin-id="fallout-2d20"] 0%');
    expect(output).toContain('[data-plugin-id="fallout-2d20"] .badge {');
  });

  it("preserva @media e @supports escopando apenas as regras internas", () => {
    const input = `
@media (max-width: 768px) {
  .grid {
    grid-template-columns: 1fr;
  }
}

@supports (display: grid) {
  .layout {
    display: grid;
  }
}
`;
    const output = scopePluginCss(input, "missing-zero");

    expect(output).toContain("@media (max-width: 768px) {");
    expect(output).toContain('[data-plugin-id="missing-zero"] .grid {');
    expect(output).toContain("@supports (display: grid) {");
    expect(output).toContain('[data-plugin-id="missing-zero"] .layout {');
  });

  it("preserva regras já escopadas sob [data-plugin-id] ou [data-plugin-theme] e mantém idempotência", () => {
    const input = `
[data-plugin-id="pf2e"] .header {
  border-bottom: 1px solid gold;
}

[data-plugin-theme="pf2e:golarion"] .accent {
  color: gold;
}

.panel:is(.active, .focused) {
  outline: none;
}
`;
    const once = scopePluginCss(input, "pf2e");
    const twice = scopePluginCss(once, "pf2e");

    expect(once).toContain('[data-plugin-id="pf2e"] .header {');
    expect(once).toContain('[data-plugin-theme="pf2e:golarion"] .accent {');
    expect(once).toContain('[data-plugin-id="pf2e"] .panel:is(.active, .focused) {');
    expect(twice).toBe(once);
  });

  it("lança erro quando pluginId é vazio", () => {
    expect(() => scopePluginCss(".a {}", "   ")).toThrow(/pluginId/);
  });
});
