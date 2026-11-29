"use client";

import { useEffect, useRef } from "react";

export interface RadioStreamAudioPlayerProps {
  streamUrl: string;
  playing: boolean;
  volume?: number;
  onError?: (msg: string | null) => void;
}

/**
 * Reprodutor de stream OGG/Icecast ao vivo para as estações da Fallout.FM.
 * Não define `crossOrigin` porque o servidor Icecast não emite cabeçalhos CORS.
 */
export function RadioStreamAudioPlayer({
  streamUrl,
  playing,
  volume = 50,
  onError,
}: RadioStreamAudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = Math.max(0, Math.min(1, (volume ?? 50) / 100));
  }, [volume]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!playing) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      return;
    }

    onError?.(null);
    if (audio.src !== streamUrl) {
      audio.src = streamUrl;
    }

    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(() => {
        onError?.("Não foi possível iniciar o áudio automaticamente. Clique novamente em Tocar.");
      });
    }
  }, [playing, streamUrl, onError]);

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      if (!audio) return;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    };
  }, []);

  return <audio ref={audioRef} preload="none" data-testid="radio-stream-audio" className="hidden" />;
}
