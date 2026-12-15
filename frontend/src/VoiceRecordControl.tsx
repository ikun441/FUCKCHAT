import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Square, X } from "lucide-react";
import { IconButton, Spinner } from "./ui";
import { errorMessage } from "./lib/api";

export function VoiceRecordControl({
  onSend,
  disabled = false,
  toast,
}: {
  onSend: (file: File) => Promise<void>;
  disabled?: boolean;
  toast: (message: string, error?: boolean) => void;
}) {
  const [recording, setRecording] = useState(false);
  const [sending, setSending] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const cancelledRef = useRef(false);
  const mountedRef = useRef(false);
  const timerRef = useRef<number | undefined>(undefined);

  const release = () => {
    if (timerRef.current !== undefined) window.clearInterval(timerRef.current);
    timerRef.current = undefined;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    recorderRef.current = null;
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cancelledRef.current = true;
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") recorder.stop();
      release();
    };
  }, []);

  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      toast("当前浏览器不支持语音录制，请使用 HTTPS 或上传音频文件。", true);
      return;
    }
    cancelledRef.current = false;
    chunksRef.current = [];
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      const candidates = [
        "audio/webm;codecs=opus",
        "audio/ogg;codecs=opus",
        "audio/mp4",
      ];
      const mimeType = candidates.find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(
        stream,
        mimeType ? { mimeType } : undefined,
      );
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        const cancelled = cancelledRef.current;
        release();
        if (mountedRef.current) setRecording(false);
        if (cancelled) return;
        if (!blob.size) {
          toast("没有录到语音，请重试。", true);
          return;
        }
        const extension = blob.type.includes("ogg")
          ? "ogg"
          : blob.type.includes("mp4")
            ? "m4a"
            : "webm";
        const file = new File([blob], `voice-${Date.now()}.${extension}`, {
          type: blob.type,
        });
        if (mountedRef.current) setSending(true);
        try {
          await onSend(file);
        } catch (error) {
          toast(errorMessage(error), true);
        } finally {
          if (mountedRef.current) setSending(false);
        }
      };
      recorder.start();
      setElapsed(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => setElapsed((value) => value + 1), 1000);
    } catch (error) {
      release();
      toast(
        error instanceof DOMException && error.name === "NotAllowedError"
          ? "麦克风权限未开启，请在浏览器设置中允许使用麦克风。"
          : `无法启动录音：${errorMessage(error)}`,
        true,
      );
    }
  };

  const finish = () => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
  };
  const cancel = () => {
    cancelledRef.current = true;
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    else {
      release();
      setRecording(false);
    }
  };
  const clock = `${String(Math.floor(elapsed / 60)).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")}`;

  if (recording)
    return (
      <span className="voice-recording-control" aria-live="polite">
        <span className="voice-recording-pulse" />
        <span className="voice-recording-time">{clock}</span>
        <IconButton label="取消录音" onClick={cancel}>
          <X size={17} />
        </IconButton>
        <IconButton label="停止并发送语音" onClick={finish}>
          <Square size={15} fill="currentColor" />
        </IconButton>
      </span>
    );

  return (
    <IconButton
      label={sending ? "正在发送语音" : "录制语音消息"}
      disabled={disabled || sending}
      onClick={() => void start()}
    >
      {sending ? <Spinner /> : disabled ? <MicOff size={18} /> : <Mic size={18} />}
    </IconButton>
  );
}
