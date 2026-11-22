"use client";

import { defineComponent } from "@openuidev/react-lang";
import { ArrowUpRight, Square, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { z } from "zod/v4";
import { useLang } from "../../i18n";
import { webUrl } from "./style";

const propsSchema = z.object({
  word: z.string(),
  ukIpa: z.string().optional(),
  usIpa: z.string().optional(),
  cambridgeUrl: z.string().optional(),
});

const locales = ["en-GB", "en-US"] as const;
type Accent = typeof locales[number];
type StopPreview = (updateView?: boolean) => void;
let stopActivePreview: StopPreview | undefined;

const copy = {
  en: {
    pronunciation: "Pronunciation",
    accents: { "en-GB": "British", "en-US": "American" },
    synthetic: "Synthesized preview",
    dictionary: "Cambridge Dictionary",
    play: (accent: string, word: string) => `Play ${accent} pronunciation of ${word}`,
    stop: (accent: string, word: string) => `Stop ${accent} pronunciation of ${word}`,
    failed: (accent: string) => `${accent} speech is unavailable on this device.`,
  },
  "zh-CN": {
    pronunciation: "发音",
    accents: { "en-GB": "英式英语", "en-US": "美式英语" },
    synthetic: "合成试听",
    dictionary: "剑桥词典原声",
    play: (accent: string, word: string) => `试听 ${word} 的${accent}发音`,
    stop: (accent: string, word: string) => `停止 ${word} 的${accent}发音`,
    failed: (accent: string) => `此设备暂时无法播放${accent}合成语音。`,
  },
};

function PronunciationCard({ word, ukIpa, usIpa, cambridgeUrl }: z.infer<typeof propsSchema>) {
  const { lang } = useLang();
  const t = copy[lang];
  const [playing, setPlaying] = useState<Accent | null>(null);
  const [failed, setFailed] = useState<Accent | null>(null);
  const stopOwnPreview = useRef<StopPreview>(undefined);
  const source = webUrl(cambridgeUrl);
  const dictionary = source?.startsWith("https://dictionary.cambridge.org/") ? source : null;
  const ipa = { "en-GB": ukIpa, "en-US": usIpa };

  useEffect(() => {
    // Some engines load their voices only after a first call to getVoices().
    window.speechSynthesis?.getVoices();
    return () => stopOwnPreview.current?.(false);
  }, []);

  function togglePreview(locale: Accent) {
    const stopping = playing === locale && stopOwnPreview.current;
    stopActivePreview?.();
    if (stopping) return;

    const speech = window.speechSynthesis;
    const matching = speech?.getVoices().filter(voice => voice.lang.toLowerCase().replace(/_/g, "-") === locale.toLowerCase());
    const voice = matching?.find(item => item.localService) ?? matching?.[0];
    if (!speech || !voice || typeof window.SpeechSynthesisUtterance !== "function") {
      setFailed(locale);
      return;
    }

    const utterance = new window.SpeechSynthesisUtterance(word);
    utterance.voice = voice;
    utterance.lang = locale;

    function release() {
      stopOwnPreview.current = undefined;
      stopActivePreview = undefined;
      utterance.onend = null;
      utterance.onerror = null;
    }

    function finish(error: boolean) {
      if (stopActivePreview !== stop) return;
      release();
      setPlaying(null);
      if (error) setFailed(locale);
    }

    function stop(updateView = true) {
      release();
      if (updateView) setPlaying(null);
      speech.cancel();
    }

    utterance.onend = () => finish(false);
    utterance.onerror = () => finish(true);
    stopOwnPreview.current = stopActivePreview = stop;
    setPlaying(locale);
    setFailed(null);
    try {
      speech.speak(utterance);
    } catch {
      finish(true);
    }
  }

  return (
    <section className="iui-card iui-pronunciation" aria-label={`${word} · ${t.pronunciation}`}>
      <h3 className="iui-title iui-title-lg iui-pronunciation-word" lang="en">{word}</h3>
      <ul className="iui-pronunciation-variants">
        {locales.map(locale => {
          const active = playing === locale;
          const label = t.accents[locale];
          const action = active ? t.stop(label, word) : t.play(label, word);
          return (
            <li className="iui-pronunciation-variant" key={locale}>
              <span className="iui-label">{label}</span>
              <span className="iui-pronunciation-ipa">{ipa[locale]}</span>
              <button className="iui-icon-button iui-pronunciation-play" type="button" aria-label={action} title={action} data-playing={active || undefined} onClick={() => togglePreview(locale)}>
                {active ? <Square size={13} fill="currentColor" aria-hidden /> : <Volume2 size={18} aria-hidden />}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="iui-caption iui-pronunciation-error" role="status">{failed && t.failed(t.accents[failed])}</p>
      <div className="iui-caption iui-pronunciation-meta">
        <span>{t.synthetic}</span>
        {dictionary && <a className="iui-link" href={dictionary} target="_blank" rel="noopener noreferrer">{t.dictionary}<ArrowUpRight className="iui-link-arrow" aria-hidden /></a>}
      </div>
    </section>
  );
}

export const Pronunciation = defineComponent({
  name: "Pronunciation",
  props: propsSchema,
  description: "Listen to a word or short phrase in British and American English with device speech. Pass UK and US IPA only when verified, and optionally the exact Cambridge Dictionary page. The link opens the original recording.",
  component: ({ props }) => {
    const word = props.word?.trim();
    return word ? <PronunciationCard key={word} {...props} word={word} /> : null;
  },
});
