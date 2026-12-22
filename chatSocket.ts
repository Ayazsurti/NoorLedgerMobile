import { io, Socket } from 'socket.io-client';

const SOCKET_URL = 'http://192.168.1.111:4000';

let socket: Socket | null = null;

export function getChatSocket(): Socket {
  if (!socket) {
    socket = io(SOCKET_URL, {
      transports: ['websocket'],
      autoConnect: true,
    });
  }
  return socket;
}