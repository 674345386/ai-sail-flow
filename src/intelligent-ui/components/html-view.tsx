"use client";

import { defineComponent, useIsStreaming } from "@openuidev/react-lang";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod/v4";
import { useColorScheme } from "./scheme";

// The page runs in a sandboxed iframe: scripts only, an opaque origin (no
// allow-same-origin, so no access to this app, its cookies or storage), no
// forms, popups or navigation of the app. Its CSP allows inline code and a few
// script CDNs, and no network otherwise.
const CDNS = "https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com https://esm.sh";
const CSP = [
  "default-src 'none'",
  `script-src 'unsafe-inline' ${CDNS}`,
  `style-src 'unsafe-inline' ${CDNS} https://fonts.googleapis.com`,
  "font-src https://fonts.gstatic.com data:",
  "img-src data: blob: https:",
  "media-src data: blob:",
  `connect-src ${CDNS}`,
  "frame-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join("; ");

const MIN_HEIGHT = 200;
const MAX_HEIGHT = 2400;
const AUTO_START = 520;

// Reports the content height to the parent, so the view fits the page. The
// parent can ask again ("iui-html-view-measure"): a server-rendered frame may
// report before the app is listening.
const REPORTER = `<script>(function(){var last=0,raf=0;function measure(){var doc=document.documentElement,body=document.body;if(!body)return 0;var cs=getComputedStyle(body);var padTop=parseFloat(cs.paddingTop)||0;var padBottom=parseFloat(cs.paddingBottom)||0;var bodyTop=body.getBoundingClientRect().top;var childMax=0;var kids=body.children;for(var i=0;i<kids.length;i++){var el=kids[i];if(el.tagName==="SCRIPT"||el.tagName==="STYLE"||el.tagName==="LINK")continue;var r=el.getBoundingClientRect();if(r.height<=0&&(el.scrollHeight||0)<=0)continue;var bottomRel=r.bottom-bodyTop+padBottom;var ownHeight=Math.max(r.height,el.scrollHeight||0)+padTop+padBottom;childMax=Math.max(childMax,bottomRel,ownHeight)}return Math.ceil(Math.max(doc.scrollHeight||0,body.scrollHeight||0,childMax))}function send(){var h=measure();if(h>0&&Math.abs(h-last)>1){last=h;parent.postMessage({type:"iui-html-view-height",height:h},"*")}}function schedule(){if(raf)cancelAnimationFrame(raf);raf=requestAnimationFrame(function(){raf=0;send()})}addEventListener("message",function(e){if(e.source===parent&&e.data==="iui-html-view-measure"){last=0;schedule()}});addEventListener("DOMContentLoaded",schedule);addEventListener("load",schedule);if(typeof ResizeObserver!=="undefined"){var ro=new ResizeObserver(schedule);ro.observe(document.documentElement);if(document.body)ro.observe(document.body)}if(typeof MutationObserver!=="undefined"&&document.body){new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true})}schedule()})()</script>`;

export function documentFor(html: string, scheme: "light" | "dark") {
  // The policy comes first in <head>, and REPORTER is placed at the end of
  // <body> so measurement never runs before body exists or produces nested doctypes.
  const headInject = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}"><meta name="viewport" content="width=device-width,initial-scale=1"><style>:root{color-scheme:${scheme}}html,body{margin:0}body{font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}</style>`;
  const trimmed = html.replace(/^\s*<!doctype[^>]*>/i, "");
  let doc: string;
  if (/<head\b[^>]*>/i.test(trimmed)) {
    doc = trimmed.replace(/<head\b[^>]*>/i, match => `${match}${headInject}`);
  } else if (/<html\b[^>]*>/i.test(trimmed)) {
    doc = trimmed.replace(/<html\b[^>]*>/i, match => `${match}<head>${headInject}</head>`);
  } else {
    doc = `<head>${headInject}</head><body>${trimmed}</body>`;
  }
  if (/<\/body>/i.test(doc)) {
    doc = doc.replace(/<\/body>/i, `${REPORTER}</body>`);
  } else if (/<\/html>/i.test(doc)) {
    doc = doc.replace(/<\/html>/i, `${REPORTER}</html>`);
  } else {
    doc = `${doc}${REPORTER}`;
  }
  return `<!doctype html>${doc}`;
}

export function SandboxedHtml({ html, height: requestedHeight, title, streaming = false, fill = false }: {
  html: string;
  height?: number;
  title?: string;
  streaming?: boolean;
  fill?: boolean;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const scheme = useColorScheme(box);
  const fixed = typeof requestedHeight === "number" && requestedHeight > 0 ? Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, requestedHeight)) : null;
  const [measured, setMeasured] = useState<number | null>(null);
  const srcDoc = useMemo(() => documentFor(html, scheme), [html, scheme]);

  useEffect(() => {
    setMeasured(null);
  }, [srcDoc]);

  useEffect(() => {
    if (fixed) return;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      const data = event.data as { type?: unknown; height?: unknown };
      if (data?.type === "iui-html-view-height" && typeof data.height === "number" && Number.isFinite(data.height) && data.height > 0) {
        setMeasured(Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, data.height)));
      }
    };
    window.addEventListener("message", onMessage);
    frame.current?.contentWindow?.postMessage("iui-html-view-measure", "*");
    return () => window.removeEventListener("message", onMessage);
  }, [fixed]);

  // A page that is still streaming would reload on every chunk; it runs once complete.
  const height = fixed ?? measured ?? AUTO_START;
  const boxStyle = fixed
    ? { height: fixed }
    : fill
      ? (measured ? { minHeight: "100%", height: measured } : { height: "100%", minHeight: AUTO_START })
      : { height };

  return (
    <div ref={box} className={`iui-html-view${fill ? " is-fill" : ""}`} style={boxStyle}>
      {streaming ? (
        <div className="iui-html-view-wait">正在生成 HTML 页面…</div>
      ) : (
        <iframe
          ref={frame}
          title={title || "Interactive view"}
          sandbox="allow-scripts"
          srcDoc={srcDoc}
          referrerPolicy="no-referrer"
          loading="lazy"
          onLoad={() => {
            if (!fixed) frame.current?.contentWindow?.postMessage("iui-html-view-measure", "*");
          }}
        />
      )}
    </div>
  );
}

export const HtmlView = defineComponent({
  name: "HtmlView",
  props: z.object({
    html: z.string(),
    height: z.number().optional(),
    title: z.string().optional(),
  }),
  description: "Sandboxed HTML page with inline JS. Use for any result that benefits from freely authored layout or interaction. No network except script CDNs. Fits its content unless height is set.",
  component: function HtmlViewView({ props }) {
    const streaming = useIsStreaming();
    return <SandboxedHtml {...props} streaming={streaming} />;
  },
});
