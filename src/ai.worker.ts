import { chooseAIAction, AIDifficulty } from './ai';
import { GameState } from './types';

self.onmessage = (event: MessageEvent<{ state: GameState; difficulty: AIDifficulty }>) => {
  self.postMessage(chooseAIAction(event.data.state, event.data.difficulty));
};
