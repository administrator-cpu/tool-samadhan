"use client";

import { useParams } from "next/navigation";
import { FullBleedTicketChat } from "@/components/customer/help/FullBleedTicketChat";

export default function CustomerTicketDetailPage() {
  const params = useParams();
  const id = Array.isArray(params?.id) ? params.id[0] : String(params?.id ?? "");
  return <FullBleedTicketChat ticketId={id} />;
}
