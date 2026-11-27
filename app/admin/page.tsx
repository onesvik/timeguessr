"use client";

import dynamic from "next/dynamic";

// Reads the saved room and PIN from localStorage, so it renders in the browser only.
const HostScreen = dynamic(() => import("./HostScreen"), { ssr: false });

export default function Page() {
  return <HostScreen />;
}
