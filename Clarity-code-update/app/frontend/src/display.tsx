import { useEffect, useState } from "react";
/*
  Display-only helpers for the visual layer.
  Nothing here calculates or changes a value: figures and wording come from the shared domain.
*/

/** Brand mark: an open ring with a point in focus. */
export function ClarityMark({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M18.39 7.19A8 8 0 1 0 18.39 16.81"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="12" cy="12" r="2.7" fill="currentColor" />
    </svg>
  );
}
/**
 * Display-only typography for a formatted figure: a true minus sign and
 * smaller decimals. The value and its precision are unchanged.
 */
export function Fig({ children }: { children: string }) {
  const text = children.replace(/^-/, "\u2212");
  const m = /^([+\u2212]?£[\d,]+)(\.\d+)(.*)$/.exec(text);
  return (
    <span className="fig">
      {m ? (
        <>
          {m[1]}
          <span className="fig-dec">{m[2]}</span>
          {m[3]}
        </>
      ) : (
        text
      )}
    </span>
  );
}
/** Display-only typography for prose: true minus signs, no trailing ".00". */
export const typo = (text: string) =>
  text
    .replace(/(^|[\s(])-(?=[£\d])/g, "$1\u2212")
    .replace(/(\d)\.00(?!\d)/g, "$1");

/**
 * Which visual design is showing ("a", "b" or "c"), read from <html data-design>.
 * Designs share almost all markup; a few views lay their facts out differently in design C.
 */
export function useDesign(): string {
  // Server rendering and tests have no document: they get design A's markup.
  const read = () =>
    typeof document === "undefined"
      ? "a"
      : (document.documentElement.dataset["design"] ?? "a");
  const [design, setDesign] = useState(read);
  useEffect(() => {
    const observer = new MutationObserver(() => setDesign(read()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-design"],
    });
    return () => observer.disconnect();
  }, []);
  return design;
}
