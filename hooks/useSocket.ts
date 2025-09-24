import { useEffect, useRef, useState } from 'react';
// @ts-ignore
import { io, Socket } from 'socket.io-client';

interface SocketEvent<T> {
  name: string;
  handler: (data: T) => void;
}

interface UseSocketOptions {
  enabled?: boolean;
}

export const useSocket = (uri: string, events: SocketEvent<any>[], options: UseSocketOptions = {}) => {
    const { enabled = true } = options;
    const socketRef = useRef<Socket | null>(null);
    const [isConnected, setIsConnected] = useState(false);
    const [lastError, setLastError] = useState<string | null>(null);

    useEffect(() => {
        if (!enabled) {
            if (socketRef.current?.connected) {
                console.log('Socket explicitly disabled, disconnecting.');
                socketRef.current.disconnect();
            }
            return;
        }

        // --- Real Socket Connection Logic ---
        // @ts-ignore
        const socketIo: typeof io = window.io;
        if (!socketIo) {
            console.error("Socket.IO client not found.");
            setLastError("Socket.IO client library not found.");
            return;
        }

        console.log("Attempting real socket connection...");
        const socket = socketIo(uri, {
            transports: ['websocket', 'polling'],
            reconnectionAttempts: 5,
        });
        socketRef.current = socket;

        socket.on('connect', () => {
            console.log('Socket connected:', socket.id);
            setIsConnected(true);
            setLastError(null);
        });
        
        socket.on('disconnect', () => {
            console.log('Socket disconnected');
            setIsConnected(false);
        });

        socket.on('connect_error', (err) => {
            console.error('Socket connection error:', err.message);
            setIsConnected(false);
            const friendlyError = err.message.includes('xhr poll error') || err.message.includes('websocket error')
                ? 'Could not connect to server.'
                : err.message;
            setLastError(friendlyError);
        });

        events.forEach(event => {
            socket.on(event.name, event.handler);
        });

        // --- Cleanup Logic ---
        return () => {
            console.log("Cleaning up socket effect...");
            if (socketRef.current?.connected) {
                console.log('Disconnecting socket...');
                socketRef.current.disconnect();
            }
            if (socketRef.current) {
                events.forEach(event => {
                    socketRef.current?.off(event.name);
                });
            }
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [uri, enabled]); // Rerun if any of these change

    return { isConnected, lastError };
};
