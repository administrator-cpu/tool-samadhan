import { useEffect } from "react";
import { useSocketStore } from "@/store/useSocketStore";

export const useSocket = (ticketId?: string | number) => {
  const socket = useSocketStore((state) => state.socket);
  const isConnected = useSocketStore((state) => state.isConnected);
  const joinRoom = useSocketStore((state) => state.joinRoom);
  const leaveRoom = useSocketStore((state) => state.leaveRoom);

  useEffect(() => {
    if (ticketId === undefined || ticketId === null || ticketId === "") return;
    const id = Number(ticketId);
    if (Number.isNaN(id)) return;

    joinRoom(id);

    return () => {
      leaveRoom(id);
    };
  }, [ticketId, joinRoom, leaveRoom]);

  return { socket, isConnected };
};
