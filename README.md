# Vina Chess (Cờ Nhân Đức)

A browser version of Vina Chess: a 9×9 board, 27 pieces per side and 12 piece types, each representing a virtue. Two players on one computer; capture the enemy King to win.

## Run

Use Node 24. Open **Realm Codex → Tournament Hub** to access the multiplayer guild lobby. See the [guild tournament guide](docs/guild-tournaments.md) for account setup, service hosting, and pending competition rules.

```
npm install
npm run dev     # then open the printed URL (usually http://localhost:5173)
npm test        # movement rule tests
npm run build   # production build into dist/
```

## Custom artwork

Pieces are drawn as placeholder tokens. Drop images named `{color}-{type}.webp` (for example `red-spy.webp`, `blue-king.webp`) into `public/pieces/` and they replace the matching tokens.

Types: pikeman, elephant, musketeer, bowman, healer, spy, knight, cannon, swordman, general, queen, king.

## Game modes

- **Capture the King**: take the enemy King to win.
- **Checkmate**: you can't leave your King in check; checkmate wins, no legal moves without check is a draw.

## Special pieces

- **War Elephant**: can only be captured from a row behind it (straight or diagonally behind).
- **Spy**: moves 1 or 2 squares (no leaping). After a 1-square move, another Spy may step 1 square. After a 1-square capture, you may instead use the same Spy to capture one more enemy adjacent to its new square. Choose one follow-up within 15 seconds (or press Skip); it ends the turn. A 2-square move or capture ends the turn immediately.
- **Musketeer**: moves like a rook to empty squares; shoots diagonally. The shot can bounce off its first victim along another diagonal to kill a second enemy. It ends on the square of its last kill.
- **Healer**: if one of your pieces was just captured, move the Healer next to that square on your very next turn to revive it on any empty square you choose. 3 revives per game.

## Not implemented yet

A computer opponent.
