import { GameMode } from '../types';
import { AIDifficulty } from '../ai';

export interface MatchOptions { mode: GameMode; opponent: 'local' | 'ai'; difficulty: AIDifficulty; queenBeforeKing?: boolean }

export function showMatchSetup(root: HTMLElement, options: MatchOptions, start: (options: MatchOptions) => void, openLobby: () => void, ranked = false) {
  root.innerHTML = `
    <section class="match-setup" aria-labelledby="setup-title">
      <form class="match-setup-card">
        <div class="setup-crest" aria-hidden="true">⚔️</div>
        <p class="setup-eyebrow">THE BATTLEFIELD AWAITS</p>
        <h1 id="setup-title">Prepare your match</h1>
        <p class="setup-description">Choose your rules and your opponent before entering the arena.</p>
        <label class="mode" for="setup-mode">
          <span class="mode-label">Game Mode</span>
          <select id="setup-mode" name="mode">
            <option value="capture">Capture the King</option>
            <option value="checkmate">Checkmate</option>
          </select>
        </label>
        <fieldset class="setup-opponents">
          <legend class="mode-label">Opponent</legend>
          <button type="button" class="btn btn-secondary" id="game-lobby">Game Lobby →</button>
          <label><input type="radio" name="opponent" value="ai"><span><strong>Play vs AI</strong><small>You play Red. The computer plays Blue.</small></span></label>
        </fieldset>
        <div id="ai-difficulty-options" class="setup-difficulty">
          <label class="mode" for="setup-difficulty">
            <span class="mode-label">AI Difficulty</span>
            <select id="setup-difficulty" aria-describedby="difficulty-description">
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
              <option value="extreme">Extreme</option>
            </select>
          </label>
          <p id="difficulty-description" class="difficulty-description" aria-live="polite"></p>
        </div>
        <details><summary>How to play</summary>
          <p>Hold up to two items. Acquire a Rolex or Golden Rolex first, then choose one other available item. Refilling an owned item uses the same slot.</p>
          <p>With Queen Before King enabled in a non-ranked match, the King cannot be killed while its Queen lives. This paid item requires a Rolex and occupies the second item slot. Once the Queen is eliminated, standard King rules apply. When the item is inactive, standard rules apply throughout. In Checkmate mode, every move must protect your King. Escape check by moving to safety, blocking every attack, or capturing the attacker. With no legal defense, checkmate ends the game.</p>
          <p>Every AI level protects its King, including in Capture the King mode, where unavoidable check is an AI defeat. Medium chooses captures and safer moves. Hard anticipates replies. Extreme searches deeper. Easy offers varied legal moves with the same defensive rules.</p>
        </details>
        <button class="btn btn-gold full-width" type="submit">Start Match →</button>
      </form>
    </section>`;
  root.querySelector<HTMLSelectElement>('#setup-mode')!.value = options.mode;
  root.querySelector<HTMLInputElement>('input[value="ai"]')!.checked = true;
  const rememberChoices = () => {
    options.mode = root.querySelector<HTMLSelectElement>('#setup-mode')!.value as GameMode;
    options.difficulty = root.querySelector<HTMLSelectElement>('#setup-difficulty')!.value as AIDifficulty;
  };
  root.querySelector('#game-lobby')!.addEventListener('click', () => {
    rememberChoices();
    openLobby();
  });
  const difficultyEl = root.querySelector<HTMLSelectElement>('#setup-difficulty')!;
  difficultyEl.value = options.difficulty;
  const descriptions: Record<AIDifficulty, string> = {
    easy: 'A relaxed opponent with varied moves. Great for learning.',
    medium: 'Looks for captures and safer moves.',
    hard: 'Looks ahead to anticipate your reply.',
    extreme: 'Searches deeper for stronger combinations. Takes a little longer to think.',
  };
  const updateDifficulty = () => {
    const ai = root.querySelector<HTMLInputElement>('input[value="ai"]')!.checked;
    root.querySelector<HTMLElement>('#ai-difficulty-options')!.hidden = !ai;
    difficultyEl.disabled = !ai;
    root.querySelector('#difficulty-description')!.textContent = descriptions[difficultyEl.value as AIDifficulty];
  };
  root.querySelectorAll('input[name="opponent"]').forEach((input) => input.addEventListener('change', updateDifficulty));
  difficultyEl.addEventListener('change', updateDifficulty);
  updateDifficulty();
  root.querySelector('form')!.addEventListener('submit', (event) => {
    event.preventDefault();
    const submit = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    if (submit.disabled) return;
    submit.disabled = true;
    rememberChoices();
    start({
      mode: root.querySelector<HTMLSelectElement>('#setup-mode')!.value as GameMode,
      opponent: 'ai',
      difficulty: difficultyEl.value as AIDifficulty,
      queenBeforeKing: false,
    });
  });
}
