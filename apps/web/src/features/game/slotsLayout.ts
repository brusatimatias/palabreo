// How the answer slots fit their space (§7.6, §13.6). `fit`: everything visible, the tiles shrink
// (the streamer's page: OBS captures it, nothing may scroll). `scroll`: rooms only, where nobody
// captures the page; on a narrow game area the list keeps its tiles readable and scrolls instead.
import { createContext, useContext } from 'react';

export type SlotsLayout = 'fit' | 'scroll';

export const SlotsLayoutContext = createContext<SlotsLayout>('fit');

export function useSlotsLayout(): SlotsLayout {
  return useContext(SlotsLayoutContext);
}
