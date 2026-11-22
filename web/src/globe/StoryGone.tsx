// Said where a story would play when a link's story cannot be told (useStoryLink.ts): its subject is gone from
// today's data, or the satellite cannot be ridden at the clock's time. The page's live region says it too.

import { Icon } from "../ui/Icon";

export function StoryGone({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <div className="story-slot">
      <section className="story-panel" aria-label="Story from a link">
        <header className="story-head">
          <p className="story-kicker">Story</p>
          <h2 className="story-title">From a link</h2>
          <button type="button" className="tile-button icon-only story-close" onClick={onClose} aria-label="Close" title="Close">
            <Icon name="close" size={16} />
          </button>
        </header>
        <p className="story-note">{text}</p>
      </section>
    </div>
  );
}
