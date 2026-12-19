"use client";
// Anjali's home is the conversation-first workspace (/desk, merchant view): her money, her complaints with
// their promise clocks, and Meera in the composer. The older screens under /app/* stay reachable.
import * as React from "react";
import { useRouter } from "next/navigation";

export default function HomePage() {
  const router = useRouter();
  React.useEffect(() => { router.replace("/desk?role=merchant"); }, [router]);
  return null;
}
