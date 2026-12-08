import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Video,
  VideoOff,
} from 'lucide-react';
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
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);

  useEffect(() => {
    let active = true;
    const setupMedia = async () => {
      try {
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

        const pc = new RTCPeerConnection({
          iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
        });
        pcRef.current = pc;

        stream.getTracks().forEach((track) => pc.addTrack(track, stream));

        pc.ontrack = (ev) => {
          if (remoteVideoRef.current && ev.streams[0]) {
            remoteVideoRef.current.srcObject = ev.streams[0];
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

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60)
      .toString()
      .padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#070714]/90 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-3xl bg-[#12122d] border border-white/10 shadow-2xl overflow-hidden text-white p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Avatar src={call.peerAvatar} name={call.peerName} size="lg" isOnline />
            <div>
              <h3 className="font-display font-bold text-lg">{call.peerName}</h3>
              <p className="text-xs text-indigo-300 font-mono-num">
                {call.status === 'ringing' && call.direction === 'incoming'
                  ? 'Kiruvchi qoʻngʻiroq...'
                  : `${call.callType === 'video' ? 'Video' : 'Audio'} · ${formatDuration(seconds)}`}
              </p>
            </div>
          </div>
        </div>

        {call.callType === 'video' && (
          <div className="relative h-64 rounded-2xl bg-[#09091a] overflow-hidden border border-white/10 flex items-center justify-center">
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
              className="absolute bottom-3 right-3 w-28 h-20 rounded-xl object-cover border border-white/20 bg-black"
            />
          </div>
        )}

        <div className="flex items-center justify-center gap-4 pt-2">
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
                className={`p-3.5 rounded-full cursor-pointer ${
                  micEnabled ? 'bg-white/10 hover:bg-white/20' : 'bg-rose-500/80'
                }`}
              >
                {micEnabled ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
              </button>
              {call.callType === 'video' && (
                <button
                  type="button"
                  onClick={toggleCam}
                  className={`p-3.5 rounded-full cursor-pointer ${
                    camEnabled ? 'bg-white/10 hover:bg-white/20' : 'bg-rose-500/80'
                  }`}
                >
                  {camEnabled ? (
                    <Video className="w-5 h-5" />
                  ) : (
                    <VideoOff className="w-5 h-5" />
                  )}
                </button>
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
