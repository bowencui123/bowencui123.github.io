import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Coffee } from "lucide-react";
import { fetchAvailability } from "../utils/coffeeChat";
import { firstFreeSlot, formatDay, formatTime, visitorTimeZone } from "../utils/coffeeChatSlots";
import "../css/CoffeeChat.css";

const loadDialog = () => import("./CoffeeChatDialog");
const CoffeeChatDialog = lazy(loadDialog);

// Sidebar entry: a "Coffee Chat" button under Resume and the next open time.
// Rendered only when site.coffeeChatEndpoint is set (see Hero.jsx).
export default function CoffeeChat() {
  const [open, setOpen] = useState(false);
  const [hint, setHint] = useState(null);

  const refreshHint = useCallback((options) => {
    fetchAvailability(options)
      .then((data) => setHint({ slot: firstFreeSlot(data) }))
      .catch(() => setHint(null));
  }, []);

  useEffect(() => {
    // Let the page settle first; the hint is not urgent.
    const timer = window.setTimeout(() => refreshHint(), 1500);
    return () => window.clearTimeout(timer);
  }, [refreshHint]);

  const prefetch = () => {
    void loadDialog();
    fetchAvailability().catch(() => {});
  };
  const zone = visitorTimeZone();

  return (
    <>
      <button type="button" className="meta-linkitem coffee-chat-trigger" aria-haspopup="dialog"
        onPointerEnter={prefetch} onFocus={prefetch} onClick={() => setOpen(true)}>
        <Coffee aria-hidden="true" />Coffee Chat
      </button>
      {hint && (
        <div className="coffee-chat-hint">
          {hint.slot
            ? <><span className="coffee-chat-dot" aria-hidden="true" />Next opening: {formatDay(hint.slot.start, zone)}, {formatTime(hint.slot.start, zone)}</>
            : "Fully booked for the next two weeks"}
        </div>
      )}
      {open && (
        <Suspense fallback={null}>
          <CoffeeChatDialog onClose={() => setOpen(false)} onBooked={() => refreshHint({ fresh: true })} />
        </Suspense>
      )}
    </>
  );
}
