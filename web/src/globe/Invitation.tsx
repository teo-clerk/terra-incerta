// The landing view's one invitation: today's story, chosen once from what the page has already loaded (story.ts),
// with one button that flies there and opens its card. A first visit adds what else there is to do. A dismissed
// story is not offered again (storyMemory.ts). The 10 m pictures keep their own press on the card: taking the
// invitation sends nothing to the Sentinel-2 catalogue. A wildfire or a storm can also be told as a story in chapters
// (phase 6): "Play the story" leads, and "Take me there" stays beside it.

import { kindWord } from "../events/describe";
import { Icon } from "../ui/Icon";
import { storyWords, type Story } from "./story";

type Props = { story: Story; firstVisit: boolean; now: number; onTake: () => void; onDismiss: () => void; onPlay?: () => void };

export function Invitation({ story, firstVisit, now, onTake, onDismiss, onPlay }: Props) {
  const { title, line } = storyWords(story, now);
  const kicker = story.kind === "sight" ? "A place worth a look" : kindWord(story.event);
  return (
    <section className="invitation" aria-label="Today's story">
      <div className="invitation-text">
        <p className="invitation-kicker">{kicker}</p>
        <p className="invitation-title">{title}</p>
        <p className="invitation-line">{line}</p>
        {firstVisit && <p className="invitation-line">Or click anywhere on Earth.</p>}
      </div>
      <div className="invitation-actions">
        {onPlay && <button type="button" className="sign-button small" onClick={onPlay}><Icon name="play" size={14} /><span>Play the story</span></button>}
        <button type="button" className={onPlay ? "tile-button invitation-take" : "sign-button small"} onClick={onTake}>
          <Icon name="arrow" size={16} /><span>Take me there</span>
        </button>
        <button type="button" className="tile-button icon-only" onClick={onDismiss} aria-label="Not now" title="Not now"><Icon name="close" size={16} /></button>
      </div>
    </section>
  );
}
