"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <div className="center"><div className="panel p-6"><h1 className="font-semibold mb-2">Something broke on this screen.</h1><button className="btn" onClick={reset}>Try again</button></div></div>;
}
