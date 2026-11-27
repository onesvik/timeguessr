"use client";

import dynamic from "next/dynamic";

// Reads the room code from the URL and the saved player from localStorage, so it renders in the browser only.
const JoinForm = dynamic(() => import("./JoinForm"), { ssr: false });

export default function Page() {
  return <JoinForm />;
}
