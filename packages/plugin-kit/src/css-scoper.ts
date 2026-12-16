export interface ScopePluginCssOptions {
  /** Atributo usado para isolar o CSS do plugin. Padrão: `"data-plugin-id"`. */
  scopeAttribute?: string;
}

const VERBATIM_AT_RULES = new Set([
  "@font-face",
  "@keyframes",
  "@-webkit-keyframes",
  "@-moz-keyframes",
  "@-o-keyframes",
  "@property",
  "@page",
  "@counter-style",
  "@font-palette-values",
]);

const GROUPING_AT_RULES = new Set([
  "@media",
  "@supports",
  "@container",
  "@layer",
  "@document",
  "@-moz-document",
  "@scope",
]);

function escapeCssAttrValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function skipString(css: string, startIndex: number): number {
  const quote = css[startIndex];
  let i = startIndex + 1;
  while (i < css.length) {
    const ch = css[i];
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === quote) {
      return i + 1;
    }
    i++;
  }
  return css.length;
}

function skipComment(css: string, startIndex: number): number {
  const end = css.indexOf("*/", startIndex + 2);
  return end === -1 ? css.length : end + 2;
}

function findMatchingBrace(css: string, openBraceIndex: number): number {
  let depth = 1;
  let i = openBraceIndex + 1;
  while (i < css.length) {
    const ch = css[i];
    if (ch === '"' || ch === "'") {
      i = skipString(css, i);
      continue;
    }
    if (ch === "/" && css[i + 1] === "*") {
      i = skipComment(css, i);
      continue;
    }
    if (ch === "{") {
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0) {
        return i;
      }
    }
    i++;
  }
  return css.length - 1;
}

function splitTopLevelSelectors(selectorText: string): string[] {
  const selectors: string[] = [];
  let parenDepth = 0;
  let bracketDepth = 0;
  let current = "";
  let i = 0;

  while (i < selectorText.length) {
    const ch = selectorText[i];
    if (ch === '"' || ch === "'") {
      const end = skipString(selectorText, i);
      current += selectorText.slice(i, end);
      i = end;
      continue;
    }
    if (ch === "/" && selectorText[i + 1] === "*") {
      const end = skipComment(selectorText, i);
      current += selectorText.slice(i, end);
      i = end;
      continue;
    }
    if (ch === "(") {
      parenDepth++;
    } else if (ch === ")" && parenDepth > 0) {
      parenDepth--;
    } else if (ch === "[") {
      bracketDepth++;
    } else if (ch === "]" && bracketDepth > 0) {
      bracketDepth--;
    } else if (ch === "," && parenDepth === 0 && bracketDepth === 0) {
      selectors.push(current);
      current = "";
      i++;
      continue;
    }
    current += ch;
    i++;
  }

  selectors.push(current);
  return selectors;
}

function splitLeadingCommentsAndWhitespace(raw: string): { leading: string; body: string } {
  let i = 0;
  while (i < raw.length) {
    const ch = raw[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === "/" && raw[i + 1] === "*") {
      i = skipComment(raw, i);
      continue;
    }
    break;
  }
  return {
    leading: raw.slice(0, i),
    body: raw.slice(i),
  };
}

function isAlreadyScopedSelector(selector: string, scopeAttr: string): boolean {
  return (
    selector.includes(`[${scopeAttr}`) ||
    selector.includes("[data-plugin-id") ||
    selector.includes("[data-plugin-theme")
  );
}

function scopeSingleSelector(rawSelector: string, scopePrefix: string, scopeAttr: string): string {
  const { leading, body } = splitLeadingCommentsAndWhitespace(rawSelector);
  const trimmed = body.trim();
  if (!trimmed) {
    return rawSelector;
  }

  if (isAlreadyScopedSelector(trimmed, scopeAttr)) {
    return `${leading}${trimmed}`;
  }

  const rootMatch = /^(?::root|:host|html(?:\s*>\s*body)?|body)(?=$|[\s>+~.:#\[,])(.*)$/i.exec(
    trimmed,
  );
  if (rootMatch) {
    const rest = rootMatch[1] ?? "";
    return `${leading}${scopePrefix}${rest}`;
  }

  return `${leading}${scopePrefix} ${trimmed}`;
}

function scopeSelectorList(selectorText: string, scopePrefix: string, scopeAttr: string): string {
  const parts = splitTopLevelSelectors(selectorText);
  return parts
    .map((part, index) => {
      const scoped = scopeSingleSelector(part, scopePrefix, scopeAttr);
      if (index > 0 && !/^\s/.test(scoped)) {
        return ` ${scoped}`;
      }
      return scoped;
    })
    .join(",");
}

function extractAtRuleKeyword(prelude: string): string {
  const { body } = splitLeadingCommentsAndWhitespace(prelude);
  const match = /^(@[a-zA-Z0-9_-]+)/.exec(body);
  return match ? match[1].toLowerCase() : "";
}

function processCssBlock(css: string, scopePrefix: string, scopeAttr: string): string {
  let result = "";
  let i = 0;
  let segmentStart = 0;

  while (i < css.length) {
    const ch = css[i];
    if (ch === '"' || ch === "'") {
      i = skipString(css, i);
      continue;
    }
    if (ch === "/" && css[i + 1] === "*") {
      const commentEnd = skipComment(css, i);
      i = commentEnd;
      continue;
    }

    if (ch === ";" && segmentStart < i) {
      const chunk = css.slice(segmentStart, i + 1);
      const { body } = splitLeadingCommentsAndWhitespace(chunk);
      if (body.startsWith("@")) {
        result += chunk;
        i++;
        segmentStart = i;
        continue;
      }
    }

    if (ch === "{") {
      const prelude = css.slice(segmentStart, i);
      const closeIndex = findMatchingBrace(css, i);
      const innerBlock = css.slice(i + 1, closeIndex);
      const { leading, body: trimmedPrelude } = splitLeadingCommentsAndWhitespace(prelude);

      if (trimmedPrelude.startsWith("@")) {
        const keyword = extractAtRuleKeyword(trimmedPrelude);
        if (VERBATIM_AT_RULES.has(keyword)) {
          result += `${prelude}{${innerBlock}}`;
        } else if (GROUPING_AT_RULES.has(keyword)) {
          const scopedInner = processCssBlock(innerBlock, scopePrefix, scopeAttr);
          result += `${prelude}{${scopedInner}}`;
        } else {
          result += `${prelude}{${innerBlock}}`;
        }
      } else if (!trimmedPrelude) {
        result += `${prelude}{${innerBlock}}`;
      } else {
        const scopedSelectors = scopeSelectorList(trimmedPrelude, scopePrefix, scopeAttr);
        const trailingSpace = /\s+$/.exec(trimmedPrelude)?.[0] ?? " ";
        result += `${leading}${scopedSelectors}${trailingSpace}{${innerBlock}}`;
      }

      i = closeIndex + 1;
      segmentStart = i;
      continue;
    }

    i++;
  }

  if (segmentStart < css.length) {
    result += css.slice(segmentStart);
  }

  return result;
}

/**
 * Reescreve o CSS de um plugin escopando todas as regras sob `[data-plugin-id="<id>"]`.
 * Preserva `@font-face`, `@keyframes`, `@media`/`@supports` (escopando regras internas)
 * e seletores que já referenciam `[data-plugin-id]` ou `[data-plugin-theme]`.
 */
export function scopePluginCss(
  css: string,
  pluginId: string,
  options: ScopePluginCssOptions = {},
): string {
  const normalizedId = pluginId.trim();
  if (!normalizedId) {
    throw new Error("pluginId é obrigatório para escopar CSS do plugin.");
  }

  const scopeAttr = options.scopeAttribute ?? "data-plugin-id";
  const scopePrefix = `[${scopeAttr}="${escapeCssAttrValue(normalizedId)}"]`;
  return processCssBlock(css, scopePrefix, scopeAttr);
}
