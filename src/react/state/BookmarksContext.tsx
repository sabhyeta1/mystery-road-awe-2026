import { createContext, useContext, type ReactNode } from "react";
import type { EvidenceId } from "../../types/domain";
import { useLiveSession } from "../live/LiveSessionContext";

interface BookmarksValue {
  bookmarkedIds: EvidenceId[];
  isBookmarked: (id: EvidenceId) => boolean;
  toggleBookmark: (id: EvidenceId) => void;
  // false while there is no live connection to the server: bookmarks are read-only then.
  canToggle: boolean;
}

const BookmarksContext = createContext<BookmarksValue | null>(null);

// Exercise 7: the bookmarks are no longer stored in this browser. The single source of truth is
// the set held by the server. This provider owns NO bookmark state of its own: it derives
// everything from the latest set the server sent, so every tab shows the same stars.
// Clicking a star only sends a request. The star changes when the server's broadcast arrives.
export function BookmarksProvider({ children }: { children: ReactNode }) {
  const { sharedBookmarks, status, toggleBookmark } = useLiveSession();

  const value: BookmarksValue = {
    bookmarkedIds: sharedBookmarks,
    isBookmarked: (id) => sharedBookmarks.includes(id),
    toggleBookmark,
    canToggle: status === "live",
  };

  return <BookmarksContext.Provider value={value}>{children}</BookmarksContext.Provider>;
}

export function useBookmarks(): BookmarksValue {
  const value = useContext(BookmarksContext);
  if (value === null) {
    throw new Error("useBookmarks must be used inside a <BookmarksProvider>");
  }
  return value;
}
