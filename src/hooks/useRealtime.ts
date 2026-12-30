"use client";
import { useEffect, useRef, useState } from "react";
import { api, msg } from "@/lib/client";

/** OpenAI Realtime speech-to-speech over WebRTC, using a short-lived secret from our server. */
export function useRealtime() {
  const [state, setState] = useState<"off" | "connecting" | "live">("off");
  const [error, setError] = useState("");
  const ref = useRef<{ pc: RTCPeerConnection; mic: MediaStream; audio: HTMLAudioElement } | null>(null);
  const stop = () => {
    const c = ref.current;
    if (c) { c.mic.getTracks().forEach((t) => t.stop()); c.pc.close(); c.audio.srcObject = null; ref.current = null; }
    setState("off");
  };
  useEffect(() => stop, []);
  const start = async () => {
    setError(""); setState("connecting");
    try {
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      const pc = new RTCPeerConnection();
      const audio = new Audio(); audio.autoplay = true;
      ref.current = { pc, mic, audio };
      pc.ontrack = (e) => (audio.srcObject = e.streams[0]);
      pc.onconnectionstatechange = () => { if (["failed", "disconnected", "closed"].includes(pc.connectionState)) stop(); };
      mic.getTracks().forEach((t) => pc.addTrack(t, mic));
      pc.createDataChannel("oai-events");
      const { secret } = await api<{ secret: string }>("/api/voice/session", {});
      await pc.setLocalDescription(await pc.createOffer());
      const res = await fetch("https://api.openai.com/v1/realtime/calls", { method: "POST", body: pc.localDescription!.sdp, headers: { authorization: `Bearer ${secret}`, "content-type": "application/sdp" } });
      if (!res.ok) throw new Error(`Realtime connection refused (${res.status}).`);
      await pc.setRemoteDescription({ type: "answer", sdp: await res.text() });
      setState("live");
    } catch (e) { setError(msg(e)); stop(); }
  };
  return { state, error, start, stop };
}
