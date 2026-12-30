"use client";
import DOMPurify from "dompurify";
import { marked } from "marked";
import { useMemo } from "react";

/** Model output is untrusted: always sanitised, and remote images are dropped to avoid data leaks. */
export default function Markdown({ text }: { text: string }) {
  const html = useMemo(() => DOMPurify.sanitize(marked.parse(text, { async: false, breaks: true }) as string,
    { FORBID_TAGS: ["img", "style", "form", "input", "iframe", "svg", "video", "audio"], FORBID_ATTR: ["style"] }), [text]);
  return (
    <div className="md" dangerouslySetInnerHTML={{ __html: html }}
      ref={(el) => {
        el?.querySelectorAll("a").forEach((a) => { a.target = "_blank"; a.rel = "noopener noreferrer"; });
        el?.querySelectorAll("pre").forEach((pre) => {
          if (pre.querySelector("button")) return;
          const b = document.createElement("button");
          b.className = "btn copy"; b.textContent = "Copy";
          b.onclick = () => navigator.clipboard.writeText(pre.querySelector("code")?.textContent ?? "").then(() => (b.textContent = "Copied"));
          pre.appendChild(b);
        });
      }} />
  );
}
