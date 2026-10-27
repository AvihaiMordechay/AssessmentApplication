import { useEffect, useState } from "react";
import { getHealth } from "./api/client";

type ConnectionState = "loading" | "connected" | "unavailable";

const statusText: Record<ConnectionState, string> = {
  loading: "בודק חיבור",
  connected: "המערכת מחוברת ומסד הנתונים זמין.",
  unavailable: "השירות אינו זמין.",
};

export function App() {
  const [connection, setConnection] = useState<ConnectionState>("loading");

  useEffect(() => {
    const controller = new AbortController();

    getHealth(controller.signal)
      .then(() => {
        setConnection("connected");
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setConnection("unavailable");
      });

    return () => {
      controller.abort();
    };
  }, []);

  return (
    <main>
      <h1>מַאֲרָג</h1>
      <p role="status">{statusText[connection]}</p>
    </main>
  );
}
