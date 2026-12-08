import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RefreshCw,
  Signal,
  Video,
  VideoOff,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { Avatar } from './Avatar.tsx';

export interface ActiveCallState {
  chatId: number;
  peerUserId?: number;
  peerName: string;
  peerAvatar?: string | null;
  callType: 'audio' | 'video';
  direction: 'outgoing' | 'incoming';
  status: 'ringing' | 'connecting' | 'active';
}

interface CallOverlayProps {
  call: ActiveCallState;
  ws: WebSocket | null;
  onAcceptIncoming: () => void;
  onEndCall: (durationSec: number) => void;
}

export const CallOverlay: React.FC<CallOverlayProps> = ({
  call,
  ws,
  onAcceptIncoming,
  onEndCall,
}) => {
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(call.callType === 'video');
  const [seconds, setSeconds] = useState(0);
  const [quality, setQuality] = useState<'good' | 'fair' | 'poor'>('good');
  const [connState, setConnState] = useState<string>('ulanmoqda');
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [activeCamIndex, setActiveCamIndex] = useState(0);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);

  useEffect(() => {
    let active = true;
    let statsTimer: number | null = null;

    const setupMedia = async () => {
      try {
        const rtcCfg = await apiFetch<{ iceServers: RTCIceServer[] }>('/api/rtc/config').catch(
          () => ({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }),
        );

        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        const cams = devices.filter((d) => d.kind === 'videoinput');
        if (active) setVideoDevices(cams);

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: call.callType === 'video',
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        localStreamRef.current = stream;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }

        const pc = new RTCPeerConnection({ iceServers: rtcCfg.iceServers });
        pcRef.current = pc;

        stream.getTracks().forEach((track) => pc.addTrack(track, stream));

        pc.ontrack = (ev) => {
          if (remoteVideoRef.current && ev.streams[0]) {
            remoteVideoRef.current.srcObject = ev.streams[0];
          }
        };

        pc.onconnectionstatechange = () => {
          setConnState(pc.connectionState);
          if (pc.connectionState === 'failed') {
            pc.restartIce?.();
          }
        };

        pc.onicecandidate = (ev) => {
          if (ev.candidate && ws && ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                event: 'call:ice',
                data: {
                  chatId: call.chatId,
                  targetUserId: call.peerUserId,
                  candidate: ev.candidate,
                },
              }),
            );
          }
        };

        statsTimer = window.setInterval(async () => {
          if (!pcRef.current) return;
          try {
            const stats = await pcRef.current.getStats();
            stats.forEach((report) => {
              if (report.type === 'candidate-pair' && report.state === 'succeeded') {
                const rtt = Number(report.currentRoundTripTime || 0) * 1000;
                if (rtt > 300) setQuality('poor');
                else if (rtt > 140) setQuality('fair');
                else setQuality('good');
              }
            });
          } catch {}
        }, 3000);

        if (call.direction === 'outgoing' && ws && ws.readyState === WebSocket.OPEN) {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          ws.send(
            JSON.stringify({
              event: 'call:offer',
              data: {
                chatId: call.chatId,
                targetUserId: call.peerUserId,
                offer,
              },
            }),
          );
        }
      } catch (err) {
        console.warn('Media devices unavailable:', err);
      }
    };

    if (call.status !== 'ringing' || call.direction === 'outgoing') {
      setupMedia();
    }

    return () => {
      active = false;
      if (statsTimer) window.clearInterval(statsTimer);
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      pcRef.current?.close();
    };
  }, [call.chatId, call.callType, call.direction, call.status]);

  useEffect(() => {
    if (!ws) return;
    const onMessage = async (ev: MessageEvent) => {
      try {
        const msg = JSON.parse(ev.data);
        const pc = pcRef.current;
        if (!pc) return;
        if (msg.event === 'call:offer' && msg.data?.offer) {
          await pc.setRemoteDescription(new RTCSessionDescription(msg.data.offer));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          ws.send(
            JSON.stringify({
              event: 'call:answer',
              data: {
                chatId: call.chatId,
                targetUserId: msg.data.fromUserId,
                answer,
              },
            }),
          );
        } else if (msg.event === 'call:answer' && msg.data?.answer) {
          await pc.setRemoteDescription(new RTCSessionDescription(msg.data.answer));
        } else if (msg.event === 'call:ice' && msg.data?.candidate) {
          await pc.addIceCandidate(new RTCIceCandidate(msg.data.candidate));
        }
      } catch (err) {
        console.warn('WebRTC signaling error:', err);
      }
    };
    ws.addEventListener('message', onMessage);
    return () => ws.removeEventListener('message', onMessage);
  }, [ws, call.chatId]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const toggleMic = () => {
    const next = !micEnabled;
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    setMicEnabled(next);
  };

  const toggleCam = () => {
    const next = !camEnabled;
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
    setCamEnabled(next);
  };

  const switchCamera = async () => {
    if (videoDevices.length < 2) return;
    const nextIdx = (activeCamIndex + 1) % videoDevices.length;
    setActiveCamIndex(nextIdx);
    const dev = videoDevices[nextIdx];
    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: dev.deviceId } },
      });
      const newTrack = nextStream.getVideoTracks()[0];
      const sender = pcRef.current
        ?.getSenders()
        .find((s) => s.track && s.track.kind === 'video');
      if (sender && newTrack) {
        await sender.replaceTrack(newTrack);
      }
      localStreamRef.current?.getVideoTracks().forEach((t) => t.stop());
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = nextStream;
      }
    } catch (err) {
      console.warn('Camera switch failed:', err);
    }
  };

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60)
      .toString()
      .padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#20263A]/55 dark:bg-[#070714]/90 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-3xl uz-glass text-[#20263A] dark:text-white p-6 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Avatar src={call.peerAvatar} name={call.peerName} size="lg" isOnline />
            <div>
              <h3 className="font-display font-bold text-lg">{call.peerName}</h3>
              <p className="text-xs text-[#5578FF] dark:text-indigo-300 font-mono-num">
                {call.status === 'ringing' && call.direction === 'incoming'
                  ? 'Kiruvchi qoʻngʻiroq...'
                  : `${call.callType === 'video' ? 'Video' : 'Audio'} · ${formatDuration(seconds)} · ${connState}`}
              </p>
            </div>
          </div>

          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium ${
              quality === 'good'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : quality === 'fair'
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
            }`}
          >
            <Signal className="w-3.5 h-3.5" />
            <span>
              {quality === 'good' ? 'Yaxshi' : quality === 'fair' ? 'Oʻrtacha' : 'Zaif'}
            </span>
          </div>
        </div>

        {call.callType === 'video' && (
          <div className="relative h-64 rounded-2xl bg-[#ECEFF7] dark:bg-[#09091a] overflow-hidden border border-[#DCE2EF] dark:border-white/10 flex items-center justify-center">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="w-full h-full object-cover"
            />
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="absolute bottom-3 right-3 w-28 h-20 rounded-xl object-cover border border-white/60 dark:border-white/20 bg-black shadow-lg"
            />
          </div>
        )}

        <div className="flex items-center justify-center gap-3 pt-2">
          {call.direction === 'incoming' && call.status === 'ringing' ? (
            <>
              <button
                type="button"
                onClick={onAcceptIncoming}
                className="p-4 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white shadow-lg cursor-pointer"
              >
                <Phone className="w-6 h-6" />
              </button>
              <button
                type="button"
                onClick={() => onEndCall(0)}
                className="p-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white shadow-lg cursor-pointer"
              >
                <PhoneOff className="w-6 h-6" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={toggleMic}
                className={`p-3.5 rounded-full cursor-pointer transition-colors ${
                  micEnabled
                    ? 'bg-[#E9EDF6] dark:bg-white/10 hover:bg-[#E4E9F5] dark:hover:bg-white/20 text-[#20263A] dark:text-white'
                    : 'bg-rose-500 text-white'
                }`}
              >
                {micEnabled ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
              </button>
              {call.callType === 'video' && (
                <>
                  <button
                    type="button"
                    onClick={toggleCam}
                    className={`p-3.5 rounded-full cursor-pointer transition-colors ${
                      camEnabled
                        ? 'bg-[#E9EDF6] dark:bg-white/10 hover:bg-[#E4E9F5] dark:hover:bg-white/20 text-[#20263A] dark:text-white'
                        : 'bg-rose-500 text-white'
                    }`}
                  >
                    {camEnabled ? (
                      <Video className="w-5 h-5" />
                    ) : (
                      <VideoOff className="w-5 h-5" />
                    )}
                  </button>
                  {videoDevices.length > 1 && (
                    <button
                      type="button"
                      onClick={switchCamera}
                      title="Kamerani almashtirish"
                      className="p-3.5 rounded-full bg-[#E9EDF6] dark:bg-white/10 hover:bg-[#E4E9F5] dark:hover:bg-white/20 text-[#20263A] dark:text-white cursor-pointer"
                    >
                      <RefreshCw className="w-5 h-5" />
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                onClick={() => onEndCall(seconds)}
                className="p-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white shadow-lg cursor-pointer"
              >
                <PhoneOff className="w-5 h-5" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
