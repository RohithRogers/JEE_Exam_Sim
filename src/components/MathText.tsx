import katex from "katex";
import "katex/dist/katex.min.css";

function replaceMulticolumn(tex: string): string {
  const marker = "\\multicolumn{";
  let result = tex;
  let searchFrom = 0;
  while (true) {
    const start = result.indexOf(marker, searchFrom);
    if (start === -1) break;
    const countEnd = result.indexOf("}", start + marker.length);
    if (countEnd === -1) break;
    const count = Math.max(1, Number(result.slice(start + marker.length, countEnd)) || 1);

    const alignStart = result.indexOf("{", countEnd + 1);
    if (alignStart === -1) break;
    const alignEnd = result.indexOf("}", alignStart + 1);
    if (alignEnd === -1) break;

    const bodyStart = result.indexOf("{", alignEnd + 1);
    if (bodyStart === -1) break;

    let depth = 0;
    let bodyEnd = -1;
    for (let i = bodyStart; i < result.length; i++) {
      if (result[i] === "{") depth += 1;
      else if (result[i] === "}") {
        depth -= 1;
        if (depth === 0) {
          bodyEnd = i;
          break;
        }
      }
    }
    if (bodyEnd === -1) break;

    const content = result.slice(bodyStart + 1, bodyEnd);
    const replacement = content + " & ".repeat(count - 1);
    result = result.slice(0, start) + replacement + result.slice(bodyEnd + 1);
    searchFrom = start + replacement.length;
  }
  return result;
}

export function fixLatex(tex: string): string {
  const restored = tex
    .replace(/\t(?=(?:ext|heta|imes|o|an|au|riangle|ilde|op|iny|herefore|extbf|extit|extrm)\b)/g, "\\t")
    .replace(/\x08(?=(?:eta|inom|egin|ar|oldsymbol|ox|igcup|igcap|ullet|ackslash)\b)/g, "\\b")
    .replace(/\x0c(?=(?:rac|orall)\b)/g, "\\f")
    .replace(/\r(?=(?:ight|ho|m|eal|angle)\b)/g, "\\r");
  return restored.includes("\\multicolumn{") ? replaceMulticolumn(restored) : restored;
}

export function MathText({ text }: { text: string }) {
  const parts = text.split(/(\$\$?[^$]+\$\$?)/g);
  return (
    <>
      {parts.map((part, index) => {
        const match = part.match(/^\$\$?([\s\S]+?)\$\$?$/);
        if (match) {
          const fixed = fixLatex(match[1]);
          const isBlock = fixed.includes("\\begin{array}") || part.startsWith("$$");
          const html = katex.renderToString(fixed, {
            throwOnError: false,
            displayMode: isBlock,
          });
          if (isBlock) {
            return (
              <div
                key={index}
                style={{ overflowX: "auto", maxWidth: "100%", margin: "8px 0" }}
                dangerouslySetInnerHTML={{ __html: html }}
              />
            );
          }
          return <span key={index} dangerouslySetInnerHTML={{ __html: html }} />;
        }
        return <span key={index}>{part}</span>;
      })}
    </>
  );
}
